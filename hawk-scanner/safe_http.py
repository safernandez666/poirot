"""urlopen restricted to http(s).

Webhook and Ollama URLs come from configuration. Plain urllib also honours
file:// (and other handlers), which would let a crafted URL read local
files, so every outbound request goes through safe_urlopen().
"""
from urllib.request import Request, urlopen

ALLOWED_SCHEMES = ("http", "https")


def safe_urlopen(req, timeout):
    """urlopen() for a Request or URL string, rejecting non-http(s) schemes."""
    if not isinstance(req, Request):
        req = Request(req)
    if req.type not in ALLOWED_SCHEMES:
        raise ValueError(f"Refusing URL scheme {req.type!r}: only http/https allowed")
    return urlopen(req, timeout=timeout)  # scheme checked above  # nosec B310
