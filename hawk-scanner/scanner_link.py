"""Shared contract between the dashboard API and the scanner service.

The API used to start scans with `docker exec hawk-scanner ...`, which
required mounting the host Docker socket into the internet-facing
dashboard container (root on the host for anyone who compromises the API).
Instead, the scanner container runs scanner_service.py, a small HTTP
service reachable only on the internal Docker network, and the API talks
to it with a shared token.

Token: SCANNER_API_TOKEN if set; otherwise a random token persisted at
<data dir>/.scanner_token (0600), which both containers share through the
data volume. The service creates it on first start; the API reads it.
"""
import hmac
import os
import re
import secrets

DEFAULT_PORT = 8790
EXIT_MARKER = "__POIROT_SCAN_EXIT__"

# run_hawk_scanner.py flags the service accepts; anything else is rejected.
ALLOWED_FLAGS = {"--events": False, "--sources": True,
                 "--selected-sources": True, "--scan-id": True}

_ENV_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
# Variables that change how the interpreter/loader runs code.
_ENV_DENY_PREFIXES = ("LD_", "DYLD_", "PYTHON")
_ENV_DENY = {"PATH", "HOME", "IFS", "BASH_ENV", "ENV", "SHELL"}


def token_path():
    data_dir = os.environ.get("SCANNER_TOKEN_DIR") or os.path.dirname(
        os.environ.get("ALERTS_DB_PATH", "/app/data/alerts.db"))
    return os.path.join(data_dir, ".scanner_token")


def load_token(create=False):
    """Return the shared token (env var wins). With create=True, generate and
    persist one if none exists. Returns None if unavailable."""
    env = os.environ.get("SCANNER_API_TOKEN", "").strip()
    if env:
        return env
    path = token_path()
    try:
        with open(path) as f:
            tok = f.read().strip()
            if tok:
                return tok
    except OSError:
        pass
    if not create:
        return None
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tok = secrets.token_urlsafe(32)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(tok)
    return tok


def token_matches(presented, expected):
    return bool(presented) and bool(expected) and hmac.compare_digest(
        presented.encode(), expected.encode())


def validate_args(args):
    """Only known run_hawk_scanner.py flags, each with its value if any."""
    if not isinstance(args, list) or not all(isinstance(a, str) for a in args):
        raise ValueError("args must be a list of strings")
    i = 0
    while i < len(args):
        flag = args[i]
        if flag not in ALLOWED_FLAGS:
            raise ValueError(f"flag not allowed: {flag!r}")
        if ALLOWED_FLAGS[flag]:
            if i + 1 >= len(args) or args[i + 1].startswith("--"):
                raise ValueError(f"{flag} needs a value")
            i += 1
        i += 1
    return args


def validate_env(env):
    """Configuration variables only: no loader/interpreter overrides."""
    if not isinstance(env, dict):
        raise ValueError("env must be an object")
    clean = {}
    for k, v in env.items():
        if not isinstance(k, str) or not _ENV_NAME.match(k):
            raise ValueError(f"invalid env name: {k!r}")
        if k.upper() in _ENV_DENY or k.upper().startswith(_ENV_DENY_PREFIXES):
            raise ValueError(f"env var not allowed: {k}")
        if not isinstance(v, str):
            raise ValueError(f"env value for {k} must be a string")
        clean[k] = v
    return clean
