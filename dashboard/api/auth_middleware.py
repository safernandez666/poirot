"""
Keycloak JWT + API Key authentication middleware for Poirot DSPM.

Validates Keycloak-issued JWTs (RS256/JWKS) and Poirot-managed API Keys.
Feature flag AUTH_ENABLED controls whether auth is enforced.
"""

import logging
import os
from functools import wraps

from flask import request, jsonify, g
from jwt import PyJWKClient
from jwt import decode as jwt_decode
from jwt.exceptions import ExpiredSignatureError, InvalidTokenError

from auth_models import get_api_key_by_hash, update_api_key_last_used

logger = logging.getLogger("poirot.auth")

# ── Config ───────────────────────────────────────────────────────────────────

KEYCLOAK_URL = os.environ.get("KEYCLOAK_URL", "http://keycloak:8080")
KEYCLOAK_REALM = os.environ.get("KEYCLOAK_REALM", "poirot")
KEYCLOAK_PUBLIC_URL = os.environ.get("KEYCLOAK_PUBLIC_URL", KEYCLOAK_URL)
AUTH_ENABLED = os.environ.get("AUTH_ENABLED", "true").lower() == "true"

# Only user tokens issued to these Keycloak clients are accepted. Service
# account tokens (client_credentials) are rejected: they carry the realm's
# default roles (viewer) and anyone holding the client secret could mint
# them. Programmatic access uses Poirot API keys instead.
ALLOWED_TOKEN_CLIENTS = {
    c.strip() for c in os.environ.get("KEYCLOAK_ALLOWED_CLIENTS", "poirot-dashboard").split(",") if c.strip()
}

JWKS_URL = f"{KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/certs"
ISSUER = f"{KEYCLOAK_PUBLIC_URL}/realms/{KEYCLOAK_REALM}"

# ── Fix 3: Startup warning for localhost KEYCLOAK_PUBLIC_URL ─────────────────

if AUTH_ENABLED:
    if "localhost" in KEYCLOAK_PUBLIC_URL or "127.0.0.1" in KEYCLOAK_PUBLIC_URL:
        logger.warning(
            "AUTH_ENABLED=true but KEYCLOAK_PUBLIC_URL=%s contains localhost. "
            "Browsers on remote machines won't be able to reach Keycloak for login. "
            "Set KEYCLOAK_PUBLIC_URL=http://<your-server-ip>:8180 in your .env file.",
            KEYCLOAK_PUBLIC_URL,
        )
    logger.info("Auth enabled — JWKS_URL=%s, ISSUER=%s", JWKS_URL, ISSUER)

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

        # 1. Try JWT (Keycloak) — Authorization header only. Tokens in the URL
        #    leak into proxy/access logs; SSE uses single-use stream tickets.
        auth_header = request.headers.get("Authorization", "")
        token = None
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
        if token:
            try:
                logger.debug("JWT validation: JWKS_URL=%s, ISSUER=%s, audience=poirot-api", JWKS_URL, ISSUER)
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
                if payload.get("azp") not in ALLOWED_TOKEN_CLIENTS:
                    logger.warning("JWT rejected: azp=%s not allowed", payload.get("azp"))
                    return jsonify({"error": "invalid_token", "message": "Token inválido"}), 401
                if str(payload.get("preferred_username", "")).startswith("service-account-"):
                    logger.warning("JWT rejected: service account token")
                    return jsonify({"error": "invalid_token", "message": "Token inválido"}), 401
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
                logger.warning("JWT expired (token prefix: %s...)", token[:8])
                return jsonify({"error": "token_expired", "message": "Token expirado"}), 401
            except InvalidTokenError as e:
                logger.warning("JWT invalid: %s", e)
                return jsonify({"error": "invalid_token", "message": "Token inválido"}), 401
            except Exception:
                logger.exception("Unexpected auth error (JWKS_URL=%s, ISSUER=%s)", JWKS_URL, ISSUER)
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
