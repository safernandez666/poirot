#!/usr/bin/env python3
"""
API REST para el Dashboard DSPM.

App entry point (gunicorn api:app): creates the Flask app and registers the
blueprints. Endpoints live in routes_*.py and scanner.py; shared config,
helpers and state in core.py.
"""
import os

import shared_path  # noqa: F401  (must precede the shared-module imports)
import core  # loads .env before anything reads the environment
from core import DB_PATH, _init_db_tables, limiter, scheduler
from flask import Flask, jsonify, request
from flask_cors import CORS

from auth_models import init_api_keys_table
from auth_routes import auth_bp
import routes_ai
import routes_alerts
import routes_notifications
import routes_patterns
import routes_reports
import routes_scheduler
import routes_sources
import routes_system
import routes_thehive
import routes_scanner

app = Flask(__name__)
_API_START_TIME = core._API_START_TIME

_cors_origins = os.environ.get("CORS_ALLOWED_ORIGINS", "http://localhost:8080").split(",")
CORS(app, origins=_cors_origins, supports_credentials=True)

# ── Auth (Keycloak + API Keys) ──────────────────────────────────────────
app.register_blueprint(auth_bp)
init_api_keys_table()

# ── Rate Limiting ────────────────────────────────────────────────────────
limiter.init_app(app)


# ── Security Headers ───────────────────────────────────────────────────
@app.after_request
def set_security_headers(response):
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['X-XSS-Protection'] = '1; mode=block'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'"
    if request.is_secure or request.headers.get('X-Forwarded-Proto') == 'https':
        response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    return response


@app.errorhandler(429)
def ratelimit_handler(e):
    return jsonify({
        "error": "Too many requests. Please wait a moment and try again."
    }), 429


# ── Endpoints ───────────────────────────────────────────────────────────
for _module in (routes_system, routes_alerts, routes_thehive, routes_patterns, routes_sources,
                routes_notifications, routes_scanner, routes_scheduler, routes_ai, routes_reports):
    app.register_blueprint(_module.bp)

# ── Startup: DB tables and scheduled scans ──────────────────────────────
scheduler.start()
_init_db_tables()
routes_scanner._init_scheduler()


if __name__ == '__main__':
    # Crear directorio de datos si no existe
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

    # Production runs gunicorn (dashboard/start.sh); this is the dev server.
    debug_mode = os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'

    if debug_mode:
        app.run(host='0.0.0.0', port=5000, debug=True)  # opt-in FLASK_DEBUG=true only; binds inside the container  # nosec B201 B104
    else:
        app.run(host='0.0.0.0', port=5000, debug=False)  # container listens on all interfaces behind nginx  # nosec B104
