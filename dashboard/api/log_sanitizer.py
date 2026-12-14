"""
Log sanitizer — masks sensitive values in log messages.

Usage:
    from log_sanitizer import sanitize
    print(f"[mysql] Error: {sanitize(str(e))}")
"""

import re


def _mask(value, keep_last=4):
    """Mask a string, keeping only the last N characters visible."""
    if len(value) <= keep_last:
        return '****'
    return '****' + value[-keep_last:]


def sanitize(msg):
    """Sanitize a log message by masking sensitive values.

    Handles: AWS keys, JWTs, passwords in key=value pairs,
    connection strings (user:pass@host), and webhook URLs.
    """
    if not isinstance(msg, str):
        msg = str(msg)

    # AWS access keys
    msg = re.sub(r'AKIA[A-Z0-9]{12,}', 'AKIA****', msg)

    # JWT tokens
    msg = re.sub(
        r'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}',
        'eyJ****',
        msg,
    )

    # password/secret/token/key values in key=value or key: value pairs
    def _redact_kv(m):
        return m.group(1) + _mask(m.group(2))

    msg = re.sub(
        r'((?:password|passwd|pwd|secret|token|api_key|apikey|api-key|auth|credential)[=:\s"\']*)(\S{4,})',
        _redact_kv,
        msg,
        flags=re.IGNORECASE,
    )

    # user:pass@host in connection strings
    msg = re.sub(r'(://[^:]+:)([^@]+)(@)', r'\g<1>****\g<3>', msg)

    # Webhook URLs (mask the token portion)
    msg = re.sub(r'(hooks\.slack\.com/services/)\S+', r'\g<1>****', msg)
    msg = re.sub(r'(webhook\.office\.com/webhookb2/)\S+', r'\g<1>****', msg)

    return msg
