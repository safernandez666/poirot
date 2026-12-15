"""RBAC end to end with real Keycloak-issued JWTs (signature, issuer,
audience, azp, realm-role mapping), complementing the in-process API-key
tests in tests/api."""
import base64
import json

import pytest
import requests

from kc_helpers import KC, REALM, api, password_token

pytestmark = [pytest.mark.integration, pytest.mark.rbac]

# (method, path, json body, roles allowed). Chosen to have no side effects:
# reads, stop with no scan running, and an admin-only create with an invalid
# body (authorization is checked before validation).
MATRIX = [
    ("GET", "/api/alerts", None, {"admin", "analyst", "viewer"}),
    ("GET", "/api/system/info", None, {"admin", "analyst", "viewer"}),
    ("POST", "/api/scanner/stop", None, {"admin", "analyst"}),
    ("GET", "/api/config/connection", None, {"admin"}),
    ("POST", "/api/config/patterns", {}, {"admin"}),
]


@pytest.mark.parametrize("role", ["admin", "analyst", "viewer"])
@pytest.mark.parametrize("method,path,body,allowed", MATRIX, ids=[f"{m} {p}" for m, p, _, _ in MATRIX])
def test_role_matrix(tokens, role, method, path, body, allowed):
    r = api(method, path, tokens[role], json=body)
    if role in allowed:
        assert r.status_code not in (401, 403), (role, r.status_code, r.text[:200])
    else:
        assert r.status_code == 403, (role, r.status_code, r.text[:200])


def test_auth_me_reports_the_mapped_role(tokens, rbac_users):
    for role, token in tokens.items():
        me = api("GET", "/api/auth/me", token).json()
        assert me.get("role") == role, me


def test_requests_without_valid_token_are_rejected(tokens):
    assert api("GET", "/api/alerts").status_code == 401
    assert api("GET", "/api/alerts", "not-a-jwt").status_code == 401
    # Tampered payload (role escalation attempt): signature no longer matches
    header, payload, sig = tokens["viewer"].split(".")
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    claims.setdefault("realm_access", {})["roles"] = ["admin"]
    forged = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()
    assert api("GET", "/api/config/connection", f"{header}.{forged}.{sig}").status_code == 401
    # Token in the URL is not accepted (only the Authorization header)
    assert api("GET", f"/api/alerts?token={tokens['admin']}").status_code == 401


def test_tokens_from_other_clients_and_service_accounts_are_rejected(kc_admin, rbac_users):
    client = kc_admin.client("poirot-api")
    secret = kc_admin.req("GET", f"/clients/{client['id']}/client-secret").json()["value"]
    # Service account (client_credentials): carries default roles, must not be accepted
    r = requests.post(f"{KC}/realms/{REALM}/protocol/openid-connect/token", data={
        "grant_type": "client_credentials", "client_id": "poirot-api", "client_secret": secret}, timeout=10)
    assert r.ok, r.text
    assert api("GET", "/api/alerts", r.json()["access_token"]).status_code == 401
    # A real user's token, but issued to another client (azp=poirot-api)
    other = password_token("poirot-api", *rbac_users["admin"], client_secret=secret)
    assert api("GET", "/api/alerts", other).status_code == 401
