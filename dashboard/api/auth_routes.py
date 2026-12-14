"""
Auth blueprint for Poirot DSPM.

Endpoints:
  GET  /api/auth/me         — Current user info (from JWT or API Key)
  GET  /api/auth/api-keys   — List API keys (admin only)
  POST /api/auth/api-keys   — Create API key (admin only)
  DELETE /api/auth/api-keys/<id> — Revoke API key (admin only)
  GET  /api/auth/users      — List Keycloak realm users (admin only, proxy)
  GET  /api/auth/keycloak/realm — Get Keycloak realm settings (admin only)
  PUT  /api/auth/keycloak/realm — Update Keycloak realm settings (admin only)
"""

import os

from flask import Blueprint, jsonify, request, g
from dotenv import set_key

from auth_middleware import require_auth, require_role
from auth_models import create_api_key, list_api_keys, revoke_api_key

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

KEYCLOAK_URL = os.environ.get("KEYCLOAK_URL", "http://keycloak:8080")
KEYCLOAK_REALM = os.environ.get("KEYCLOAK_REALM", "poirot")
KEYCLOAK_PUBLIC_URL = os.environ.get("KEYCLOAK_PUBLIC_URL", KEYCLOAK_URL)
AUTH_ENABLED = os.environ.get("AUTH_ENABLED", "true").lower() == "true"
ENV_PATH = os.environ.get('POIROT_ENV_PATH', '/app/.env')


def _get_service_account_token():
    """Get a service account token from Keycloak for Admin API calls."""
    import requests as http_requests

    token_url = f"{KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/token"
    client_id = os.environ.get("KEYCLOAK_CLIENT_ID", "poirot-api")
    # Same variable the realm import uses; no hard-coded fallback secret.
    client_secret = os.environ.get("KEYCLOAK_CLIENT_SECRET") or os.environ.get("KC_API_CLIENT_SECRET")
    if not client_secret:
        return None

    token_resp = http_requests.post(token_url, data={
        "grant_type": "client_credentials",
        "client_id": client_id,
        "client_secret": client_secret,
    }, timeout=10)

    if token_resp.status_code != 200:
        return None
    return token_resp.json().get("access_token")


def _env_set(key, value):
    """Set value in .env file and update current environment."""
    try:
        os.makedirs(os.path.dirname(ENV_PATH), exist_ok=True)
        str_value = str(value) if value is not None else ''
        set_key(ENV_PATH, key, str_value, quote_mode='always')
        os.environ[key] = str_value
        return True
    except Exception as e:
        print(f"[env] Error setting {key}: {e}")
        return False


# ── /api/auth/config (public — no auth required) ────────────────────────────

@auth_bp.route("/config", methods=["GET"])
def auth_config():
    """Public endpoint: return auth configuration for the frontend."""
    return jsonify({
        "auth_enabled": AUTH_ENABLED,
        "keycloak_url": KEYCLOAK_PUBLIC_URL,
        "keycloak_realm": KEYCLOAK_REALM,
        "keycloak_client_id": "poirot-dashboard",
    })


# ── /api/auth/me ─────────────────────────────────────────────────────────────

@auth_bp.route("/me", methods=["GET"])
@require_auth
def auth_me():
    """Return info about the currently authenticated user."""
    user = g.current_user
    return jsonify({
        "sub": user.get("sub", ""),
        "email": user.get("email", ""),
        "name": user.get("name", ""),
        "roles": user.get("roles", [user.get("role", "viewer")]),
        "role": user.get("role", "viewer"),
        "auth_method": g.auth_method,
    })


# ── /api/auth/api-keys ──────────────────────────────────────────────────────

@auth_bp.route("/api-keys", methods=["GET"])
@require_role("admin")
def get_api_keys():
    """List all active API keys."""
    keys = list_api_keys()
    return jsonify({"api_keys": keys})


@auth_bp.route("/api-keys", methods=["POST"])
@require_role("admin")
def create_api_key_endpoint():
    """Create a new API key. Returns the full key only once."""
    data = request.get_json(force=True, silent=True) or {}
    name = data.get("name", "").strip()
    role = data.get("role", "viewer").strip()

    if not name:
        return jsonify({"error": "validation_error", "message": "name es requerido"}), 422
    if role not in ("admin", "analyst", "viewer"):
        return jsonify({"error": "validation_error", "message": "role debe ser admin, analyst o viewer"}), 422

    created_by = g.current_user.get("sub", g.current_user.get("name", "unknown"))
    result = create_api_key(name, role, created_by)
    return jsonify(result), 201


@auth_bp.route("/api-keys/<int:key_id>", methods=["DELETE"])
@require_role("admin")
def delete_api_key(key_id):
    """Revoke an API key."""
    revoked = revoke_api_key(key_id)
    if not revoked:
        return jsonify({"error": "not_found", "message": "API key no encontrada o ya revocada"}), 404
    return jsonify({"message": "API key revocada"})


# ── /api/auth/users (proxy to Keycloak Admin API) ───────────────────────────

@auth_bp.route("/users", methods=["GET"])
@require_role("admin")
def list_users():
    """
    List users in the Keycloak realm.
    Uses the poirot-api service account to query the Keycloak Admin API.
    """
    try:
        import requests as http_requests

        sa_token = _get_service_account_token()
        if not sa_token:
            return jsonify({"error": "keycloak_error", "message": "No se pudo obtener token de servicio"}), 502

        # Query users
        users_url = f"{KEYCLOAK_URL}/admin/realms/{KEYCLOAK_REALM}/users"
        users_resp = http_requests.get(users_url, headers={
            "Authorization": f"Bearer {sa_token}",
        }, params={"max": 100}, timeout=10)

        if users_resp.status_code != 200:
            return jsonify({"error": "keycloak_error", "message": "No se pudo listar usuarios"}), 502

        kc_users = users_resp.json()
        users = []
        for u in kc_users:
            users.append({
                "id": u.get("id"),
                "username": u.get("username"),
                "email": u.get("email", ""),
                "enabled": u.get("enabled", False),
                "created_at": u.get("createdTimestamp"),
            })

        return jsonify({"users": users})

    except Exception as e:
        return jsonify({"error": "keycloak_error", "message": f"Error al consultar Keycloak: {str(e)}"}), 502


# ── /api/auth/keycloak/realm (Keycloak realm settings) ──────────────────────

@auth_bp.route("/keycloak/realm", methods=["GET"])
@require_role("admin")
def get_keycloak_realm():
    """Get Keycloak realm settings (SSL mode, brute force, etc.)."""
    try:
        import requests as http_requests

        sa_token = _get_service_account_token()
        if not sa_token:
            return jsonify({"error": "keycloak_error", "message": "No se pudo obtener token de servicio"}), 502

        realm_url = f"{KEYCLOAK_URL}/admin/realms/{KEYCLOAK_REALM}"
        resp = http_requests.get(realm_url, headers={
            "Authorization": f"Bearer {sa_token}",
        }, timeout=10)

        if resp.status_code != 200:
            return jsonify({"error": "keycloak_error", "message": "No se pudo obtener configuración del realm"}), 502

        realm = resp.json()
        return jsonify({
            "ssl_required": realm.get("sslRequired", "none"),
            "brute_force_protected": realm.get("bruteForceProtected", False),
        })

    except Exception as e:
        return jsonify({"error": "keycloak_error", "message": f"Error al consultar Keycloak: {str(e)}"}), 502


@auth_bp.route("/keycloak/realm", methods=["PUT"])
@require_role("admin")
def update_keycloak_realm():
    """Update Keycloak realm settings (SSL mode)."""
    try:
        import requests as http_requests

        data = request.get_json(force=True, silent=True) or {}
        ssl_required = data.get("ssl_required")

        if ssl_required not in ("none", "external", "all"):
            return jsonify({"error": "validation_error", "message": "ssl_required debe ser none, external o all"}), 422

        sa_token = _get_service_account_token()
        if not sa_token:
            return jsonify({"error": "keycloak_error", "message": "No se pudo obtener token de servicio"}), 502

        # Update realm in Keycloak (runtime)
        realm_url = f"{KEYCLOAK_URL}/admin/realms/{KEYCLOAK_REALM}"
        resp = http_requests.put(realm_url, headers={
            "Authorization": f"Bearer {sa_token}",
            "Content-Type": "application/json",
        }, json={"sslRequired": ssl_required}, timeout=10)

        if resp.status_code not in (200, 204):
            return jsonify({"error": "keycloak_error", "message": "No se pudo actualizar el realm"}), 502

        # Persist in .env for restart survival
        _env_set("KC_SSL_REQUIRED", ssl_required)

        return jsonify({"message": "SSL mode updated", "ssl_required": ssl_required})

    except Exception as e:
        return jsonify({"error": "keycloak_error", "message": f"Error al actualizar Keycloak: {str(e)}"}), 502
