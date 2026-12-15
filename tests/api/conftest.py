"""
In-process fixture for the Flask API (no Docker, Keycloak or scanner needed).

Auth is enabled; requests authenticate with real Poirot API keys created
for each role, exercising the same require_auth/require_role code paths
as production.
"""
import importlib
import os
import shutil
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture(scope="session")
def api_env(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("poirot")
    shutil.copy(os.path.join(ROOT, "hawk-scanner", "fingerprint.yml"), tmp / "fingerprint.yml")
    shutil.copy(os.path.join(ROOT, "hawk-scanner", "connection.yml"), tmp / "connection.yml")
    (tmp / ".env").write_text("")
    env = {
        "AUTH_ENABLED": "true",
        "API_KEY_SECRET": "test-secret",
        "ALERTS_DB_PATH": str(tmp / "alerts.db"),
        "POIROT_ENV_PATH": str(tmp / ".env"),
        "FINGERPRINT_PATH": str(tmp / "fingerprint.yml"),
        "CONNECTION_PATH": str(tmp / "connection.yml"),
        "HITS_DATA_DIR": str(tmp),
        "KEYCLOAK_URL": "http://127.0.0.1:9",  # unreachable on purpose
        # Scans run the real scanner from the checkout as a local subprocess
        "SCANNER_MODE": "local",
        "POIROT_SCANNER_DIR": os.path.join(ROOT, "hawk-scanner"),
        "POIROT_RESULTS_DIR": str(tmp / "results"),
        "SCAN_PROCESSES": "1",
    }
    (tmp / "results").mkdir()
    os.environ.update(env)
    return tmp


@pytest.fixture(scope="session")
def api_module(api_env):
    # dashboard/api must win over hawk-scanner for clashing module names (api, notification_manager...)
    api_dir = os.path.join(ROOT, "dashboard", "api")
    sys.path.remove(api_dir) if api_dir in sys.path else None
    sys.path.insert(0, api_dir)
    for name in ("api", "core", "shared_path", "env_file", "auth_middleware", "auth_routes",
                 "auth_models", "notification_manager", *[m for m in list(sys.modules) if m.startswith("routes_")]):
        sys.modules.pop(name, None)
    api = importlib.import_module("api")
    api.app.config["TESTING"] = True
    api.limiter.enabled = False
    yield api
    try:
        api.scheduler.shutdown(wait=False)
    except Exception:
        pass


@pytest.fixture(scope="session")
def keys(api_module):
    from auth_models import create_api_key
    return {role: create_api_key(f"test-{role}", role, "pytest")["key"] for role in ("admin", "analyst", "viewer")}


@pytest.fixture
def client(api_module):
    return api_module.app.test_client()


@pytest.fixture
def as_role(client, keys):
    """as_role('viewer').get(url) -> response, authenticated with that role's API key."""
    class _Caller:
        def __init__(self, role):
            self.headers = {"X-API-Key": keys[role]}

        def __getattr__(self, method):
            fn = getattr(client, method)
            return lambda url, **kw: fn(url, headers={**self.headers, **kw.pop("headers", {})}, **kw)

    return _Caller


@pytest.fixture(scope="session")
def scanner_mod(api_module):
    """Scan state and scanner-mode settings (dashboard/api/scanner.py)."""
    return sys.modules["routes_scanner"]


@pytest.fixture(scope="session")
def core_mod(api_module):
    """Shared config/helpers (dashboard/api/core.py)."""
    return sys.modules["core"]
