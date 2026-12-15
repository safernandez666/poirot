"""Helpers for the integration tests (see conftest.py)."""
import os

import pytest
import requests

API = os.environ.get("API_BASE_URL", "http://localhost:8080").rstrip("/")
KC = os.environ.get("KEYCLOAK_URL", "http://localhost:8180").rstrip("/")
REALM = "poirot"
ROLES = ("admin", "analyst", "viewer")


def _reachable():
    try:
        return (requests.get(f"{API}/api/health", timeout=3).ok
                and requests.get(f"{KC}/realms/{REALM}", timeout=3).ok)
    except requests.RequestException:
        return False


class KeycloakAdmin:
    def __init__(self):
        r = requests.post(f"{KC}/realms/master/protocol/openid-connect/token", data={
            "grant_type": "password", "client_id": "admin-cli",
            "username": os.environ.get("KC_ADMIN_USER", "admin"),
            "password": os.environ.get("KC_ADMIN_PASSWORD", "admin"),
        }, timeout=10)
        if not r.ok:
            msg = "Keycloak admin login failed; set KC_ADMIN_USER/KC_ADMIN_PASSWORD"
            if os.environ.get("POIROT_REQUIRE_STACK"):  # CI: never pass by skipping
                pytest.fail(msg)
            pytest.skip(msg)
        self.h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        self.base = f"{KC}/admin/realms/{REALM}"

    def req(self, method, path, **kw):
        r = requests.request(method, f"{self.base}{path}", headers=self.h, timeout=10, **kw)
        r.raise_for_status()
        return r

    def client(self, client_id):
        return self.req("GET", "/clients", params={"clientId": client_id}).json()[0]

    def set_direct_grants(self, client_id, enabled):
        rep = self.client(client_id)
        rep["directAccessGrantsEnabled"] = enabled
        self.req("PUT", f"/clients/{rep['id']}", json=rep)

    def create_user(self, username, password, role):
        r = self.req("POST", "/users", json={
            "username": username, "enabled": True, "emailVerified": True,
            "email": f"{username}@poirot.test", "firstName": "RBAC", "lastName": role,
            "credentials": [{"type": "password", "value": password, "temporary": False}],
        })
        user_id = r.headers["Location"].rsplit("/", 1)[-1]
        role_rep = self.req("GET", f"/roles/{role}").json()
        self.req("POST", f"/users/{user_id}/role-mappings/realm", json=[role_rep])
        return user_id

    def delete_user(self, user_id):
        requests.delete(f"{self.base}/users/{user_id}", headers=self.h, timeout=10)


def password_token(client_id, username, password, client_secret=None):
    data = {"grant_type": "password", "client_id": client_id,
            "username": username, "password": password, "scope": "openid"}
    if client_secret:
        data["client_secret"] = client_secret
    r = requests.post(f"{KC}/realms/{REALM}/protocol/openid-connect/token", data=data, timeout=10)
    r.raise_for_status()
    return r.json()["access_token"]



def api(method, path, token=None, **kw):
    headers = kw.pop("headers", {})
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return requests.request(method, f"{API}{path}", headers=headers, timeout=15, **kw)
