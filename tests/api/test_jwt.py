"""JWT path of require_auth, with a locally generated RSA key standing in for Keycloak's JWKS."""
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

pytestmark = pytest.mark.api

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _FakeJWKS:
    def get_signing_key_from_jwt(self, token):
        return type("K", (), {"key": _KEY.public_key()})()


@pytest.fixture(autouse=True)
def fake_keycloak(api_module, monkeypatch):
    import auth_middleware
    monkeypatch.setattr(auth_middleware, "_get_jwks_client", lambda: _FakeJWKS())
    return auth_middleware


def _token(mw, **overrides):
    claims = {
        "iss": mw.ISSUER, "aud": "poirot-api", "azp": "poirot-dashboard",
        "sub": "u1", "preferred_username": "alice", "exp": int(time.time()) + 300,
        "realm_access": {"roles": ["viewer", "default-roles-poirot"]},
    }
    claims.update(overrides)
    return jwt.encode(claims, _KEY, algorithm="RS256")


def _me(client, token):
    return client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})


def test_dashboard_user_token_is_accepted(client, fake_keycloak):
    r = _me(client, _token(fake_keycloak, realm_access={"roles": ["analyst"]}))
    assert r.status_code == 200
    assert r.get_json()["role"] == "analyst"


def test_service_account_token_is_rejected(client, fake_keycloak):
    # client_credentials grant on poirot-api: azp=poirot-api, default roles (viewer)
    tok = _token(fake_keycloak, azp="poirot-api", preferred_username="service-account-poirot-api")
    assert _me(client, tok).status_code == 401


def test_token_from_other_client_is_rejected(client, fake_keycloak):
    assert _me(client, _token(fake_keycloak, azp="some-other-app")).status_code == 401


@pytest.mark.parametrize("claim,value", [
    ("aud", "another-api"),
    ("iss", "http://evil/realms/poirot"),
    ("exp", 1),
])
def test_invalid_claims_are_rejected(client, fake_keycloak, claim, value):
    assert _me(client, _token(fake_keycloak, **{claim: value})).status_code == 401


def test_token_signed_with_other_key_is_rejected(client, fake_keycloak):
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    tok = jwt.encode({"iss": fake_keycloak.ISSUER, "aud": "poirot-api", "azp": "poirot-dashboard",
                      "exp": int(time.time()) + 300}, other, algorithm="RS256")
    assert _me(client, tok).status_code == 401


def test_viewer_cannot_use_admin_endpoints(client, fake_keycloak):
    r = client.get("/api/auth/api-keys", headers={"Authorization": f"Bearer {_token(fake_keycloak)}"})
    assert r.status_code == 403
