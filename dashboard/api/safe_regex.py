"""
Safe regex validation with ReDoS protection.

This module provides functions to validate regex patterns for potentially
dangerous constructs that could lead to Regular Expression Denial of Service (ReDoS).
"""

import re
import time

# Patterns that are known to cause catastrophic backtracking (ReDoS)
DANGEROUS_PATTERNS = [
    r'\([^)]+\+\)\+',           # (a+)+ pattern - nested quantifiers
    r'\([^)]+\*\)\*',           # (a*)* pattern
    r'\([^)]+\+\)\*',           # (a+)* pattern
    r'\([^)]+\*\)\+',           # (a*)+ pattern
    r'\([^)]+\|[^)]+\)\+',      # (a|aa)+ pattern - alternation with quantifier
    r'\([^)]+\|[^)]+\)\*',      # (a|aa)* pattern
]

# Maximum complexity limits
MAX_PATTERN_LENGTH = 500
MAX_NESTING_DEPTH = 3
MAX_EXECUTION_TIME = 0.1  # 100ms threshold for test execution


def _count_nesting(pattern: str) -> int:
    """Count maximum nesting depth of parentheses in pattern."""
    depth = 0
    max_depth = 0
    in_char_class = False
    
    for char in pattern:
        if char == '[' and not in_char_class:
            in_char_class = True
        elif char == ']' and in_char_class:
            in_char_class = False
        elif not in_char_class:
            if char == '(':
                depth += 1
                max_depth = max(max_depth, depth)
            elif char == ')':
                depth -= 1
    
    return max_depth


def _has_dangerous_patterns(pattern: str) -> tuple[bool, str | None]:
    """Check for known dangerous ReDoS patterns."""
    for dangerous in DANGEROUS_PATTERNS:
        if re.search(dangerous, pattern, re.IGNORECASE):
            return True, f"Pattern contains dangerous ReDoS construct matching: {dangerous}"
    return False, None


def validate_regex(pattern: str) -> tuple[bool, str | None]:
    """
    Validate a regex pattern for ReDoS safety.
    
    Args:
        pattern: The regex pattern to validate
        
    Returns:
        Tuple of (is_safe, error_message)
        - is_safe: True if pattern passes all checks
        - error_message: Description of why pattern is unsafe, or None if safe
    """
    if not pattern or not isinstance(pattern, str):
        return False, "Pattern must be a non-empty string"
    
    # Check pattern length
    if len(pattern) > MAX_PATTERN_LENGTH:
        return False, f"Pattern too long ({len(pattern)} chars, max {MAX_PATTERN_LENGTH})"
    
    # Check nesting depth
    nesting_depth = _count_nesting(pattern)
    if nesting_depth > MAX_NESTING_DEPTH:
        return False, f"Pattern nesting too deep ({nesting_depth}, max {MAX_NESTING_DEPTH})"
    
    # Check for dangerous patterns
    has_dangerous, danger_msg = _has_dangerous_patterns(pattern)
    if has_dangerous:
        return False, danger_msg
    
    # Try to compile the pattern
    try:
        compiled = re.compile(pattern)
    except re.error as e:
        return False, f"Invalid regex syntax: {e}"
    
    # Test execution time with strings designed to trigger backtracking
    test_strings = [
        "a" * 20,
        "a" * 50,
        "a" * 100,
        "ab" * 20 + "a",  # Odd length to avoid simple matches
    ]
    
    for test_str in test_strings:
        start_time = time.time()
        try:
            compiled.search(test_str)
            elapsed = time.time() - start_time
            if elapsed > MAX_EXECUTION_TIME:
                return False, f"Pattern execution too slow ({elapsed:.3f}s on {len(test_str)} chars, max {MAX_EXECUTION_TIME}s)"
        except Exception as e:
            return False, f"Pattern execution error: {e}"
    
    return True, None


def is_safe_regex(pattern: str) -> bool:
    """
    Quick check if a regex pattern is safe.
    
    Args:
        pattern: The regex pattern to check
        
    Returns:
        True if pattern is safe, False otherwise
    """
    safe, _ = validate_regex(pattern)
    return safe


def safe_finditer(pattern: str, text: str, timeout: float = 5.0):
    """
    Execute re.finditer with a timeout to prevent ReDoS.
    
    Args:
        pattern: Compiled regex pattern or string
        text: Text to search
        timeout: Maximum execution time in seconds
        
    Yields:
        Match objects from re.finditer
        
    Raises:
        TimeoutError: If execution exceeds timeout
    """
    import signal
    
    def timeout_handler(signum, frame):
        raise TimeoutError(f"Regex execution timed out after {timeout}s")
    
    # Set timeout using alarm (Unix) or threading (Windows fallback)
    try:
        old_handler = signal.signal(signal.SIGALRM, timeout_handler)
        signal.alarm(int(timeout))
        
        if isinstance(pattern, str):
            pattern = re.compile(pattern)
        
        for match in pattern.finditer(text):
            yield match
            
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old_handler)
        
    except AttributeError:
        # Windows doesn't have SIGALRM, use threading fallback
        import threading
        
        result = []
        exception = []
        
        def do_search():
            try:
                if isinstance(pattern, str):
                    p = re.compile(pattern)
                else:
                    p = pattern
                result.extend(list(p.finditer(text)))
            except Exception as e:
                exception.append(e)
        
        thread = threading.Thread(target=do_search)
        thread.daemon = True
        thread.start()
        thread.join(timeout)
        
        if thread.is_alive():
            raise TimeoutError(f"Regex execution timed out after {timeout}s")
        
        if exception:
            raise exception[0]
        
        for match in result:
            yield match


def safe_findall(pattern: str, text: str, timeout: float = 5.0) -> list:
    """
    Execute re.findall with a timeout to prevent ReDoS.
    
    Args:
        pattern: Compiled regex pattern or string
        text: Text to search
        timeout: Maximum execution time in seconds
        
    Returns:
        List of matches
        
    Raises:
        TimeoutError: If execution exceeds timeout
    """
    return list(safe_finditer(pattern, text, timeout))


# Pre-compiled safe patterns for common use cases
SAFE_PATTERNS = {
    'credit_card': re.compile(r'\b(?:\d[ -]*?){13,16}\b'),
    'email': re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b'),
    'ssn': re.compile(r'\b\d{3}-\d{2}-\d{4}\b'),
    'phone_us': re.compile(r'\b\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b'),
    'ip_address': re.compile(r'\b(?:\d{1,3}\.){3}\d{1,3}\b'),
    'api_key': re.compile(r'\b(?:api[_-]?key|apikey)[\s]*[:=][\s]*["\']?[a-zA-Z0-9]{16,}["\']?\b', re.IGNORECASE),
}


def get_safe_pattern(name: str) -> re.Pattern | None:
    """
    Get a pre-compiled safe pattern by name.
    
    Args:
        name: Name of the pattern ('credit_card', 'email', etc.)
        
    Returns:
        Compiled regex pattern or None if not found
    """
    return SAFE_PATTERNS.get(name)
