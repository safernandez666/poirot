"""
Safe regex utilities for Poirot DSPM.

Python's `re` engine backtracks and does not release the GIL while matching,
so a catastrophic pattern freezes the *whole* process and cannot be
interrupted by a thread-based timeout. This module therefore splits the work:

* Untrusted, interactive use (API "test regex" endpoints):
  `sandboxed_finditer()` runs the regex in a short-lived subprocess that is
  killed when the timeout expires. The API process never runs the pattern.

* Pattern admission (create/update a pattern):
  `validate_regex()` checks syntax and length, then runs a performance probe
  in the same sandbox against adversarial inputs at two sizes. Patterns that
  are slow or scale super-linearly (ReDoS) are rejected.

* Scanning (hot path):
  `safe_findall()` runs in-process with a cached compiled pattern. It relies
  on patterns having passed `validate_regex()` when they were saved.
"""

import json
import re
import subprocess
import sys
import threading

MAX_PATTERN_LENGTH = 500
SANDBOX_TIMEOUT = 3.0          # seconds, hard limit for any sandboxed run
MAX_SANDBOX_TEXT = 100_000     # characters accepted by sandboxed_finditer
MAX_SANDBOX_MATCHES = 200

# Performance probe: adversarial inputs repeated to two lengths.
# A linear pattern takes ~4x longer on the larger input; quadratic ~16x.
_PROBE_FILLS = ['a', 'A', '1', ' ', '_', '-', '.', '@', '/', '=', ':',
                'a1', 'a ', '1 ', 'a.', 'a@', 'a-1.', 'a=', 'a\n']
_PROBE_SMALL = 2_500
_PROBE_LARGE = 10_000
_PROBE_MAX_SECONDS = 0.2       # worst single input at the large size
_PROBE_MIN_FOR_RATIO = 0.005   # ignore growth ratio below 5 ms (timer noise)
_PROBE_MAX_RATIO = 10.0        # >10x for 4x input => super-linear

# Cap concurrent sandbox processes so parallel requests can't exhaust the CPU
MAX_CONCURRENT_SANDBOXES = 4
_sandbox_slots = threading.BoundedSemaphore(MAX_CONCURRENT_SANDBOXES)

_compiled_cache = {}


def get_compiled(pattern, flags=0):
    """Return a cached compiled regex pattern."""
    key = (pattern, flags)
    compiled = _compiled_cache.get(key)
    if compiled is None:
        compiled = re.compile(pattern, flags)
        _compiled_cache[key] = compiled
    return compiled


# ---------------------------------------------------------------------------
# Sandbox (subprocess) execution
# ---------------------------------------------------------------------------

_WORKER = r'''
import json, re, sys, time
req = json.load(sys.stdin)
c = re.compile(req["pattern"])
if req["mode"] == "finditer":
    out, total = [], 0
    for m in c.finditer(req["text"]):
        total += 1
        if len(out) < req["max_matches"]:
            out.append([m.start(), m.end(), m.group(0), list(m.groups())])
    json.dump({"matches": out, "total": total}, sys.stdout)
else:  # probe
    timings = []
    for fill in req["fills"]:
        row = []
        for n in req["sizes"]:
            s = (fill * (n // len(fill) + 1))[:n] + "!"
            t = time.perf_counter()
            for _ in c.finditer(s):
                pass
            row.append(time.perf_counter() - t)
        timings.append([fill, row])
    json.dump({"timings": timings}, sys.stdout)
'''


def _run_sandbox(request, timeout):
    """Run the worker in an isolated subprocess. Raises TimeoutError on timeout."""
    if not _sandbox_slots.acquire(timeout=timeout):
        raise TimeoutError('Regex sandbox busy, try again in a moment')
    try:
        return _run_sandbox_unlocked(request, timeout)
    finally:
        _sandbox_slots.release()


def _run_sandbox_unlocked(request, timeout):
    try:
        proc = subprocess.run(
            [sys.executable, '-I', '-c', _WORKER],
            input=json.dumps(request),
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        # subprocess.run() kills the child before re-raising
        raise TimeoutError(f'Regex execution timed out after {timeout}s') from None
    if proc.returncode != 0:
        err = (proc.stderr.strip().splitlines() or ['regex worker failed'])[-1]
        raise re.error(err)
    return json.loads(proc.stdout)


class SandboxMatch:
    """Minimal stand-in for re.Match built from sandbox output."""
    __slots__ = ('_start', '_end', '_group', '_groups')

    def __init__(self, start, end, group, groups):
        self._start, self._end, self._group, self._groups = start, end, group, tuple(groups)

    def start(self):
        return self._start

    def end(self):
        return self._end

    def group(self, index=0):
        return self._group if index == 0 else self._groups[index - 1]

    def groups(self):
        return self._groups


def sandboxed_finditer(pattern, text, timeout=SANDBOX_TIMEOUT, max_matches=MAX_SANDBOX_MATCHES):
    """
    Run finditer for an untrusted pattern in a killable subprocess.

    Returns (matches, total_count). Raises TimeoutError or re.error.
    """
    if len(text) > MAX_SANDBOX_TEXT:
        raise ValueError(f'Text too long (max {MAX_SANDBOX_TEXT} characters)')
    re.compile(pattern)  # fail fast on syntax errors without spawning
    result = _run_sandbox(
        {'mode': 'finditer', 'pattern': pattern, 'text': text, 'max_matches': max_matches},
        timeout,
    )
    return [SandboxMatch(*m) for m in result['matches']], result['total']


def safe_finditer(pattern, text, timeout=SANDBOX_TIMEOUT):
    """Backward-compatible wrapper: sandboxed finditer returning match objects."""
    matches, _ = sandboxed_finditer(pattern, text, timeout=timeout)
    return matches


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate_regex(pattern):
    """
    Validate a regex pattern for correctness and ReDoS safety.

    Returns (is_safe, error_message); error_message is '' when safe.
    """
    if not pattern or not pattern.strip():
        return False, 'Regex pattern is empty'
    if len(pattern) > MAX_PATTERN_LENGTH:
        return False, f'Regex pattern too long (max {MAX_PATTERN_LENGTH} characters)'
    try:
        re.compile(pattern)
    except re.error as e:
        return False, f'Invalid regex syntax: {e}'

    try:
        result = _run_sandbox(
            {'mode': 'probe', 'pattern': pattern, 'fills': _PROBE_FILLS,
             'sizes': [_PROBE_SMALL, _PROBE_LARGE]},
            SANDBOX_TIMEOUT,
        )
    except TimeoutError:
        return False, ('Pattern is too slow on long inputs (catastrophic backtracking / ReDoS). '
                       'Avoid nested or adjacent overlapping quantifiers like (a+)+ or \\w*\\s*\\w*.')
    except re.error as e:
        return False, f'Invalid regex: {e}'

    for fill, (t_small, t_large) in result['timings']:
        if t_large > _PROBE_MAX_SECONDS:
            return False, (f'Pattern is too slow ({t_large * 1000:.0f} ms on {_PROBE_LARGE} '
                           f'characters of {fill!r}). It would stall scans of large data.')
        if t_large > _PROBE_MIN_FOR_RATIO and t_large / max(t_small, 1e-9) > _PROBE_MAX_RATIO:
            return False, (f'Pattern scales super-linearly with input size (ReDoS risk) '
                           f'on input made of {fill!r}. Anchor it with a lookbehind or '
                           f'avoid overlapping quantifiers.')
    return True, ''


def is_safe_regex(pattern):
    return validate_regex(pattern)[0]


# ---------------------------------------------------------------------------
# Scanner hot path
# ---------------------------------------------------------------------------

def find_matches(compiled, text):
    """
    All non-empty full matches (group 0) of a compiled pattern in text.

    Unlike re.findall(), the result doesn't depend on whether the pattern has
    capture groups: findall() returns the *group* instead of the match, which
    made IBAN undetectable and reported e.g. "RSA" for a private key.
    """
    if compiled.groups == 0:
        # findall() already returns full matches and avoids Match objects
        return [m for m in compiled.findall(text) if m]
    return [m.group(0) for m in compiled.finditer(text) if m.group(0)]


def safe_findall(pattern, text, timeout=None):
    """
    In-process full-match search with a cached compiled pattern, for the
    scanner. Returns the full matched strings (see find_matches()).

    Patterns must have been admitted with validate_regex(); `timeout` is
    accepted for backward compatibility and ignored (see module docstring).
    """
    return find_matches(get_compiled(pattern), text)
