"""
Keycloak JWT + API Key authentication middleware for Poirot DSPM.

Validates Keycloak-issued JWTs (RS256/JWKS) and Poirot-managed API Keys.
Feature flag AUTH_ENABLED controls whether auth is enforced.
"""

import os
from functools import wraps

from flask import request, jsonify, g
from jwt import PyJWKClient
from jwt import decode as jwt_decode
from jwt.exceptions import ExpiredSignatureError, InvalidTokenError

from auth_models import get_api_key_by_hash, update_api_key_last_used

# ── Config ───────────────────────────────────────────────────────────────────

KEYCLOAK_URL = os.environ.get("KEYCLOAK_URL", "http://keycloak:8080")
KEYCLOAK_REALM = os.environ.get("KEYCLOAK_REALM", "poirot")
KEYCLOAK_PUBLIC_URL = os.environ.get("KEYCLOAK_PUBLIC_URL", KEYCLOAK_URL)
AUTH_ENABLED = os.environ.get("AUTH_ENABLED", "false").lower() == "true"

JWKS_URL = f"{KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/certs"
ISSUER = f"{KEYCLOAK_PUBLIC_URL}/realms/{KEYCLOAK_REALM}"

_jwks_client = None


def _get_jwks_client():
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = PyJWKClient(JWKS_URL, cache_jwk_set=True, lifespan=300)
    return _jwks_client


# ── Decorators ───────────────────────────────────────────────────────────────

def require_auth(f):
    """Verify request has a valid Keycloak JWT or Poirot API Key."""
    @wraps(f)
    def decorated(*args, **kwargs):
        if not AUTH_ENABLED:
            g.current_user = {"role": "admin", "email": "anonymous", "name": "anonymous"}
            g.auth_method = "none"
            return f(*args, **kwargs)

        # 1. Try JWT (Keycloak) — from header or query param (for SSE/EventSource)
        auth_header = request.headers.get("Authorization", "")
        token = None
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
        elif request.args.get("token"):
            token = request.args.get("token")
        if token:
            try:
                jwks_client = _get_jwks_client()
                signing_key = jwks_client.get_signing_key_from_jwt(token)
                payload = jwt_decode(
                    token,
                    signing_key.key,
                    algorithms=["RS256"],
                    audience="poirot-api",
                    issuer=ISSUER,
                    options={"verify_exp": True},
                )
                roles = payload.get("realm_access", {}).get("roles", [])
                role = "viewer"
                if "admin" in roles:
                    role = "admin"
                elif "analyst" in roles:
                    role = "analyst"

                g.current_user = {
                    "sub": payload.get("sub"),
                    "email": payload.get("email", ""),
                    "name": payload.get("preferred_username", ""),
                    "role": role,
                    "roles": roles,
                }
                g.auth_method = "jwt"
                return f(*args, **kwargs)
            except ExpiredSignatureError:
                return jsonify({"error": "token_expired", "message": "Token expirado"}), 401
            except InvalidTokenError:
                return jsonify({"error": "invalid_token", "message": "Token inválido"}), 401
            except Exception:
                return jsonify({"error": "auth_error", "message": "Error de autenticación"}), 401

        # 2. Try API Key (Poirot-managed)
        api_key = request.headers.get("X-API-Key", "")
        if api_key.startswith("poirot_sk_"):
            from auth_models import _hash_key
            key_hash = _hash_key(api_key)
            api_key_record = get_api_key_by_hash(key_hash)
            if api_key_record and not api_key_record["revoked_at"]:
                g.current_user = {
                    "role": api_key_record["role"],
                    "api_key_id": api_key_record["id"],
                    "name": api_key_record["name"],
                    "email": "",
                }
                g.auth_method = "api_key"
                update_api_key_last_used(api_key_record["id"])
                return f(*args, **kwargs)
            return jsonify({"error": "invalid_api_key", "message": "API Key inválida o revocada"}), 401

        # 3. No credentials
        return jsonify({"error": "unauthorized", "message": "Se requiere autenticación"}), 401

    return decorated


def require_role(*roles):
    """Verify the authenticated user has one of the required roles."""
    def decorator(f):
        @wraps(f)
        @require_auth
        def decorated(*args, **kwargs):
            user_role = g.current_user.get("role", "")
            if user_role not in roles:
                return jsonify({
                    "error": "forbidden",
                    "message": f"Se requiere rol: {', '.join(roles)}"
                }), 403
            return f(*args, **kwargs)
        return decorated
    return decorator
