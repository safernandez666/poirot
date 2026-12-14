"""
Safe regex utilities for Poirot DSPM.

Provides ReDoS-resistant regex validation and execution with timeouts.
"""

import re
import signal
import threading


# Maximum seconds allowed for a single regex match operation
REGEX_TIMEOUT = 5

# Pre-compiled pattern cache — avoids re.compile() on every call
_compiled_cache: dict[str, re.Pattern] = {}


def get_compiled(pattern: str, flags: int = 0) -> re.Pattern:
    """Return a cached compiled regex pattern."""
    key = (pattern, flags)
    if key not in _compiled_cache:
        _compiled_cache[key] = re.compile(pattern, flags)
    return _compiled_cache[key]

# Heuristic patterns that indicate potential ReDoS vulnerability.
# These detect nested quantifiers and overlapping alternation.
_REDOS_PATTERNS = [
    # Nested quantifiers: (a+)+ , (a*)*  , (a+)*  , (a*)+
    re.compile(r'\(.*[+*]\).*[+*]'),
    # Overlapping alternation with quantifiers: (a|a)+
    re.compile(r'\([^)]*\|[^)]*\)[+*]'),
    # Repeated overlapping character classes: [a-zA-Z]+[a-z]+
    # (simplified — catches the most common case)
    re.compile(r'\[[^\]]+\][+*]\s*\[[^\]]+\][+*]'),
]


def validate_regex(pattern: str) -> tuple[bool, str]:
    """
    Validate a regex pattern for correctness and ReDoS safety.

    Returns (is_safe, error_message).
    - (True, '') if the pattern is valid and passes heuristic checks.
    - (False, reason) if invalid or potentially vulnerable.
    """
    if not pattern or not pattern.strip():
        return False, 'Regex pattern is empty'

    # Check syntax
    try:
        re.compile(pattern)
    except re.error as e:
        return False, f'Invalid regex syntax: {e}'

    # Heuristic ReDoS checks
    for redos_re in _REDOS_PATTERNS:
        if redos_re.search(pattern):
            return False, (
                'Potentially vulnerable to ReDoS (catastrophic backtracking). '
                'Avoid nested quantifiers like (a+)+, (a*)+, or overlapping alternation.'
            )

    return True, ''


def safe_findall(pattern: str, text: str, timeout: int = REGEX_TIMEOUT) -> list:
    """
    Run re.findall with a timeout to prevent ReDoS hangs.

    Uses signal.alarm on Unix (main thread only) with a threading
    fallback for non-main threads (e.g. Flask request handlers).

    Raises TimeoutError if the regex doesn't complete in time.
    Raises re.error if the pattern is invalid.
    """
    # Try signal-based timeout first (only works in main thread on Unix)
    if _is_main_thread() and hasattr(signal, 'SIGALRM'):
        return _findall_with_signal(pattern, text, timeout)
    return _findall_with_thread(pattern, text, timeout)


def safe_finditer(pattern: str, text: str, flags: int = 0,
                  timeout: int = REGEX_TIMEOUT):
    """
    Run re.finditer with a timeout. Returns list of match objects.

    Falls back to collecting all matches within the timeout window.
    """
    results = []
    exception_holder = [None]

    compiled = get_compiled(pattern, flags)

    def worker():
        try:
            for m in compiled.finditer(text):
                results.append(m)
        except Exception as e:
            exception_holder[0] = e

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    t.join(timeout)

    if t.is_alive():
        raise TimeoutError(
            f'Regex execution timed out after {timeout}s'
        )
    if exception_holder[0]:
        raise exception_holder[0]
    return results


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _is_main_thread() -> bool:
    return threading.current_thread() is threading.main_thread()


def _findall_with_signal(pattern: str, text: str, timeout: int) -> list:
    """Use SIGALRM for timeout (main thread, Unix only)."""
    def _handler(signum, frame):
        raise TimeoutError(
            f'Regex execution timed out after {timeout}s'
        )

    compiled = get_compiled(pattern)
    old_handler = signal.signal(signal.SIGALRM, _handler)
    signal.alarm(timeout)
    try:
        return compiled.findall(text)
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old_handler)


def _findall_with_thread(pattern: str, text: str, timeout: int) -> list:
    """Use a daemon thread for timeout (works in any thread)."""
    result = []
    exception_holder = [None]

    compiled = get_compiled(pattern)

    def worker():
        try:
            result.extend(compiled.findall(text))
        except Exception as e:
            exception_holder[0] = e

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    t.join(timeout)

    if t.is_alive():
        raise TimeoutError(
            f'Regex execution timed out after {timeout}s'
        )
    if exception_holder[0]:
        raise exception_holder[0]
    return result
