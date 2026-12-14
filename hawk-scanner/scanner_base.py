#!/usr/bin/env python3
"""
Shared scanner logic for Poirot DSPM.

Provides pattern loading, text scanning with validator support,
and consistent finding construction used by all scanners.

Includes a global pattern cache that pre-compiles regex patterns
once per fingerprint file, shared across all scanners in a scan run.
"""

import json
import os
import re
import sys
import threading
import yaml
from safe_regex import safe_findall, find_matches
from validators import get_validator
from confidence import calculate_confidence


# ── Global pattern cache ──────────────────────────────────────────────────────
# Key: fingerprint file path, Value: {name: {regex, compiled, severity, ...}}
_pattern_cache = {}
_cache_lock = threading.Lock()

# ── Pattern hit ranking ───────────────────────────────────────────────────────
# Tracks cumulative hit counts across scans. Patterns with more hits are
# evaluated first, reducing the number of regex evaluations needed.
_HITS_FILE = os.path.join(os.environ.get('HITS_DATA_DIR', '/app/data'), 'pattern_hits.json')
_hit_counts = {}  # {pattern_name: int}
_hit_lock = threading.Lock()


def load_patterns(fingerprint_path):
    """
    Load patterns from fingerprint.yml with caching.
    On first call, patterns are loaded from disk and regex patterns are
    pre-compiled. Subsequent calls return the cached version.
    Returns {name: {regex, compiled, severity, validator, category}} dict.
    """
    with _cache_lock:
        if fingerprint_path in _pattern_cache:
            return _pattern_cache[fingerprint_path]

    with open(fingerprint_path, 'r') as f:
        data = yaml.safe_load(f) or {}

    patterns = {}
    for name, config in data.items():
        if isinstance(config, dict) and 'regex' in config:
            regex_str = config['regex']
            compiled = _try_compile(regex_str)
            patterns[name] = {
                'regex': regex_str,
                'compiled': compiled,
                'severity': config.get('severity', 'MEDIUM'),
                'validator': config.get('validator'),
                'category': config.get('category', ''),
            }
        elif isinstance(config, str):
            compiled = _try_compile(config)
            patterns[name] = {
                'regex': config,
                'compiled': compiled,
                'severity': 'MEDIUM',
                'validator': None,
                'category': '',
            }

    with _cache_lock:
        _pattern_cache[fingerprint_path] = patterns
    return patterns


def invalidate_pattern_cache(fingerprint_path=None):
    """Clear cached patterns. If path is None, clears all."""
    with _cache_lock:
        if fingerprint_path:
            _pattern_cache.pop(fingerprint_path, None)
        else:
            _pattern_cache.clear()


def _try_compile(regex_str):
    """Pre-compile a regex pattern, returning None on error."""
    try:
        return re.compile(regex_str)
    except re.error:
        return None


def load_hit_counts():
    """Load persisted pattern hit counts from disk."""
    global _hit_counts
    try:
        with open(_HITS_FILE, 'r') as f:
            _hit_counts = json.load(f)
    except (OSError, json.JSONDecodeError):
        _hit_counts = {}


def save_hit_counts():
    """Persist pattern hit counts to disk."""
    with _hit_lock:
        data = dict(_hit_counts)
    os.makedirs(os.path.dirname(_HITS_FILE), exist_ok=True)
    try:
        with open(_HITS_FILE, 'w') as f:
            json.dump(data, f, indent=2)
    except OSError:
        pass


def get_hit_counts():
    """Return a copy of current hit counts."""
    with _hit_lock:
        return dict(_hit_counts)


def _record_hit(pattern_name):
    """Increment hit count for a pattern (thread-safe)."""
    with _hit_lock:
        _hit_counts[pattern_name] = _hit_counts.get(pattern_name, 0) + 1


def _ranked_pattern_order(patterns):
    """
    Return pattern names sorted by descending hit frequency.
    Patterns with more historical hits are evaluated first.
    New/unseen patterns go to the end in original dict order.
    """
    with _hit_lock:
        counts = dict(_hit_counts)
    ranked = sorted(
        patterns.keys(),
        key=lambda n: counts.get(n, 0),
        reverse=True,
    )
    return ranked


# ── Scan plan: per-pattern-set precomputation ────────────────────────────────
# Built once per patterns dict instead of on every scan_text() call.
#
# * combined: one alternation of all combinable patterns. Most cells contain
#   nothing sensitive; a single search() rejects them instead of N searches.
#   search() on an alternation matches iff at least one alternative matches.
# * literal: a substring every match of the pattern must contain (e.g. "ghp_",
#   "AKIA", "-----BEGIN"). If it isn't in the text the pattern can't match,
#   which skips most regex work on large texts (S3 objects).
# Both are pure optimisations: results are identical to running every pattern.

try:  # Python 3.11+
    import re._parser as _sre_parse
    import re._constants as _sre_const
except ImportError:  # pragma: no cover - older Pythons
    import sre_parse as _sre_parse
    import sre_constants as _sre_const

_GLOBAL_FLAGS_RE = re.compile(r'^\(\?([aiLmsux]+)\)')
_plans = {}
_plans_lock = threading.Lock()


def _required_literal(regex):
    """Longest literal substring that every match of `regex` must contain, or ''."""
    try:
        parsed = _sre_parse.parse(regex)
    except Exception:
        return ''
    if parsed.state.flags & re.IGNORECASE:
        return ''
    best = ['']

    def walk(items):
        run = []
        for op, av in items:
            if op is _sre_const.LITERAL:
                run.append(chr(av))
                continue
            if len(run) > len(best[0]):
                best[0] = ''.join(run)
            run = []
            if op is _sre_const.SUBPATTERN:
                _group, add_flags, _del_flags, sub = av
                if not add_flags & re.IGNORECASE:
                    walk(sub)
            elif op in (_sre_const.MAX_REPEAT, _sre_const.MIN_REPEAT):
                lo, _hi, sub = av
                if lo >= 1:
                    walk(sub)
            # BRANCH, IN, ANY, AT, ASSERT*, GROUPREF...: not required as literals
        if len(run) > len(best[0]):
            best[0] = ''.join(run)

    walk(parsed)
    return best[0]


def _combinable(regex):
    """Rewrite a pattern so it can be an alternative of a combined regex, or None."""
    try:
        _sre_parse.parse(regex)  # must be valid on its own
    except Exception:
        return None
    if '(?P=' in regex or re.search(r'\\[1-9]', regex):
        return None  # backreferences would point at the wrong group
    m = _GLOBAL_FLAGS_RE.match(regex)
    if m:  # global flags are only allowed at the very start: make them scoped
        regex = f'(?{m.group(1)}:{regex[m.end():]})'
    return f'(?:{regex})'


def _build_scan_plan(patterns):
    order = _ranked_pattern_order(patterns)
    entries = []
    alternatives = []
    always = []  # patterns that couldn't join the combined prefilter
    for name in order:
        info = patterns[name]
        compiled = info.get('compiled')
        entries.append((name, info, compiled, _required_literal(info['regex']) if compiled else ''))
        alt = _combinable(info['regex']) if compiled is not None else None
        if alt is None:
            always.append(name)
        else:
            alternatives.append(alt)
    combined = None
    if alternatives and not always:
        try:
            combined = re.compile('|'.join(alternatives))
        except re.error:
            combined = None
    return {'patterns': patterns, 'entries': entries, 'combined': combined}


def _get_scan_plan(patterns):
    key = id(patterns)
    plan = _plans.get(key)
    if plan is None or plan['patterns'] is not patterns:
        plan = _build_scan_plan(patterns)
        with _plans_lock:
            _plans[key] = plan
    return plan


def scan_text(text, patterns, context=None, early_exit=False):
    """
    Scan text against all patterns. Uses pre-compiled regex when available.
    Patterns are evaluated in hit-frequency order (most-matched first).
    Runs post-match validators when defined.

    Args:
        text: Text to scan.
        patterns: Pattern dict from load_patterns().
        context: Optional dict with column_name, file_path, etc.
        early_exit: If True, return after first match (fast mode for large datasets).

    Returns list of {pattern_name, severity, matches, sample_text, confidence} for all hits.
    """
    hits = []
    plan = _get_scan_plan(patterns)
    combined = plan['combined']
    if combined is not None and combined.search(text) is None:
        return hits  # no pattern can match anywhere in text
    for name, info, compiled, literal in plan['entries']:
        if literal and literal not in text:
            continue
        try:
            if compiled is not None:
                found = find_matches(compiled, text)
            else:
                found = safe_findall(info['regex'], text)
        except (re.error, TimeoutError):
            continue
        if not found:
            continue

        # Apply validator if defined
        validator_name = info.get('validator')
        has_validator = bool(validator_name)
        validator_passed = False
        if validator_name:
            validator_fn = get_validator(validator_name)
            if validator_fn:
                validated = []
                for m in found:
                    try:
                        if validator_fn(str(m)):
                            validated.append(m)
                    except Exception:
                        validated.append(m)  # keep match if validator errors
                found = validated
                if not found:
                    continue
                validator_passed = True

        # Calculate confidence score
        representative_match = str(found[0]) if found else ''
        conf_context = dict(context or {})
        conf_context['has_validator'] = has_validator
        conf_context['validator_passed'] = validator_passed
        conf_context['category'] = info.get('category', '')
        confidence = calculate_confidence(representative_match, name, conf_context)

        _record_hit(name)
        hits.append({
            'pattern_name': name,
            'severity': info['severity'],
            'matches': list(dict.fromkeys(str(m) for m in found[:5])),
            'sample_text': text[:200],
            'confidence': confidence,
        })
        if early_exit:
            return hits
    return hits


# ── Multi-core scanning ──────────────────────────────────────────────────────
# Python's re engine holds the GIL, so the scanners' I/O threads never ran
# regex work in parallel. Large batches of text are sent to a process pool;
# I/O stays in threads. Workers load the patterns from the fingerprint file
# themselves (cached per process), so only text and results cross processes.

def _cgroup_cpu_limit():
    """CPU limit from the container's cgroup (v2 cpu.max or v1 CFS quota), or None."""
    try:
        with open('/sys/fs/cgroup/cpu.max') as f:          # cgroup v2: "max 100000" / "50000 100000"
            quota, period = f.read().split()[:2]
        if quota != 'max':
            return int(quota) / int(period)
    except (OSError, ValueError):
        pass
    try:                                                   # cgroup v1
        with open('/sys/fs/cgroup/cpu/cpu.cfs_quota_us') as f:
            quota = int(f.read())
        with open('/sys/fs/cgroup/cpu/cpu.cfs_period_us') as f:
            period = int(f.read())
        if quota > 0 and period > 0:
            return quota / period
    except (OSError, ValueError):
        pass
    return None


def _default_scan_processes():
    """
    CPUs actually usable by this container, capped at 8. Honours the cgroup
    CPU quota (e.g. a Kubernetes limit of 500m -> 1 -> scan in-process), so
    a small pod doesn't fork one worker per node core and run out of memory.
    """
    try:
        cpus = len(os.sched_getaffinity(0))
    except (AttributeError, OSError):
        cpus = os.cpu_count() or 1
    limit = _cgroup_cpu_limit()
    if limit is not None:
        cpus = min(cpus, max(1, int(limit)))
    return max(1, min(cpus, 8))


SCAN_PROCESSES = int(os.environ.get('SCAN_PROCESSES', _default_scan_processes()))
POOL_MIN_CHARS = 32_768     # smaller batches are cheaper to scan in-process
POOL_CHUNK_CHARS = 65_536   # target text volume per task sent to a worker

_pool = None
_pool_lock = threading.Lock()
_pool_broken = False


def _make_pool():
    import multiprocessing
    from concurrent.futures import ProcessPoolExecutor
    # fork is fast and inherits loaded modules; start_scan_pool() is called
    # before the scanner starts threads so workers fork from a single thread.
    ctx = multiprocessing.get_context('fork' if sys.platform.startswith('linux') else None)
    return ProcessPoolExecutor(max_workers=SCAN_PROCESSES, mp_context=ctx)


def _noop():
    return os.getpid()


def start_scan_pool():
    """Create and warm up the worker pool. Call from the main thread, early."""
    global _pool
    if SCAN_PROCESSES <= 1 or _pool_broken:
        return None
    with _pool_lock:
        if _pool is None:
            _pool = _make_pool()
            # Forces the workers to start now (before other threads exist)
            for f in [_pool.submit(_noop) for _ in range(SCAN_PROCESSES)]:
                f.result()
    return _pool


def shutdown_scan_pool():
    global _pool
    with _pool_lock:
        if _pool is not None:
            _pool.shutdown(wait=True, cancel_futures=True)
            _pool = None


def _scan_chunk(fingerprint_path, items):
    patterns = load_patterns(fingerprint_path)
    return [scan_text(text, patterns, context=ctx) for text, ctx in items]


def _chunks(items):
    chunk, size = [], 0
    for item in items:
        chunk.append(item)
        size += len(item[0])
        if size >= POOL_CHUNK_CHARS:
            yield chunk
            chunk, size = [], 0
    if chunk:
        yield chunk


def scan_batch(items, patterns, fingerprint_path=None):
    """
    Scan many (text, context) items. Returns one hits list per item, in order.

    Batches with at least POOL_MIN_CHARS of text are split across the worker
    pool when one is available (fingerprint_path is required so workers can
    load the same patterns); otherwise items are scanned in-process.
    """
    global _pool_broken
    pool = None
    if fingerprint_path and SCAN_PROCESSES > 1 and not _pool_broken:
        if sum(len(t) for t, _ in items) >= POOL_MIN_CHARS:
            try:
                pool = _pool or start_scan_pool()
            except Exception as e:
                print(f"  [scan] cannot start worker pool ({type(e).__name__}); scanning in-process")
                _pool_broken = True
    if pool is None:
        return [scan_text(text, patterns, context=ctx) for text, ctx in items]
    try:
        futures = [pool.submit(_scan_chunk, fingerprint_path, chunk) for chunk in _chunks(items)]
        results = [hits for f in futures for hits in f.result()]
    except Exception as e:  # BrokenProcessPool, pickling errors...: degrade, don't fail the scan
        print(f"  [scan] worker pool unavailable ({type(e).__name__}); scanning in-process")
        _pool_broken = True
        return [scan_text(text, patterns, context=ctx) for text, ctx in items]
    # Hit counts are kept by the parent process (used for pattern ranking)
    for hits in results:
        for hit in hits:
            _record_hit(hit['pattern_name'])
    return results


def scan_cells(cells, patterns, fingerprint_path=None):
    """
    Scan DB cells given as (column_name, value) pairs; None values are skipped.
    Returns [(column_name, hits), ...] for cells with at least one hit.
    """
    cells = [(col, str(value)) for col, value in cells if value is not None]
    results = scan_batch([(text, {'column_name': col}) for col, text in cells], patterns, fingerprint_path)
    return [(col, hits) for (col, _), hits in zip(cells, results) if hits]


def build_finding(data_source, hit, source_name=None, **location_fields):
    """
    Build a consistent finding dict from a scan hit and location metadata.
    """
    finding = {
        'data_source': data_source,
        'source_name': source_name or data_source,
        'pattern_name': hit['pattern_name'],
        'severity': hit['severity'],
        'confidence': hit.get('confidence', 0.5),
        'matches': hit['matches'],
        'sample_text': hit['sample_text'],
    }
    finding.update(location_fields)
    return finding
