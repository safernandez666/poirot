import json
import os
import time

import pytest

from secret_masking import SECRET_MASK

pytestmark = pytest.mark.api

MYSQL = {"host": "db", "port": 3306, "user": "scanner", "password": "Sup3rSecret!", "database": "app"}


@pytest.fixture
def mysql_source(as_role):
    r = as_role("admin").post("/api/config/sources", json={"type": "mysql", "name": "prod", "config": MYSQL})
    assert r.status_code == 201, r.get_json()
    yield
    as_role("admin").delete("/api/config/sources/mysql/prod")


def _source(resp, name="prod"):
    return next(s for s in resp.get_json()["sources"] if s["name"] == name)


# ── Authentication ─────────────────────────────────────────────────────────

def test_requires_authentication(client):
    assert client.get("/api/config/sources").status_code == 401


def test_jwt_in_query_string_is_not_accepted(client):
    r = client.get("/api/config/sources?token=eyJhbGciOiJSUzI1NiJ9.e30.x")
    assert r.status_code == 401


# ── Secret masking ─────────────────────────────────────────────────────────

@pytest.mark.parametrize("role", ["viewer", "analyst", "admin"])
def test_source_credentials_are_masked_for_every_role(as_role, mysql_source, role):
    r = as_role(role).get("/api/config/sources")
    assert r.status_code == 200
    cfg = _source(r)["config"]
    assert cfg["password"] == SECRET_MASK
    assert cfg["user"] == "scanner"
    assert "Sup3rSecret!" not in r.get_data(as_text=True)


def test_editing_source_with_masked_password_keeps_stored_password(as_role, mysql_source):
    cfg = _source(as_role("admin").get("/api/config/sources"))["config"]
    cfg["database"] = "app2"
    r = as_role("admin").put("/api/config/sources/mysql/prod", json={"config": cfg})
    assert r.status_code == 200
    stored = json.loads(os.environ["SOURCE_MYSQL_PROD"])
    assert stored["password"] == "Sup3rSecret!"
    assert stored["database"] == "app2"


def test_adding_source_with_masked_placeholder_is_rejected(as_role):
    r = as_role("admin").post("/api/config/sources",
                              json={"type": "mysql", "name": "bad", "config": {**MYSQL, "password": SECRET_MASK}})
    assert r.status_code == 400


def test_notification_secrets_are_masked_and_preserved(as_role):
    admin = as_role("admin")
    r = admin.put("/api/config/notifications/thehive",
                  json={"enabled": False, "url": "http://thehive:9000", "api_key": "th-key-123"})
    assert r.status_code == 200
    channel = as_role("viewer").get("/api/config/notifications").get_json()["channels"]["thehive"]
    assert channel["api_key"] == SECRET_MASK
    # UI saves the form back unchanged -> stored key must survive
    admin.put("/api/config/notifications/thehive", json=channel)
    assert os.environ["THEHIVE_API_KEY"] == "th-key-123"


@pytest.mark.parametrize("role,status", [("viewer", 403), ("analyst", 403), ("admin", 200)])
def test_raw_connection_config_is_admin_only(as_role, role, status):
    assert as_role(role).get("/api/config/connection").status_code == status


# ── Regex sandbox ──────────────────────────────────────────────────────────

def test_redos_pattern_does_not_hang_the_api(as_role):
    start = time.time()
    r = as_role("viewer").post("/api/patterns/test-regex",
                               json={"regex": r"\w*\s*\w*\s*\w*\s*=", "test_text": "a" * 10_000})
    assert r.status_code == 400
    assert time.time() - start < 10


def test_regex_tester_returns_full_matches(as_role):
    r = as_role("viewer").post("/api/patterns/test-regex",
                               json={"regex": r"(\d{3})-(\d{2})-\d{4}", "test_text": "ssn 123-45-6789"})
    assert r.status_code == 200
    assert r.get_json() == {"valid": True, "matches": ["123-45-6789"], "match_count": 1}


def test_creating_redos_pattern_is_rejected(as_role):
    r = as_role("admin").post("/api/config/patterns",
                              json={"name": "evil", "regex": r"(a+)+b", "severity": "LOW"})
    assert r.status_code == 400


# ── SSE stream tickets ─────────────────────────────────────────────────────

def test_stream_ticket_requires_auth(client):
    assert client.post("/api/scanner/stream-ticket", json={"scan_id": "s1"}).status_code == 401


def test_stream_ticket_is_single_use_and_bound_to_scan(as_role, client):
    ticket = as_role("viewer").post("/api/scanner/stream-ticket", json={"scan_id": "s1"}).get_json()["ticket"]
    assert client.get(f"/api/scanner/stream?scan_id=other&ticket={ticket}").status_code == 401
    ticket = as_role("viewer").post("/api/scanner/stream-ticket", json={"scan_id": "s1"}).get_json()["ticket"]
    first = client.get(f"/api/scanner/stream?scan_id=s1&ticket={ticket}")
    assert first.status_code == 200 and first.mimetype == "text/event-stream"
    first.close()
    assert client.get(f"/api/scanner/stream?scan_id=s1&ticket={ticket}").status_code == 401


def test_stream_without_ticket_or_header_is_rejected(client):
    assert client.get("/api/scanner/stream?scan_id=s1").status_code == 401


# ── CORS ───────────────────────────────────────────────────────────────────

def test_cors_allows_dashboard_origin_only(client):
    ok = client.options("/api/stats", headers={"Origin": "http://localhost:8080",
                                               "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("Access-Control-Allow-Origin") == "http://localhost:8080"
    evil = client.options("/api/stats", headers={"Origin": "https://evil.example",
                                                 "Access-Control-Request-Method": "GET"})
    assert "Access-Control-Allow-Origin" not in evil.headers
    assert evil.headers.get("Access-Control-Allow-Private-Network") != "true"


# ── Every route requires authentication unless explicitly public ─────────

# Anonymous access is intentional only for these (path, method) pairs.
PUBLIC_ROUTES = {
    ("/api/health", "GET"),                 # container healthcheck
    ("/api/auth/config", "GET"),            # login page needs the Keycloak URL
    ("/api/scanner/stream", "GET"),         # authenticates via single-use ticket
    ("/api/auth/debug", "GET"),             # 404 unless POIROT_AUTH_DEBUG=true
}


def _anonymous_calls(api_module):
    for rule in api_module.app.url_map.iter_rules():
        if not rule.rule.startswith("/api/"):
            continue
        path = rule.rule
        for arg in rule.arguments:
            path = path.replace(f"<{arg}>", "x").replace(f"<int:{arg}>", "1")
            path = path.replace(f"<path:{arg}>", "x")
        for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
            yield rule.rule, method, path


def test_all_routes_require_auth_except_allowlist(api_module, client):
    exposed = []
    for rule, method, path in _anonymous_calls(api_module):
        if (rule, method) in PUBLIC_ROUTES:
            continue
        status = client.open(path, method=method, json={}).status_code
        if status != 401:
            exposed.append(f"{method} {rule} -> {status}")
    assert not exposed, "routes reachable without auth:\n" + "\n".join(exposed)


def test_auth_debug_disabled_by_default(client, monkeypatch):
    assert client.get("/api/auth/debug").status_code == 404
    monkeypatch.setenv("POIROT_AUTH_DEBUG", "true")
    assert client.get("/api/auth/debug").status_code == 200


def test_system_info_requires_auth(as_role, client):
    assert client.get("/api/system/info").status_code == 401
    assert as_role("viewer").get("/api/system/info").status_code == 200


def test_insecure_defaults_reported(core_mod, as_role, monkeypatch):
    assert as_role("viewer").get("/api/system/info").get_json()["insecure_defaults"] == []
    monkeypatch.setenv("KC_API_CLIENT_SECRET", "-change-me-in-production")
    monkeypatch.delenv("API_KEY_SECRET")
    assert core_mod._insecure_defaults() == ["API_KEY_SECRET", "KC_API_CLIENT_SECRET"]


@pytest.mark.parametrize("stype,config,status", [
    ("gdrive", {"folder_name": "Finance"}, 400),
    ("gdrive", {"credentials_json": '{"type": "service_account"}'}, 201),
    ("gdrive", {"credentials_file": "/app/credentials/sa.json"}, 201),
    ("onedrive", {"client_id": "c", "client_secret": "s", "tenant_id": "t"}, 400),
    ("onedrive", {"client_id": "c", "client_secret": "s", "tenant_id": "t", "user_id": "ana@corp.com"}, 201),
    ("onedrive", {"client_id": "c", "client_secret": "s", "tenant_id": "t", "refresh_token": "r"}, 201),
])
def test_cloud_source_validation(as_role, stype, config, status):
    admin = as_role("admin")
    r = admin.post("/api/config/sources", json={"type": stype, "name": "v", "config": config})
    assert r.status_code == status, r.get_json()
    if status == 201:
        listed = next(s for s in admin.get("/api/config/sources").get_json()["sources"] if s["name"] == "v")
        assert "BEGIN" not in str(listed) and "service_account" not in str(listed)
        admin.delete(f"/api/config/sources/{stype}/v")


def test_connection_yml_survives_backslashes_in_source_values(as_role, api_env):
    """_build_connection_yml used re.sub with the YAML as replacement string, so
    backslash escapes in values (\\n in a JSON key, a 'p\\ss' password) were
    interpreted: connection.yml got raw line breaks and was corrupted."""
    import yaml
    admin = as_role("admin")
    tricky = {"host": "db", "port": 3306, "user": "u", "database": "d", "password": r"p\ss\n\1\g<0>"}
    sa = '{"type": "service_account", "private_key": "-----BEGIN KEY-----\\nAAAA\\n-----END KEY-----\\n"}'
    r1 = admin.post("/api/config/sources", json={"type": "mysql", "name": "bs", "config": tricky})
    r2 = admin.post("/api/config/sources", json={"type": "gdrive", "name": "bs", "config": {"credentials_json": sa}})
    try:
        assert r1.status_code == 201 and r2.status_code == 201, (r1.get_json(), r2.get_json())
        sources = yaml.safe_load(open(api_env / "connection.yml"))["sources"]
        assert sources["mysql"]["bs"]["password"] == tricky["password"]
        assert sources["gdrive"]["bs"]["credentials_json"] == sa
    finally:
        admin.delete("/api/config/sources/gdrive/bs")
        admin.delete("/api/config/sources/mysql/bs")
    # after deleting, the file is still valid and the sources are gone
    sources = yaml.safe_load(open(api_env / "connection.yml"))["sources"] or {}
    assert "bs" not in sources.get("mysql", {}) and "bs" not in sources.get("gdrive", {})
