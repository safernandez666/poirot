"""Integration tests against a running stack (API + real Keycloak).

    docker compose up -d
    pytest tests/integration -m "integration or rbac"

Env: API_BASE_URL (default http://localhost:8080), KEYCLOAK_URL (default
http://localhost:8180), KC_ADMIN_USER / KC_ADMIN_PASSWORD (Keycloak admin
console; see `docker compose logs poirot-init`). Skipped when the stack is
not reachable.

The fixtures don't touch existing users: they create temporary users per
role and temporarily enable the password grant on the poirot-dashboard
client, and undo both afterwards.
"""
import os
import secrets

import pytest

from kc_helpers import API, KC, ROLES, KeycloakAdmin, _reachable, password_token


@pytest.fixture(scope="session")
def kc_admin():
    if not _reachable():
        msg = f"stack not reachable at {API} / {KC}"
        if os.environ.get("POIROT_REQUIRE_STACK"):  # CI: never pass by skipping
            pytest.fail(msg)
        pytest.skip(msg)
    return KeycloakAdmin()


@pytest.fixture(scope="session")
def rbac_users(kc_admin):
    """{role: (username, password)} for temporary users, one per role."""
    created, users = [], {}
    kc_admin.set_direct_grants("poirot-dashboard", True)
    try:
        for role in ROLES:
            username, password = f"rbac-{role}-{secrets.token_hex(3)}", secrets.token_urlsafe(18)
            created.append(kc_admin.create_user(username, password, role))
            users[role] = (username, password)
        yield users
    finally:
        for user_id in created:
            kc_admin.delete_user(user_id)
        kc_admin.set_direct_grants("poirot-dashboard", False)


@pytest.fixture(scope="session")
def tokens(rbac_users):
    """Dashboard (azp=poirot-dashboard) access tokens per role."""
    return {role: password_token("poirot-dashboard", *creds) for role, creds in rbac_users.items()}
