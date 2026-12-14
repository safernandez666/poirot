#!/usr/bin/env python3
"""
API REST para el Dashboard DSPM
Expone datos de la base de SQLite de hawk-scanner
"""

import sqlite3
import io
import csv
import json
import re
import signal
import socket
import subprocess
import threading
import time
import uuid
import secrets
import yaml
import requests
from datetime import datetime
from flask import Flask, jsonify, request, Response
from flask_cors import CORS
from apscheduler.schedulers.background import BackgroundScheduler
from dotenv import load_dotenv
from env_file import env_set, env_unset
import os
import sys


def _add_shared_modules_path():
    """
    Modules shared with the scanner (safe_regex, log_sanitizer,
    notification_manager, thehive_integration, email templates) live only in
    hawk-scanner/. In the image they are copied to /app/scanner; in a source
    checkout they are at ../../hawk-scanner. Appended, so dashboard modules win.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    for candidate in (os.environ.get('POIROT_SCANNER_DIR'),
                      os.path.join(here, 'scanner'),
                      os.path.join(here, '..', '..', 'hawk-scanner')):
        if candidate and os.path.isfile(os.path.join(candidate, 'safe_regex.py')):
            path = os.path.abspath(candidate)
            if path not in sys.path:
                sys.path.append(path)
            return path
    raise ImportError('Shared scanner modules not found; set POIROT_SCANNER_DIR')


_SHARED_MODULES_DIR = _add_shared_modules_path()

from safe_regex import sandboxed_finditer, validate_regex
from secret_masking import mask_secrets, merge_secrets, contains_mask
from db_schema import ensure_alerts_schema

# Load .env file if it exists
ENV_PATH = os.environ.get('POIROT_ENV_PATH', '/app/.env')
load_dotenv(ENV_PATH, override=False)

from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

app = Flask(__name__)
_API_START_TIME = datetime.now()

# CORS: restrict to dashboard origin (default localhost:8080, override via env)
_cors_origins = os.environ.get("CORS_ALLOWED_ORIGINS", "http://localhost:8080").split(",")
CORS(app, origins=_cors_origins, supports_credentials=True)

# ── Auth (Keycloak + API Keys) ──────────────────────────────────────────
from auth_middleware import require_auth, require_role
from auth_routes import auth_bp
from auth_models import init_api_keys_table

app.register_blueprint(auth_bp)
init_api_keys_table()

# ── Rate Limiting ────────────────────────────────────────────────────────
limiter = Limiter(
    get_remote_address,
    app=app,
    storage_uri="memory://",
    default_limits=["200/minute"],
)

# Scan cooldown: track last scan completion time
_last_scan_finished_at = 0.0  # epoch timestamp
_SCAN_COOLDOWN_SECONDS = 15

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

scheduler = BackgroundScheduler()
scheduler.start()

# Scanner mode: where scans run.
_SCANNER_LOCAL_DIR = os.environ.get('POIROT_SCANNER_DIR') or '/app/scanner'
_SCANNER_SERVICE_URL = os.environ.get('SCANNER_SERVICE_URL', '').strip().rstrip('/')


def _resolve_scanner_mode():
    """
    SCANNER_MODE selects how scans run; returns True for local, False for service:
      service - POST to the scanner container's internal service
                (scanner_service.py at SCANNER_SERVICE_URL). Supports every
                source type, including GDrive/OneDrive. Default in Compose.
      local   - run the scanner bundled in this image as a subprocess
                (Kubernetes / single container; no GDrive/OneDrive).
      auto    - service if SCANNER_SERVICE_URL is set, otherwise local.
    The former 'docker' mode (docker exec through the host Docker socket)
    was removed; it is treated as 'service'.
    """
    mode = os.environ.get('SCANNER_MODE', 'auto').strip().lower()
    local_available = os.path.exists(os.path.join(_SCANNER_LOCAL_DIR, 'run_hawk_scanner.py'))
    if mode == 'docker':
        print("[scanner] SCANNER_MODE=docker was removed (no Docker socket); using the scanner service")
        mode = 'service'
    if mode == 'local':
        if not local_available:
            print(f"[scanner] SCANNER_MODE=local but {_SCANNER_LOCAL_DIR}/run_hawk_scanner.py is missing")
        return local_available
    if mode == 'service':
        if not _SCANNER_SERVICE_URL:
            print("[scanner] SCANNER_MODE=service but SCANNER_SERVICE_URL is not set")
        return False
    if mode != 'auto':
        print(f"[scanner] Unknown SCANNER_MODE={mode!r}, using auto")
    return not _SCANNER_SERVICE_URL and local_available


_USE_LOCAL_SCANNER = _resolve_scanner_mode()


# Values every install shared before poirot-init generated per-install
# secrets; upgrades keep them until rotated (see hawk-scanner/init_secrets.py).
_PUBLIC_DEFAULT_SECRETS = {
    'API_KEY_SECRET': 'poirot-default-salt-change-me',
    'KC_API_CLIENT_SECRET': '-change-me-in-production',
}


def _insecure_defaults():
    return sorted(k for k, v in _PUBLIC_DEFAULT_SECRETS.items()
                  if os.environ.get(k, v if k == 'API_KEY_SECRET' else '') == v)


if _insecure_defaults():
    print(f"[security] WARNING: public default secrets in use: {', '.join(_insecure_defaults())}."
          " Rotate them: Compose `docker compose logs poirot-init`; Kubernetes/Helm"
          " the poirot-credentials Secret.")


def _scanner_available():
    return _USE_LOCAL_SCANNER or bool(_SCANNER_SERVICE_URL)


print(f"[scanner] mode={'local' if _USE_LOCAL_SCANNER else 'service'}"
      f" (SCANNER_MODE={os.environ.get('SCANNER_MODE', 'auto')}, service_url={_SCANNER_SERVICE_URL or '-'})")

# Path a la base de datos de hawk-scanner
DB_PATH = os.environ.get('ALERTS_DB_PATH', '/app/data/alerts.db')

# Paths a archivos de configuración
FINGERPRINT_PATH = os.environ.get('FINGERPRINT_PATH', '/app/config/fingerprint.yml')
CONNECTION_PATH = os.environ.get('CONNECTION_PATH', '/app/config/connection.yml')

# TheHive config
_THEHIVE_ENABLED_ENV = os.environ.get('THEHIVE_ENABLED', '').lower()


# ==========================================
# ENV FILE HELPERS (Single source of truth)
# ==========================================

def _env_get(key, default=None):
    """Get value from environment (loaded from .env)"""
    return os.environ.get(key, default)


def _env_set(key, value):
    """Set value in .env file and update current environment"""
    try:
        # Ensure directory exists
        os.makedirs(os.path.dirname(ENV_PATH), exist_ok=True)
        
        # Convert value to string
        str_value = str(value) if value is not None else ''
        
        # Write to .env file
        env_set(ENV_PATH, key, str_value)
        
        # Update current process environment
        os.environ[key] = str_value
        
        return True
    except Exception as e:
        print(f"[env] Error setting {key}: {e}")
        return False


def _env_get_bool(key, default=False):
    """Get boolean value from environment"""
    val = _env_get(key, '').lower()
    if val == 'true':
        return True
    if val == 'false':
        return False
    return default


def _env_set_bool(key, value):
    """Set boolean value in .env"""
    return _env_set(key, 'true' if value else 'false')


def _env_delete(key):
    """Remove a key from .env file and current environment"""
    try:
        os.makedirs(os.path.dirname(ENV_PATH), exist_ok=True)
        env_unset(ENV_PATH, key)
        if key in os.environ:
            del os.environ[key]
        return True
    except Exception as e:
        print(f"[env] Error deleting {key}: {e}")
        return False


def _parse_severity_filter(val):
    """Parse comma-separated severity filter"""
    if not val:
        return ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
    return [s.strip() for s in val.split(',') if s.strip()]


def _format_severity_filter(severity_list):
    """Format severity list to comma-separated string"""
    if not severity_list:
        return 'CRITICAL,HIGH,MEDIUM,LOW'
    return ','.join(severity_list)


# ==========================================
# SOURCE ENV VAR HELPERS (.env-based sources)
# ==========================================

_KNOWN_SOURCE_TYPES = ['MYSQL', 'S3', 'GDRIVE', 'ONEDRIVE', 'KAFKA', 'ORACLE', 'MSSQL']


def _source_env_key(source_type, name):
    """Encode source type+name into a SOURCE_* env var key."""
    safe_name = re.sub(r'[^A-Za-z0-9]', '_', name).upper()
    return f"SOURCE_{source_type.upper()}_{safe_name}"


def _load_source_env_files(sources_dir='/app/sources'):
    """Load SOURCE_* vars from .env files dropped by profile-gated services."""
    extra = {}
    if not os.path.isdir(sources_dir):
        return extra
    import glob as _glob
    for env_file in sorted(_glob.glob(os.path.join(sources_dir, '*.env'))):
        try:
            with open(env_file, 'r') as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith('#') or '=' not in line:
                        continue
                    k, v = line.split('=', 1)
                    k = k.strip()
                    v = v.strip()
                    if k.startswith('SOURCE_'):
                        extra[k] = v
        except Exception:
            pass
    return extra


def _get_sources_from_env():
    """
    Read all SOURCE_{TYPE}_{NAME} env vars and return as list of {type, name, config}.
    Also reads from /app/sources/*.env files (written by profile-gated setup services).
    Format: SOURCE_MYSQL_POC_MYSQL={"host":"...","port":3306,...}
    """
    sources = []
    prefix = 'SOURCE_'

    # Merge OS env vars + profile-gated source files
    all_vars = {k: v for k, v in os.environ.items() if k.startswith(prefix)}
    all_vars.update(_load_source_env_files())

    for key in sorted(all_vars.keys()):
        if not key.startswith(prefix):
            continue
        remainder = key[len(prefix):]
        source_type = None
        source_name = None
        for t in _KNOWN_SOURCE_TYPES:
            if remainder.startswith(t + '_') or remainder == t:
                source_type = t.lower()
                raw_name = remainder[len(t):].lstrip('_')
                source_name = raw_name.lower() if raw_name else t.lower()
                break
        if not source_type:
            continue
        try:
            config = json.loads(all_vars[key])
        except (json.JSONDecodeError, ValueError):
            continue
        sources.append({'type': source_type, 'name': source_name, 'config': config})
    return sources


def _build_connection_yml():
    """
    Rebuild ONLY the sources: section of connection.yml using text substitution.
    Never parses + re-dumps the whole file, so ${VAR:-default} placeholders
    in notify/scheduler sections are preserved intact.
    """
    try:
        with open(CONNECTION_PATH, 'r') as f:
            content = f.read()

        # Build sources dict from env vars
        sources = {}
        for s in _get_sources_from_env():
            t, n, c = s['type'], s['name'], s['config']
            if t not in sources:
                sources[t] = {}
            sources[t][n] = c

        # Render sources block as YAML (only this section)
        sources_yaml = yaml.dump(
            {'sources': sources},
            default_flow_style=False, allow_unicode=True, sort_keys=False
        ).strip()  # e.g. "sources:\n  mysql:\n    poc_mysql:\n      ..."

        # Replace 'sources:' block (up to next top-level key or EOF)
        import re as _re
        new_content = _re.sub(
            r'^sources:.*?(?=^\S|\Z)',
            sources_yaml + '\n',
            content,
            flags=_re.MULTILINE | _re.DOTALL
        )

        # Write in-place (same inode) so Docker bind-mount picks up change
        with open(CONNECTION_PATH, 'r+') as f:
            f.seek(0)
            f.write(new_content)
            f.truncate()
    except Exception as e:
        print(f'[config] _build_connection_yml error: {e}')


def _is_thehive_enabled():
    """Verifica si TheHive esta habilitado. Reads from env var (.env is single source of truth).
    connection.yml contains unexpanded ${VAR} placeholders — not used here."""
    return os.environ.get('THEHIVE_ENABLED', '').lower() in ('true', '1', 'yes')


def _get_thehive_config():
    """Lee URL y API key de TheHive desde env vars (.env es la fuente de verdad).
    connection.yml contiene plantillas ${VAR} sin expandir — no se usa aqui."""
    url = os.environ.get('THEHIVE_URL', '').strip() or 'http://thehive:9000'
    api_key = os.environ.get('THEHIVE_API_KEY', '').strip()
    return url, api_key

# Mapa de severidad por patrón (replica severity_classifier.py)
SEVERITY_MAP = {
    "Credit Card - Visa": "CRITICAL",
    "Credit Card - Mastercard": "CRITICAL",
    "Credit Card - American Express": "CRITICAL",
    "Credit Card - Discover": "CRITICAL",
    "AWS Secret Key": "CRITICAL",
    "Private Key": "CRITICAL",
    "Social Security Number (SSN)": "HIGH",
    "AWS Access Key": "HIGH",
    "Generic Password": "HIGH",
    "API Key": "HIGH",
    "JWT Token": "HIGH",
    "URL with Credentials": "HIGH",
    "Email Address": "MEDIUM",
    "Phone Number - US": "MEDIUM",
    "Phone Number - International": "MEDIUM",
    "IP Address - Private": "MEDIUM",
    "IBAN": "MEDIUM",
    "Bitcoin Address": "LOW",
}


def get_db_connection():
    """Obtiene conexión a la base de datos"""
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA journal_mode=WAL')
    return conn


def _init_db_tables():
    """Create all required DB tables if they don't exist."""
    try:
        os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
        conn = sqlite3.connect(DB_PATH, timeout=30)
        conn.execute('PRAGMA journal_mode=WAL')
        # alerts table: single definition shared with the scanner
        ensure_alerts_schema(conn)
        # scan_runs table
        conn.execute('''
            CREATE TABLE IF NOT EXISTS scan_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scan_id TEXT UNIQUE NOT NULL,
                started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at TIMESTAMP,
                status TEXT DEFAULT 'running',
                sources TEXT,
                total_findings INTEGER DEFAULT 0,
                new_findings INTEGER DEFAULT 0,
                duration_seconds REAL,
                events TEXT
            )
        ''')
        # scan_snapshots table — stores alert state after each scan for comparison
        conn.execute('''
            CREATE TABLE IF NOT EXISTS scan_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scan_id TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                total_alerts INTEGER DEFAULT 0,
                by_severity TEXT,
                by_status TEXT,
                by_source TEXT,
                alerts_detail TEXT,
                sources_scanned TEXT DEFAULT ''
            )
        ''')
        conn.execute('CREATE INDEX IF NOT EXISTS idx_snapshot_scan_id ON scan_snapshots(scan_id)')
        # Migration: add sources_scanned column if missing (existing DBs)
        try:
            conn.execute("ALTER TABLE scan_snapshots ADD COLUMN sources_scanned TEXT DEFAULT ''")
        except Exception:
            pass  # column already exists
        # reports table
        conn.execute('''
            CREATE TABLE IF NOT EXISTS reports (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL,
                format TEXT NOT NULL,
                title TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                status TEXT DEFAULT 'completed',
                file_path TEXT,
                file_size INTEGER DEFAULT 0,
                date_range TEXT,
                filters TEXT
            )
        ''')
        conn.commit()
        conn.close()
        print("[db] Tables initialized")
    except Exception as e:
        print(f"[db] Error initializing tables: {e}")


def _init_scan_runs_table():
    """Kept for backward compat — delegates to _init_db_tables."""
    pass


@app.route('/api/health', methods=['GET'])
def health_check():
    """Endpoint de health check"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.now().isoformat(),
        'db_available': os.path.exists(DB_PATH)
    })


@app.route('/api/auth/debug', methods=['GET'])
@limiter.limit("5 per minute")
def auth_debug():
    """Diagnostic endpoint for auth/Keycloak troubleshooting. No auth required,
    so it is disabled (404) unless POIROT_AUTH_DEBUG=true: it reveals internal
    Keycloak URLs and reachability to anonymous callers."""
    if os.environ.get('POIROT_AUTH_DEBUG', 'false').lower() != 'true':
        return jsonify({'error': 'not_found'}), 404
    kc_url = os.environ.get('KEYCLOAK_URL', 'http://keycloak:8080')
    kc_public_url = os.environ.get('KEYCLOAK_PUBLIC_URL', kc_url)
    kc_realm = os.environ.get('KEYCLOAK_REALM', 'poirot')
    kc_client_id = os.environ.get('KEYCLOAK_CLIENT_ID', 'poirot-api')
    auth_enabled = os.environ.get('AUTH_ENABLED', 'true').lower() == 'true'

    # Check if backend can reach Keycloak internally
    kc_reachable = False
    try:
        resp = requests.get(f"{kc_url}/realms/{kc_realm}", timeout=5)
        kc_reachable = resp.status_code == 200
    except Exception:
        pass

    # Check if KEYCLOAK_PUBLIC_URL is reachable (browser-facing URL)
    kc_public_reachable = False
    try:
        resp = requests.get(f"{kc_public_url}/realms/{kc_realm}", timeout=5)
        kc_public_reachable = resp.status_code == 200
    except Exception:
        pass

    return jsonify({
        'auth_enabled': auth_enabled,
        'keycloak_url': kc_url,
        'keycloak_public_url': kc_public_url,
        'keycloak_realm': kc_realm,
        'keycloak_client_id': kc_client_id,
        'keycloak_reachable': kc_reachable,
        'keycloak_public_reachable': kc_public_reachable,
        'timestamp': datetime.now().isoformat(),
    })


@app.route('/api/system/info', methods=['GET'])
@require_auth
def system_info():
    """System info: build, uptime, DB stats, containers."""
    build_commit = os.environ.get('BUILD_COMMIT', 'dev')
    scanner_mode = 'local' if _USE_LOCAL_SCANNER else 'service'
    uptime_seconds = int((datetime.now() - _API_START_TIME).total_seconds())

    # DB stats
    db_info = {'available': False, 'alerts': 0, 'scans': 0}
    try:
        conn = get_db_connection()
        cur = conn.cursor()
        cur.execute('SELECT COUNT(*) FROM alerts')
        db_info['alerts'] = cur.fetchone()[0]
        cur.execute('SELECT COUNT(*) FROM scan_runs')
        db_info['scans'] = cur.fetchone()[0]
        conn.close()
        db_info['available'] = True
    except Exception:
        pass

    # Scanner reachability (the dashboard no longer has the Docker socket,
    # so this reports the scanner service instead of `docker ps`).
    containers = []
    if not _USE_LOCAL_SCANNER and _SCANNER_SERVICE_URL:
        try:
            health = requests.get(f'{_SCANNER_SERVICE_URL}/health', timeout=3).json()
            status = 'up (scanning)' if health.get('running') else 'up'
        except Exception:
            status = 'unreachable'
        containers.append({'name': 'hawk-scanner', 'status': status, 'image': 'scanner service'})

    return jsonify({
        'build_commit': build_commit,
        'scanner_mode': scanner_mode,
        'insecure_defaults': _insecure_defaults(),
        'uptime_seconds': uptime_seconds,
        'db': db_info,
        'containers': containers,
    })


@app.route('/api/dashboard/overview', methods=['GET'])
@require_auth
def dashboard_overview():
    """Return aggregated data for the dashboard overview page in a single call."""
    try:
        conn = get_db_connection()
        cur = conn.cursor()

        # ── summary ──
        cur.execute('SELECT COUNT(*) FROM alerts')
        total_alerts = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM alerts WHERE status IN ('NEW','REOPENED','SENT')")
        open_alerts = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM alerts WHERE severity='CRITICAL' AND status IN ('NEW','REOPENED','SENT')")
        critical_open = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM alerts WHERE status='FALSE_POSITIVE'")
        fp_count = cur.fetchone()[0]
        false_positive_rate = round((fp_count / total_alerts * 100) if total_alerts > 0 else 0)

        sources_configured = len(_get_sources_from_env())

        # Last scan info
        cur.execute("SELECT completed_at, duration_seconds FROM scan_runs WHERE status='completed' ORDER BY completed_at DESC LIMIT 1")
        last_run = cur.fetchone()
        last_scan = last_run['completed_at'] if last_run else None
        last_scan_duration = None
        if last_run and last_run['duration_seconds'] is not None:
            secs = int(last_run['duration_seconds'])
            if secs >= 60:
                last_scan_duration = f"{secs // 60}m {secs % 60}s"
            else:
                last_scan_duration = f"{secs}s"

        # Count patterns
        try:
            fp_path = os.environ.get('FINGERPRINT_PATH', '/app/config/fingerprint.yml')
            with open(fp_path) as f:
                fp_data = yaml.safe_load(f) or {}
            patterns_count = sum(len(v) if isinstance(v, list) else 0 for v in fp_data.values())
        except Exception:
            patterns_count = 0

        summary = {
            'total_alerts': total_alerts,
            'critical_alerts': critical_open,
            'needs_attention': open_alerts,
            'fp_rate': false_positive_rate,
            'sources_count': sources_configured,
            'patterns_count': patterns_count,
            'last_scan': last_scan,
            'last_scan_duration': last_scan_duration,
        }

        # ── trends (last 30 days) ──
        cur.execute("""
            SELECT date(last_seen) AS day,
                   COUNT(*) AS total,
                   SUM(CASE WHEN severity='CRITICAL' THEN 1 ELSE 0 END) AS critical,
                   SUM(CASE WHEN severity='HIGH' THEN 1 ELSE 0 END) AS high,
                   SUM(CASE WHEN severity='MEDIUM' THEN 1 ELSE 0 END) AS medium,
                   SUM(CASE WHEN severity='LOW' THEN 1 ELSE 0 END) AS low
            FROM alerts
            WHERE last_seen >= date('now', '-30 days')
            GROUP BY day
            ORDER BY day
        """)
        trends = [{'date': row['day'], 'count': row['total'], 'critical': row['critical'],
                   'high': row['high'], 'medium': row['medium'], 'low': row['low']} for row in cur.fetchall()]

        # ── top_patterns ──
        cur.execute("""
            SELECT pattern_name, COUNT(*) AS count, severity
            FROM alerts
            GROUP BY pattern_name
            ORDER BY count DESC
            LIMIT 5
        """)
        top_patterns = [{'pattern_name': row['pattern_name'], 'count': row['count'], 'severity': row['severity']} for row in cur.fetchall()]

        # ── top_sources ──
        cur.execute("""
            SELECT data_source,
                   COUNT(*) AS count,
                   MAX(severity) AS severity
            FROM alerts
            GROUP BY data_source
            ORDER BY count DESC
            LIMIT 5
        """)
        top_sources = [{'data_source': row['data_source'], 'count': row['count'], 'severity': row['severity']} for row in cur.fetchall()]

        # ── severity_distribution ──
        cur.execute("SELECT severity, COUNT(*) AS count FROM alerts GROUP BY severity")
        severity_distribution = {row['severity']: row['count'] for row in cur.fetchall()}
        # Ensure all keys present
        for sev in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW'):
            severity_distribution.setdefault(sev, 0)

        # ── recent_alerts ──
        cur.execute("""
            SELECT id, alert_hash, pattern_name, data_source, location, severity, status,
                   confidence, last_seen, count
            FROM alerts
            ORDER BY last_seen DESC
            LIMIT 5
        """)
        recent_alerts = [dict(row) for row in cur.fetchall()]

        conn.close()

        return jsonify({
            'summary': summary,
            'trends': trends,
            'top_patterns': top_patterns,
            'top_sources': top_sources,
            'severity_distribution': severity_distribution,
            'recent_alerts': recent_alerts,
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/stats', methods=['GET'])
@require_auth
def get_stats():
    """Obtiene estadísticas generales del dashboard"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # Total de alertas
        cursor.execute('SELECT COUNT(*) FROM alerts')
        total = cursor.fetchone()[0]
        
        # Por severidad
        cursor.execute('''
            SELECT severity, COUNT(*) as count 
            FROM alerts 
            WHERE status IN ('NEW', 'REOPENED', 'SENT')
            GROUP BY severity
        ''')
        by_severity = {row['severity']: row['count'] for row in cursor.fetchall()}
        
        # Por estado
        cursor.execute('''
            SELECT status, COUNT(*) as count 
            FROM alerts 
            GROUP BY status
        ''')
        by_status = {row['status']: row['count'] for row in cursor.fetchall()}
        
        # Críticas pendientes
        cursor.execute('''
            SELECT COUNT(*) FROM alerts
            WHERE severity IN ('CRITICAL', 'HIGH')
            AND status IN ('NEW', 'REOPENED', 'SENT')
            AND (thehive_status IS NULL OR thehive_status IN ('New', 'InProgress'))
        ''')
        critical_pending = cursor.fetchone()[0]
        
        # Por fuente de datos
        cursor.execute('''
            SELECT data_source, COUNT(*) as count 
            FROM alerts 
            GROUP BY data_source
        ''')
        by_source = {row['data_source']: row['count'] for row in cursor.fetchall()}

        # Configured source names per type (from env vars)
        configured_sources = _get_sources_from_env()
        source_names = {}
        for src in configured_sources:
            stype = src['type']
            if stype not in source_names:
                source_names[stype] = []
            source_names[stype].append(src['name'])

        # Re-aperturas
        cursor.execute('''
            SELECT COUNT(*), SUM(reopen_count) FROM alerts WHERE reopen_count > 0
        ''')
        reopen_data = cursor.fetchone()
        
        # Casos en TheHive
        cursor.execute('''
            SELECT thehive_status, COUNT(*) as count 
            FROM alerts 
            WHERE thehive_case_id IS NOT NULL
            GROUP BY thehive_status
        ''')
        thehive_stats = {row['thehive_status'] or 'Unknown': row['count'] for row in cursor.fetchall()}
        
        # Calcular Data Risk Score
        # Componente 1: distribución de severidad ponderada (0-80)
        #   Refleja QUÉ TAN GRAVES son las alertas, no cuántas hay.
        #   CRITICAL=50%, HIGH=30%, MEDIUM=15%, LOW=5% del peso
        if total > 0:
            weighted = (
                (by_severity.get('CRITICAL', 0) / total) * 100 * 0.50 +
                (by_severity.get('HIGH',     0) / total) * 100 * 0.30 +
                (by_severity.get('MEDIUM',   0) / total) * 100 * 0.15 +
                (by_severity.get('LOW',      0) / total) * 100 * 0.05
            )
        else:
            weighted = 0

        # Componente 2: penalización por volumen absoluto (0-20)
        #   log10 crece despacio: 10 alerts→10, 100→20, 1000→20 (capped)
        import math
        volume_penalty = min(20, math.log10(total + 1) * 10) if total > 0 else 0

        risk_score = round(min(100, weighted + volume_penalty))
        
        # Calcular Remediation Rate (cerrados / total)
        closed_count = by_status.get('CLOSED', 0)
        remediation_rate = (closed_count / total * 100) if total > 0 else 0
        
        # Calcular MTTR (tiempo promedio de resolución)
        cursor.execute('''
            SELECT AVG(
                CASE 
                    WHEN first_seen != last_seen 
                    THEN (julianday(last_seen) - julianday(first_seen)) * 24 * 60
                    ELSE NULL 
                END
            ) as avg_resolution_minutes
            FROM alerts 
            WHERE status = 'CLOSED'
        ''')
        mttr_result = cursor.fetchone()
        mttr_hours = (mttr_result[0] or 0) / 60 if mttr_result[0] else 0
        
        # Top patterns (tipos de datos sensibles) - TODOS los patrones
        cursor.execute('''
            SELECT pattern_name, COUNT(*) as count 
            FROM alerts 
            GROUP BY pattern_name 
            ORDER BY count DESC 
        ''')
        top_patterns = [{'name': row['pattern_name'], 'count': row['count']} for row in cursor.fetchall()]
        
        conn.close()
        
        return jsonify({
            'total_alerts': total,
            'by_severity': by_severity,
            'by_status': by_status,
            'by_source': by_source,
            'source_names': source_names,
            'critical_pending': critical_pending,
            'reopened_alerts': reopen_data[0] or 0,
            'total_reopens': reopen_data[1] or 0,
            'thehive_stats': thehive_stats,
            'risk_score': risk_score,
            'remediation_rate': round(remediation_rate, 1),
            'mttr_hours': round(mttr_hours, 1),
            'top_patterns': top_patterns,
            'timestamp': datetime.now().isoformat()
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/alerts', methods=['GET'])
@require_auth
def get_alerts():
    """Obtiene lista de alertas con filtros opcionales"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # Parámetros de query
        severity = request.args.get('severity')
        status = request.args.get('status')
        data_source = request.args.get('source')
        min_confidence = request.args.get('min_confidence', type=float)
        limit = request.args.get('limit', 100, type=int)
        latest = request.args.get('latest', 'false').lower() == 'true'

        # Construir query dinámicamente
        where_clauses = []
        params = []

        if severity:
            where_clauses.append('severity = ?')
            params.append(severity)
        if status:
            where_clauses.append('status = ?')
            params.append(status)
        if data_source:
            where_clauses.append('data_source = ?')
            params.append(data_source)
        if min_confidence is not None:
            where_clauses.append('COALESCE(confidence, 0.5) >= ?')
            params.append(min_confidence)
        
        query = 'SELECT * FROM alerts'
        if where_clauses:
            query += ' WHERE ' + ' AND '.join(where_clauses)
        # Si latest=true, ordenar por last_seen para ver alertas del último scan
        order_by = 'last_seen DESC' if latest else 'first_seen DESC'
        query += f' ORDER BY {order_by} LIMIT ?'
        params.append(limit)
        
        cursor.execute(query, params)
        rows = cursor.fetchall()
        
        alerts = []
        for row in rows:
            alert = {
                'id': row['id'],
                'alert_hash': row['alert_hash'],
                'pattern_name': row['pattern_name'],
                'data_source': row['data_source'],
                'location': row['location'],
                'severity': row['severity'],
                'status': row['status'],
                'first_seen': row['first_seen'],
                'last_seen': row['last_seen'],
                'count': row['count'],
                'thehive_case_id': row['thehive_case_id'],
                'thehive_status': row['thehive_status'],
                'reopen_count': row['reopen_count'],
                'confidence': row['confidence'] if 'confidence' in row.keys() else 0.5,
                'ai_review': json.loads(row['ai_review']) if 'ai_review' in row.keys() and row['ai_review'] else None,
                'notes': row['notes']
            }
            alerts.append(alert)
        
        conn.close()
        
        return jsonify({
            'alerts': alerts,
            'count': len(alerts),
            'filters': {
                'severity': severity,
                'status': status,
                'source': data_source,
                'min_confidence': min_confidence,
                'latest': latest
            }
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/alerts/<alert_hash>', methods=['GET'])
@require_auth
def get_alert_detail(alert_hash):
    """Obtiene detalle de una alerta específica"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        cursor.execute('SELECT * FROM alerts WHERE alert_hash = ?', (alert_hash,))
        row = cursor.fetchone()
        
        if not row:
            return jsonify({'error': 'Alert not found'}), 404
        
        alert = {
            'id': row['id'],
            'alert_hash': row['alert_hash'],
            'pattern_name': row['pattern_name'],
            'data_source': row['data_source'],
            'location': row['location'],
            'severity': row['severity'],
            'status': row['status'],
            'first_seen': row['first_seen'],
            'last_seen': row['last_seen'],
            'count': row['count'],
            'thehive_case_id': row['thehive_case_id'],
            'thehive_status': row['thehive_status'],
            'reopen_count': row['reopen_count'],
            'confidence': row['confidence'] if 'confidence' in row.keys() else 0.5,
            'ai_review': json.loads(row['ai_review']) if 'ai_review' in row.keys() and row['ai_review'] else None,
            'notes': row['notes']
        }

        conn.close()

        return jsonify(alert)

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/alerts/<alert_hash>/status', methods=['PATCH'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def update_alert_status(alert_hash):
    """Update alert status (Accept / False Positive / Ignore) and sync to TheHive if connected."""
    try:
        data = request.get_json() or {}
        new_status = data.get('status', '').upper()
        valid_statuses = ['ACKNOWLEDGED', 'FALSE_POSITIVE', 'CLOSED', 'NEW', 'REOPENED']
        if new_status not in valid_statuses:
            return jsonify({'error': f'Invalid status: {new_status}. Valid: {valid_statuses}'}), 400

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM alerts WHERE alert_hash = ?', (alert_hash,))
        row = cursor.fetchone()
        if not row:
            conn.close()
            return jsonify({'error': 'Alert not found'}), 404

        cursor.execute(
            'UPDATE alerts SET status = ?, last_seen = CURRENT_TIMESTAMP WHERE alert_hash = ?',
            (new_status, alert_hash)
        )
        conn.commit()

        # Sync to TheHive if case exists and integration is enabled
        thehive_updated = False
        case_id = row['thehive_case_id']
        if case_id and _is_thehive_enabled():
            # TheHive 5.x terminal statuses: FalsePositive, TruePositive, Indeterminate
            # (there is no 'Resolved' status in TheHive 5)
            th_map = {
                'ACKNOWLEDGED':   'InProgress',
                'FALSE_POSITIVE': 'FalsePositive',
                'CLOSED':         'TruePositive',
                'NEW':            'New',
                'REOPENED':       'New',
            }
            if new_status in th_map:
                th_status = th_map[new_status]
                try:
                    url, _ = _get_thehive_config()
                    payload = {'status': th_status}
                    if new_status == 'FALSE_POSITIVE':
                        payload['addTags'] = ['false_positive']
                    r = requests.patch(
                        f'{url}/api/v1/case/{case_id}',
                        headers=thehive_headers(),
                        json=payload,
                        timeout=5
                    )
                    if r.status_code in (200, 201, 204):
                        cursor.execute(
                            'UPDATE alerts SET thehive_status = ? WHERE alert_hash = ?',
                            (th_status, alert_hash)
                        )
                        conn.commit()
                        thehive_updated = True
                except Exception:
                    pass

        conn.close()
        return jsonify({'message': f'Status updated to {new_status}', 'thehive_updated': thehive_updated})

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/alerts/bulk-status', methods=['PATCH'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def bulk_update_alert_status():
    """Update status for multiple alerts at once."""
    try:
        data = request.get_json() or {}
        alert_hashes = data.get('alert_hashes', [])
        new_status = (data.get('status') or '').upper()

        # Validate
        if not isinstance(alert_hashes, list) or len(alert_hashes) == 0:
            return jsonify({'error': 'alert_hashes must be a non-empty list'}), 400
        if len(alert_hashes) > 100:
            return jsonify({'error': 'Maximum 100 alerts per batch'}), 400
        valid_statuses = ['NEW', 'ACKNOWLEDGED', 'CLOSED', 'FALSE_POSITIVE']
        if new_status not in valid_statuses:
            return jsonify({'error': f'Invalid status: {new_status}. Valid: {valid_statuses}'}), 400

        conn = get_db_connection()
        cursor = conn.cursor()

        updated = 0
        errors = []
        thehive_synced = 0

        # TheHive status mapping
        th_map = {
            'ACKNOWLEDGED':   'InProgress',
            'FALSE_POSITIVE': 'FalsePositive',
            'CLOSED':         'TruePositive',
            'NEW':            'New',
        }
        thehive_enabled = _is_thehive_enabled()

        for alert_hash in alert_hashes:
            if not isinstance(alert_hash, str) or not alert_hash.strip():
                errors.append({'hash': str(alert_hash), 'error': 'Invalid hash'})
                continue

            cursor.execute('SELECT alert_hash, thehive_case_id FROM alerts WHERE alert_hash = ?', (alert_hash,))
            row = cursor.fetchone()
            if not row:
                errors.append({'hash': alert_hash, 'error': 'Not found'})
                continue

            cursor.execute(
                'UPDATE alerts SET status = ?, last_seen = CURRENT_TIMESTAMP WHERE alert_hash = ?',
                (new_status, alert_hash)
            )
            updated += 1

            # Sync to TheHive if case exists
            case_id = row['thehive_case_id']
            if case_id and thehive_enabled and new_status in th_map:
                try:
                    url, _ = _get_thehive_config()
                    payload = {'status': th_map[new_status]}
                    if new_status == 'FALSE_POSITIVE':
                        payload['addTags'] = ['false_positive']
                    r = requests.patch(
                        f'{url}/api/v1/case/{case_id}',
                        headers=thehive_headers(),
                        json=payload,
                        timeout=5
                    )
                    if r.status_code in (200, 201, 204):
                        cursor.execute(
                            'UPDATE alerts SET thehive_status = ? WHERE alert_hash = ?',
                            (th_map[new_status], alert_hash)
                        )
                        thehive_synced += 1
                except Exception:
                    pass

        conn.commit()
        conn.close()

        return jsonify({
            'updated': updated,
            'errors': errors,
            'thehive_synced': thehive_synced,
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/thehive/cases/<case_id>/status', methods=['PATCH'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def update_thehive_case_status(case_id):
    """Update TheHive case status and sync back to local alert."""
    if not _is_thehive_enabled():
        return jsonify({'error': 'TheHive not enabled'}), 400
    try:
        data = request.get_json() or {}
        th_status = data.get('status')        # InProgress | Resolved
        resolution = data.get('resolution')   # FalsePositive | TruePositive | None

        if not th_status:
            return jsonify({'error': 'status is required'}), 400

        url, _ = _get_thehive_config()
        # TheHive 5.x: terminal statuses are FalsePositive, TruePositive, Indeterminate
        # Map frontend resolution to actual TheHive 5 status value
        th5_map = {
            'FalsePositive': 'FalsePositive',
            'TruePositive':  'TruePositive',
        }
        actual_th_status = th5_map.get(resolution, th_status)
        payload = {'status': actual_th_status}
        if actual_th_status == 'FalsePositive':
            payload['addTags'] = ['false_positive']

        r = requests.patch(
            f'{url}/api/v1/case/{case_id}',
            headers=thehive_headers(),
            json=payload,
            timeout=5
        )
        if r.status_code not in (200, 201, 204):
            return jsonify({'error': f'TheHive error {r.status_code}: {r.text}'}), r.status_code

        # Map TheHive status back to local alert status
        if actual_th_status == 'FalsePositive':
            local_status = 'FALSE_POSITIVE'
        elif actual_th_status == 'TruePositive':
            local_status = 'CLOSED'
        else:
            local_status = 'ACKNOWLEDGED'

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            'UPDATE alerts SET status = ?, thehive_status = ?, last_seen = CURRENT_TIMESTAMP WHERE thehive_case_id = ?',
            (local_status, th_status, case_id)
        )
        conn.commit()
        conn.close()

        return jsonify({'message': f'Case set to {th_status}', 'local_status': local_status})

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/patterns', methods=['GET'])
@require_auth
def get_patterns_summary():
    """Obtiene resumen de patrones detectados"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        cursor.execute('''
            SELECT 
                pattern_name,
                severity,
                COUNT(*) as count,
                SUM(CASE WHEN status = 'NEW' THEN 1 ELSE 0 END) as new_count
            FROM alerts
            GROUP BY pattern_name, severity
            ORDER BY count DESC
        ''')
        
        patterns = []
        for row in cursor.fetchall():
            patterns.append({
                'pattern_name': row['pattern_name'],
                'severity': row['severity'],
                'total_count': row['count'],
                'new_count': row['new_count']
            })
        
        conn.close()
        
        return jsonify({
            'patterns': patterns,
            'total_patterns': len(patterns)
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/patterns/generate-regex', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def generate_regex():
    """Use AI (Ollama or OpenRouter) to generate a regex pattern from a natural language description."""
    data = request.get_json()
    if not data or not data.get('description'):
        return jsonify({'error': 'description is required'}), 400

    description = data['description'][:500]

    prompt = f"""You are a regex expert for a data security scanner. Generate a regex pattern to detect the following:

"{description}"

Available post-match validators (suggest one ONLY if it directly applies):
- luhn_check: credit card checksum
- ssn_range_check: US SSN area/group/serial validation
- aws_secret_key_entropy: Shannon entropy > 4.5
- iban_check: ISO 7064 Mod 97-10
- bitcoin_base58check: Bitcoin address checksum
- has_password_in_url: password present in connection string

Respond in EXACTLY this JSON format (no markdown, no extra text):
{{"regex": "the regex pattern", "explanation": "what it detects", "examples": ["example1", "example2"], "severity_suggestion": "CRITICAL or HIGH or MEDIUM or LOW", "validator_suggestion": "validator_name or null"}}

Rules:
- Use \\b word boundaries where appropriate
- Use non-capturing groups (?:...) not capturing groups (...)
- Escape backslashes for JSON (use \\\\b not \\b)
- The regex must be valid Python re syntax
- severity_suggestion: CRITICAL for financial/PCI, HIGH for PII/credentials, MEDIUM for contact info, LOW for general"""

    def _parse_ai_json(text):
        """Try multiple strategies to extract JSON from AI response."""
        if not text or not text.strip():
            return None
        # 1. Direct JSON parse
        try:
            return json.loads(text)
        except (json.JSONDecodeError, ValueError):
            pass
        # 2. Strip markdown code blocks (```json\n{...}\n``` or ```{...}```)
        import re as _re
        stripped = _re.sub(r'^```(?:json)?\s*\n?', '', text.strip(), count=1)
        stripped = _re.sub(r'\n?```\s*$', '', stripped, count=1)
        if stripped != text.strip():
            try:
                return json.loads(stripped)
            except (json.JSONDecodeError, ValueError):
                pass
        # 3. Find first { to last }
        start = text.find('{')
        end = text.rfind('}')
        if start != -1 and end > start:
            try:
                return json.loads(text[start:end + 1])
            except (json.JSONDecodeError, ValueError):
                pass
        # 4. Regex extract JSON object pattern (limit input to 5KB to avoid slow parsing)
        search_text = text[:5000] if len(text) > 5000 else text
        m = _re.search(r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', search_text)
        if m:
            try:
                return json.loads(m.group())
            except (json.JSONDecodeError, ValueError):
                pass
        return None

    try:
        ai_result = _call_ai(prompt, temperature=0.1, max_tokens=500, timeout=30)
        response_text = ai_result['text']

        if not response_text or not response_text.strip():
            return jsonify({'error': 'AI returned empty response, try again'}), 502

        parsed = _parse_ai_json(response_text)

        # Retry once with stricter prompt if parse failed
        if not parsed or 'regex' not in parsed:
            app.logger.warning(f'[generate-regex] First attempt parse failed, raw: {response_text[:300]}')
            retry_prompt = prompt + '\n\nIMPORTANT: You MUST respond with ONLY a JSON object. No markdown, no explanation, no code blocks. Just the raw JSON.'
            try:
                retry_result = _call_ai(retry_prompt, temperature=0.0, max_tokens=500, timeout=30)
                retry_text = retry_result['text']
                if retry_text and retry_text.strip():
                    parsed = _parse_ai_json(retry_text)
                    if parsed and 'regex' in parsed:
                        response_text = retry_text
                    else:
                        app.logger.warning(f'[generate-regex] Retry parse also failed, raw: {retry_text[:300]}')
            except Exception as retry_err:
                app.logger.warning(f'[generate-regex] Retry call failed: {retry_err}')

        if not parsed or 'regex' not in parsed:
            return jsonify({'error': 'Could not parse AI response. Try rephrasing your description.', 'raw': response_text[:500]}), 502

        # Validate the regex
        regex_str = parsed['regex']
        try:
            re.compile(regex_str)
        except re.error as e:
            return jsonify({'error': f'Generated regex is invalid: {e}', 'regex': regex_str}), 422

        # Validate severity
        sev = parsed.get('severity_suggestion', 'MEDIUM').upper()
        if sev not in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW'):
            sev = 'MEDIUM'

        # Validate validator
        valid_validators = {'luhn_check', 'ssn_range_check', 'aws_secret_key_entropy',
                           'iban_check', 'bitcoin_base58check', 'has_password_in_url'}
        validator = parsed.get('validator_suggestion')
        if validator and validator not in valid_validators:
            validator = None

        return jsonify({
            'regex': regex_str,
            'explanation': str(parsed.get('explanation', ''))[:500],
            'examples': parsed.get('examples', [])[:5],
            'severity_suggestion': sev,
            'validator_suggestion': validator,
            'model': ai_result['model'],
            'provider': _get_ai_provider(),
        })

    except requests.exceptions.ConnectionError:
        provider = _get_ai_provider()
        return jsonify({'error': f'Cannot connect to {provider}'}), 502
    except requests.exceptions.Timeout:
        return jsonify({'error': f'{_get_ai_provider()} request timed out (30s)'}), 504
    except RuntimeError as e:
        return jsonify({'error': str(e)}), 400
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/patterns/test-regex', methods=['POST'])
@limiter.limit("30 per minute")
@require_auth
def test_regex():
    """Test a regex pattern against sample text."""
    data = request.get_json()
    if not data or not data.get('regex'):
        return jsonify({'error': 'regex is required'}), 400

    regex_str = data['regex']
    test_text = data.get('test_text', '')[:10000]

    is_safe, error_msg = validate_regex(regex_str)
    if not is_safe:
        return jsonify({'valid': False, 'error': f'Unsafe regex: {error_msg}', 'matches': [], 'match_count': 0}), 400

    # Runs in a killable subprocess: a runaway pattern can't freeze the API
    try:
        matches, total = sandboxed_finditer(regex_str, test_text, timeout=3, max_matches=50)
    except TimeoutError as e:
        return jsonify({'valid': False, 'error': f'Regex timed out — possible ReDoS pattern ({e})', 'matches': [], 'match_count': 0}), 400
    except re.error as e:
        return jsonify({'valid': False, 'error': f'Invalid regex: {e}', 'matches': [], 'match_count': 0}), 400

    return jsonify({
        'valid': True,
        'matches': [m.group(0) for m in matches],
        'match_count': total,
    })


@app.route('/api/timeline', methods=['GET'])
@require_auth
def get_timeline():
    """Obtiene timeline de detecciones por día"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        days = request.args.get('days', 30, type=int)
        
        cursor.execute('''
            SELECT 
                date(first_seen) as date,
                severity,
                COUNT(*) as count
            FROM alerts
            WHERE first_seen >= date('now', ?)
            GROUP BY date(first_seen), severity
            ORDER BY date
        ''', (f'-{days} days',))
        
        timeline = {}
        for row in cursor.fetchall():
            date = row['date']
            if date not in timeline:
                timeline[date] = {}
            timeline[date][row['severity']] = row['count']
        
        conn.close()
        
        return jsonify({
            'timeline': timeline,
            'days': days
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# CONFIG ENDPOINTS (patterns & sources)
# ==========================================

def read_yaml(path):
    """Lee un archivo YAML y retorna su contenido"""
    with open(path, 'r') as f:
        return yaml.safe_load(f) or {}


def write_yaml(path, data):
    """Escribe datos a un archivo YAML, preservando el inode (r+ + truncate)."""
    content = yaml.dump(data, default_flow_style=False, allow_unicode=True, sort_keys=False)
    try:
        with open(path, 'r+') as f:
            f.seek(0)
            f.write(content)
            f.truncate()
    except FileNotFoundError:
        with open(path, 'w') as f:
            f.write(content)


@app.route('/api/config/patterns', methods=['GET'])
@require_auth
def get_config_patterns():
    """Lista patrones configurados en fingerprint.yml"""
    try:
        patterns = read_yaml(FINGERPRINT_PATH)
        result = []
        for name, config in patterns.items():
            # Soportar formato nuevo (dict) y viejo (string)
            if isinstance(config, dict):
                result.append({
                    'name': name,
                    'regex': config.get('regex', ''),
                    'category': config.get('category', 'OTHER'),
                    'severity': config.get('severity', 'MEDIUM')
                })
            else:
                # Formato viejo (solo regex como string)
                result.append({
                    'name': name,
                    'regex': config,
                    'category': 'OTHER',
                    'severity': SEVERITY_MAP.get(name, 'MEDIUM')
                })
        return jsonify({'patterns': result, 'total': len(result)})
    except FileNotFoundError:
        return jsonify({'patterns': [], 'total': 0})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# Categorías válidas
VALID_CATEGORIES = ['PCI', 'CREDENTIALS', 'PII', 'INFRA', 'CRYPTO', 'OTHER']

@app.route('/api/config/patterns', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def add_config_pattern():
    """Agrega un patrón a fingerprint.yml"""
    try:
        data = request.get_json()
        name = (data.get('name') or '').strip()
        regex = (data.get('regex') or '').strip()
        severity = (data.get('severity') or 'MEDIUM').strip()
        category = (data.get('category') or 'OTHER').strip()

        if not name or not regex:
            return jsonify({'error': 'name y regex son requeridos'}), 400

        # Validate regex syntax + ReDoS safety
        from safe_regex import validate_regex
        is_safe, error_msg = validate_regex(regex)
        if not is_safe:
            return jsonify({'error': f'Regex inválida: {error_msg}'}), 400

        # Validar severidad
        if severity not in ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']:
            severity = 'MEDIUM'

        # Validar categoría
        if category not in VALID_CATEGORIES:
            category = 'OTHER'

        patterns = read_yaml(FINGERPRINT_PATH)
        if name in patterns:
            return jsonify({'error': f'El patrón "{name}" ya existe'}), 409

        # Guardar en formato nuevo (dict con regex, category, severity)
        patterns[name] = {
            'regex': regex,
            'category': category,
            'severity': severity
        }
        write_yaml(FINGERPRINT_PATH, patterns)

        return jsonify({
            'message': f'Patrón "{name}" agregado',
            'severity': severity,
            'category': category
        }), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/patterns/<name>', methods=['PUT'])
@limiter.limit("10 per minute")
@require_role('admin')
def edit_config_pattern(name):
    """Edita la regex, categoría y severidad de un patrón en fingerprint.yml"""
    try:
        data = request.get_json()
        regex = (data.get('regex') or '').strip()
        severity = (data.get('severity') or '').strip()
        category = (data.get('category') or '').strip()
        
        if not regex:
            return jsonify({'error': 'regex es requerido'}), 400

        # Validate regex syntax + ReDoS safety
        from safe_regex import validate_regex
        is_safe, error_msg = validate_regex(regex)
        if not is_safe:
            return jsonify({'error': f'Regex inválida: {error_msg}'}), 400

        patterns = read_yaml(FINGERPRINT_PATH)
        if name not in patterns:
            return jsonify({'error': f'Patrón "{name}" no encontrado'}), 404

        # Obtener configuración actual
        current = patterns[name]
        if isinstance(current, dict):
            current_severity = current.get('severity', 'MEDIUM')
            current_category = current.get('category', 'OTHER')
        else:
            current_severity = SEVERITY_MAP.get(name, 'MEDIUM')
            current_category = 'OTHER'

        # Validar y actualizar
        final_severity = severity if severity in ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] else current_severity
        final_category = category if category in VALID_CATEGORIES else current_category

        # Guardar en formato nuevo
        patterns[name] = {
            'regex': regex,
            'category': final_category,
            'severity': final_severity
        }
        write_yaml(FINGERPRINT_PATH, patterns)
        
        return jsonify({
            'message': f'Patrón "{name}" actualizado',
            'severity': final_severity,
            'category': final_category
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/patterns/<name>', methods=['DELETE'])
@limiter.limit("10 per minute")
@require_role('admin')
def delete_config_pattern(name):
    """Elimina un patrón de fingerprint.yml"""
    try:
        patterns = read_yaml(FINGERPRINT_PATH)
        if name not in patterns:
            return jsonify({'error': f'Patrón "{name}" no encontrado'}), 404

        del patterns[name]
        write_yaml(FINGERPRINT_PATH, patterns)
        return jsonify({'message': f'Patrón "{name}" eliminado'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/sources', methods=['GET'])
@require_auth
def get_config_sources():
    """List configured sources from SOURCE_* env vars (.env is the single source of truth)"""
    try:
        result = mask_secrets(_get_sources_from_env())
        return jsonify({'sources': result, 'total': len(result)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/sources', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def add_config_source():
    """Add a source — stores as SOURCE_{TYPE}_{NAME}=JSON in .env"""
    try:
        data = request.get_json()
        source_type = (data.get('type') or '').strip().lower()
        name = (data.get('name') or '').strip()
        source_config = data.get('config', {})

        if not source_type or not name:
            return jsonify({'error': 'type and name are required'}), 400

        # Validate required fields per type
        required = {
            'mysql': ['host', 'port', 'user', 'password', 'database'],
            's3': ['access_key', 'secret_key', 'bucket_name', 'endpoint_url'],
            'gdrive': ['credentials_file'],
            'onedrive': ['client_id', 'client_secret', 'tenant_id', 'refresh_token'],
            'kafka': ['bootstrap_servers', 'topics'],
            'oracle': ['host', 'user', 'password'],
            'mssql': ['host', 'user', 'password', 'database'],
        }
        if source_type in required:
            missing = [f for f in required[source_type] if not source_config.get(f)]
            if missing:
                return jsonify({'error': f'Missing required fields: {", ".join(missing)}'}), 400

        env_key = _source_env_key(source_type, name)

        # Check for duplicate
        if _env_get(env_key):
            return jsonify({'error': f'Source "{source_type}/{name}" already exists'}), 409

        if contains_mask(source_config):
            return jsonify({'error': 'Secret fields must contain the real value, not the masked placeholder'}), 400

        # Coerce numeric fields to proper types before storing
        for field in ('port',):
            if field in source_config:
                try:
                    source_config[field] = int(source_config[field])
                except (ValueError, TypeError):
                    pass

        # Write to .env
        if not _env_set(env_key, json.dumps(source_config)):
            return jsonify({'error': 'Could not save the source to .env'}), 500

        # Rebuild connection.yml sources section
        _build_connection_yml()

        return jsonify({'message': f'Source "{source_type}/{name}" added'}), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/sources/<source_type>/<name>', methods=['PUT'])
@limiter.limit("10 per minute")
@require_role('admin')
def update_config_source(source_type, name):
    """Update an existing source configuration (replaces the JSON value in .env)"""
    try:
        data = request.json or {}
        config = data.get('config')
        if not config:
            return jsonify({'error': 'config is required'}), 400

        env_key = _source_env_key(source_type, name)
        if not _env_get(env_key):
            return jsonify({'error': f'Source "{source_type}/{name}" not found'}), 404

        # Masked secrets coming back from the UI mean "keep the stored value"
        try:
            stored = json.loads(_env_get(env_key))
        except (json.JSONDecodeError, TypeError):
            stored = {}
        config = merge_secrets(config, stored)

        if not _env_set(env_key, json.dumps(config)):
            return jsonify({'error': 'Could not save the source to .env'}), 500
        _build_connection_yml()

        return jsonify({'message': f'Source "{name}" updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/sources/<source_type>/<name>', methods=['DELETE'])
@limiter.limit("10 per minute")
@require_role('admin')
def delete_config_source(source_type, name):
    """Delete a source from .env"""
    try:
        env_key = _source_env_key(source_type, name)
        if not _env_get(env_key):
            return jsonify({'error': f'Source "{source_type}/{name}" not found'}), 404

        if not _env_delete(env_key):
            return jsonify({'error': 'Could not remove the source from .env'}), 500

        # Rebuild connection.yml sources section
        _build_connection_yml()

        return jsonify({'message': f'Source "{source_type}/{name}" deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# FEATURE FLAGS
# ==========================================

@app.route('/api/config/features', methods=['GET'])
@require_auth
def get_features():
    """Retorna feature flags para el frontend"""
    return jsonify({'thehive_enabled': _is_thehive_enabled()})


# ==========================================
# NOTIFICATIONS STATUS ENDPOINT
# ==========================================

@app.route('/api/notifications/status', methods=['GET'])
@require_auth
def get_notifications_status():
    """Retorna el estado real de conectividad de cada canal de notificacion.
    Reads directly from env vars (.env is the single source of truth).
    connection.yml is a template with unexpanded ${VAR} placeholders — never used here."""
    try:
        def _is_true(val):
            return str(val).lower() in ('true', '1', 'yes')

        results = {}

        # Placeholder values that indicate the user hasn't configured yet
        _placeholders = {'YOUR', 'your', 'example.com', 'yourcompany.com',
                         'your-api-key-here', 'your-password', 'your-app-password',
                         'your-email@gmail.com'}

        def _is_placeholder(val):
            """Return True if the value looks like a placeholder from .env.example."""
            v = val.strip()
            return any(p in v for p in _placeholders)

        # Slack
        if _is_true(os.environ.get('SLACK_ENABLED', 'false')):
            webhook_url = os.environ.get('SLACK_WEBHOOK_URL', '').strip()
            if not webhook_url:
                results['slack'] = {'status': 'not_configured', 'message': 'Webhook URL not configured', 'enabled': True}
            elif _is_placeholder(webhook_url):
                results['slack'] = {'status': 'not_configured', 'message': 'Webhook URL has placeholder value', 'enabled': True}
            elif webhook_url.startswith('https://hooks.slack.com/'):
                results['slack'] = {'status': 'connected', 'enabled': True}
            else:
                results['slack'] = {'status': 'error', 'message': 'Invalid webhook URL format', 'enabled': True}
        else:
            results['slack'] = {'status': 'disabled', 'enabled': False}

        # Email/SMTP
        if _is_true(os.environ.get('SMTP_ENABLED', 'false')):
            host = os.environ.get('SMTP_HOST', '').strip()
            username = os.environ.get('SMTP_USERNAME', '').strip()
            password = os.environ.get('SMTP_PASSWORD', '').strip()
            to_addresses = os.environ.get('SMTP_TO_ADDRESSES', '').strip()
            if not host:
                results['email'] = {'status': 'not_configured', 'message': 'SMTP host not configured', 'enabled': True}
            elif not username or _is_placeholder(username):
                results['email'] = {'status': 'not_configured', 'message': 'SMTP username not configured', 'enabled': True}
            elif not password or _is_placeholder(password):
                results['email'] = {'status': 'not_configured', 'message': 'SMTP password not configured', 'enabled': True}
            elif not to_addresses or _is_placeholder(to_addresses):
                results['email'] = {'status': 'not_configured', 'message': 'Recipient addresses not configured', 'enabled': True}
            else:
                results['email'] = {'status': 'connected', 'enabled': True}
        else:
            results['email'] = {'status': 'disabled', 'enabled': False}

        # Teams
        if _is_true(os.environ.get('TEAMS_ENABLED', 'false')):
            webhook_url = os.environ.get('TEAMS_WEBHOOK_URL', '').strip()
            if not webhook_url:
                results['teams'] = {'status': 'not_configured', 'message': 'Webhook URL not configured', 'enabled': True}
            elif _is_placeholder(webhook_url):
                results['teams'] = {'status': 'not_configured', 'message': 'Webhook URL has placeholder value', 'enabled': True}
            elif 'webhook.office.com' in webhook_url or 'outlook.office.com' in webhook_url:
                results['teams'] = {'status': 'connected', 'enabled': True}
            else:
                results['teams'] = {'status': 'error', 'message': 'Invalid Teams webhook URL', 'enabled': True}
        else:
            results['teams'] = {'status': 'disabled', 'enabled': False}

        # Webhook
        if _is_true(os.environ.get('WEBHOOK_ENABLED', 'false')):
            url = os.environ.get('WEBHOOK_URL', '').strip()
            if not url:
                results['webhook'] = {'status': 'not_configured', 'message': 'URL not configured', 'enabled': True}
            elif _is_placeholder(url):
                results['webhook'] = {'status': 'not_configured', 'message': 'URL has placeholder value', 'enabled': True}
            elif url.startswith('http://') or url.startswith('https://'):
                results['webhook'] = {'status': 'connected', 'enabled': True}
            else:
                results['webhook'] = {'status': 'error', 'message': 'Invalid URL format', 'enabled': True}
        else:
            results['webhook'] = {'status': 'disabled', 'enabled': False}

        # TheHive
        if _is_thehive_enabled():
            url, api_key = _get_thehive_config()
            if not api_key or api_key.strip() == '' or api_key == 'YOUR_THEHIVE_API_KEY':
                results['thehive'] = {'status': 'not_configured', 'message': 'API key not configured', 'enabled': True}
            else:
                try:
                    r = requests.get(f'{url}/api/v1/status', headers=thehive_headers(), timeout=5)
                    if r.status_code == 200:
                        results['thehive'] = {'status': 'connected', 'enabled': True}
                    elif r.status_code == 401:
                        results['thehive'] = {'status': 'error', 'message': 'Invalid API key', 'enabled': True}
                    else:
                        results['thehive'] = {'status': 'error', 'message': f'HTTP {r.status_code}', 'enabled': True}
                except requests.exceptions.ConnectionError:
                    results['thehive'] = {'status': 'unreachable', 'message': 'Cannot connect to TheHive', 'enabled': True}
                except Exception as e:
                    results['thehive'] = {'status': 'error', 'message': str(e), 'enabled': True}
        else:
            results['thehive'] = {'status': 'disabled', 'enabled': False}

        return jsonify({'channels': results})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# THEHIVE PROXY ENDPOINTS
# ==========================================

def thehive_headers():
    _, api_key = _get_thehive_config()
    return {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}


@app.route('/api/thehive/status', methods=['GET'])
@require_auth
def thehive_status():
    """Verifica conectividad con TheHive"""
    if not _is_thehive_enabled():
        return jsonify({'status': 'disabled'})
    
    url, api_key = _get_thehive_config()
    
    # Validar que la API key esté configurada
    if not api_key or api_key.strip() == '' or api_key == 'YOUR_THEHIVE_API_KEY':
        return jsonify({'status': 'missing_credentials', 'message': 'API key no configurada'})
    
    try:
        r = requests.get(f'{url}/api/v1/status', headers=thehive_headers(), timeout=5)
        if r.status_code == 200:
            return jsonify({'status': 'connected', 'code': r.status_code})
        elif r.status_code == 401:
            return jsonify({'status': 'unauthorized', 'message': 'API key invalida'})
        else:
            return jsonify({'status': 'error', 'code': r.status_code, 'message': 'Error de conexion'})
    except requests.exceptions.ConnectionError:
        return jsonify({'status': 'unreachable', 'message': 'No se puede conectar a TheHive'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)})


@app.route('/api/thehive/cases', methods=['GET'])
@require_auth
def thehive_cases():
    """Lista casos de TheHive"""
    if not _is_thehive_enabled():
        return jsonify({'cases': []})
    try:
        url, _ = _get_thehive_config()
        payload = {"query": [{"_name": "listCase"}]}
        r = requests.post(f'{url}/api/v1/query', headers=thehive_headers(), json=payload, timeout=10)
        if r.status_code != 200:
            return jsonify({'error': f'TheHive responded {r.status_code}', 'detail': r.text}), 502
        return jsonify({'cases': r.json()})
    except Exception as e:
        return jsonify({'error': str(e)}), 502


@app.route('/api/thehive/cases/<case_id>', methods=['GET'])
@require_auth
def thehive_case_detail(case_id):
    """Detalle de un caso de TheHive"""
    if not _is_thehive_enabled():
        return jsonify({'error': 'TheHive is disabled'}), 404
    try:
        url, _ = _get_thehive_config()
        r = requests.get(f'{url}/api/v1/case/{case_id}', headers=thehive_headers(), timeout=10)
        if r.status_code != 200:
            return jsonify({'error': f'TheHive responded {r.status_code}'}), 502
        return jsonify(r.json())
    except Exception as e:
        return jsonify({'error': str(e)}), 502


@app.route('/api/thehive/sync', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def thehive_sync():
    """Envia todas las alertas sin caso a TheHive y actualiza la DB"""
    if not _is_thehive_enabled():
        return jsonify({'created': 0, 'message': 'TheHive disabled'})
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('''
            SELECT alert_hash, pattern_name, data_source, location, severity
            FROM alerts
            WHERE (thehive_case_id IS NULL OR thehive_case_id = '')
        ''')
        pending = cursor.fetchall()

        if not pending:
            conn.close()
            return jsonify({'message': 'No hay alertas pendientes de enviar', 'created': 0})

        url, _ = _get_thehive_config()
        headers = thehive_headers()
        created = 0
        errors = 0

        for row in pending:
            alert_hash = row['alert_hash']
            title = f"[{row['data_source'].upper()}] {row['pattern_name']}"
            description = (
                f"# Hallazgo de Datos Sensibles\n\n"
                f"**Detectado por:** Hawk-Eye Scanner\n"
                f"**Hash:** `{alert_hash}`\n\n"
                f"## Detalles\n\n"
                f"- **Patron:** {row['pattern_name']}\n"
                f"- **Severidad:** {row['severity']}\n"
                f"- **Fuente:** {row['data_source']}\n"
                f"- **Ubicacion:** {row['location']}\n"
            )

            severity_val = 3 if row['severity'] == 'CRITICAL' else 2
            case_data = {
                'title': title,
                'description': description,
                'severity': severity_val,
                'tlp': 2,
                'pap': 2,
                'tags': [row['data_source'], row['severity'].lower(), 'hawk-scanner', 'poirot-sync'],
                'flag': row['severity'] == 'CRITICAL'
            }

            try:
                r = requests.post(
                    f'{url}/api/v1/case',
                    headers=headers, json=case_data, timeout=10
                )
                if r.status_code in [200, 201]:
                    case_id = r.json().get('_id', '')
                    cursor.execute(
                        'UPDATE alerts SET thehive_case_id = ?, thehive_status = ? WHERE alert_hash = ?',
                        (case_id, 'New', alert_hash)
                    )
                    created += 1
                else:
                    errors += 1
            except Exception:
                errors += 1

        conn.commit()
        conn.close()

        return jsonify({
            'message': f'{created} casos creados en TheHive',
            'created': created,
            'errors': errors
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# SCANNER TRIGGER ENDPOINTS
# ==========================================

# Estado global del scan (en memoria, un solo scan a la vez).
# The scanner runs in another process, so its in-memory scanner_state
# singleton can't be shared with the API; stop/progress use _scan_state.

_scan_state = {
    'running': False,
    'started_at': None,
    'result': None,   # {status, returncode, message}
    'logs': [],        # log lines in real time
    'current_scan_id': None,
    'stop_requested': False,
    'process': None,   # _LocalScan / _ServiceScan while a scan runs (internal)
}
_scan_lock = threading.Lock()

# Per-scan events: {scan_id: [event_dict, ...]}
_scan_events = {}


def _save_scan_snapshot(scan_id):
    """Save a snapshot of current alerts state after a scan completes."""
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA journal_mode=WAL')
    cur = conn.cursor()

    cur.execute('SELECT COUNT(*) FROM alerts')
    total = cur.fetchone()[0]

    cur.execute('SELECT severity, COUNT(*) as c FROM alerts GROUP BY severity')
    by_severity = {r['severity']: r['c'] for r in cur.fetchall()}

    cur.execute('SELECT status, COUNT(*) as c FROM alerts GROUP BY status')
    by_status = {r['status']: r['c'] for r in cur.fetchall()}

    cur.execute('SELECT data_source, COUNT(*) as c FROM alerts GROUP BY data_source')
    by_source = {r['data_source']: r['c'] for r in cur.fetchall()}

    cur.execute(
        'SELECT alert_hash, pattern_name, data_source, location, severity, status, count '
        'FROM alerts ORDER BY severity, data_source'
    )
    alerts_detail = [dict(r) for r in cur.fetchall()]

    # Look up which sources were scanned from scan_runs
    sources_scanned = ''
    try:
        cur.execute('SELECT sources FROM scan_runs WHERE scan_id = ?', (scan_id,))
        run_row = cur.fetchone()
        if run_row and run_row['sources']:
            raw = json.loads(run_row['sources'])
            if isinstance(raw, dict):
                selected = raw.get('selected') or {}
                types = raw.get('types') or []
                if selected:
                    labels = []
                    for stype, names in selected.items():
                        if isinstance(names, list):
                            for n in names:
                                labels.append(f"{stype}:{n}")
                    sources_scanned = ', '.join(labels) if labels else ', '.join(types)
                else:
                    sources_scanned = ', '.join(types) if types else 'all sources'
            elif isinstance(raw, list):
                sources_scanned = ', '.join(raw) if raw else 'all sources'
            else:
                sources_scanned = 'all sources'
    except Exception:
        sources_scanned = 'all sources'

    conn.execute(
        '''INSERT INTO scan_snapshots (scan_id, total_alerts, by_severity, by_status, by_source, alerts_detail, sources_scanned)
           VALUES (?, ?, ?, ?, ?, ?, ?)''',
        (scan_id, total, json.dumps(by_severity), json.dumps(by_status),
         json.dumps(by_source), json.dumps(alerts_detail), sources_scanned)
    )
    conn.commit()
    conn.close()
    print(f"[scan] Snapshot saved for {scan_id}: {total} alerts ({sources_scanned})")


class _LocalScan:
    """Scanner as a subprocess of the API (SCANNER_MODE=local)."""

    def __init__(self, scan_args, env_vars):
        self._proc = subprocess.Popen(
            [sys.executable, '-u', os.path.join(_SCANNER_LOCAL_DIR, 'run_hawk_scanner.py'), *scan_args],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            env={**os.environ, **env_vars}, cwd=_SCANNER_LOCAL_DIR,
        )
        self.stdout = self._proc.stdout

    @property
    def returncode(self):
        return self._proc.returncode

    def wait(self, timeout=None):
        return self._proc.wait(timeout=timeout)

    def stop(self):
        if self._proc.poll() is None:
            self._proc.send_signal(signal.SIGTERM)  # graceful: scanner reports "stopped"

    def kill(self):
        self._proc.kill()


class _ServiceScan:
    """Scanner in the scanner container, via its internal service
    (scanner_service.py). Replaces `docker exec`, so the dashboard needs no
    Docker socket. Same interface as _LocalScan."""

    def __init__(self, scan_args, env_vars):
        import scanner_link
        self._link = scanner_link
        self._headers = {'Authorization': f'Bearer {scanner_link.load_token() or ""}'}
        self.returncode = None
        self._resp = requests.post(
            f'{_SCANNER_SERVICE_URL}/scan', json={'args': scan_args, 'env': env_vars},
            headers=self._headers, stream=True, timeout=(10, 900),
        )
        if self._resp.status_code != 200:
            detail = self._resp.text[:200]
            self._resp.close()
            raise RuntimeError(f'scanner service returned {self._resp.status_code}: {detail}')
        self.stdout = self._lines()

    def _lines(self):
        try:
            for line in self._resp.iter_lines(decode_unicode=True):
                if line is None:
                    continue
                if line.startswith(self._link.EXIT_MARKER):
                    try:
                        self.returncode = int(line.split()[-1])
                    except ValueError:
                        self.returncode = 1
                    continue
                yield line + '\n'
        finally:
            self._resp.close()
            if self.returncode is None:  # stream cut before the scanner finished
                self.returncode = 1

    def wait(self, timeout=None):
        return self.returncode

    def stop(self):
        requests.post(f'{_SCANNER_SERVICE_URL}/stop', headers=self._headers, timeout=10)

    def kill(self):
        self.stop()


def _run_scan_background(sources=None, scan_id=None, selected_sources=None):
    """Run the scanner in a background thread, update _scan_state and DB."""
    global _scan_state, _last_scan_finished_at
    start_time = datetime.now()

    try:
        # Load .env vars for the scanner
        scanner_env_vars = {}
        try:
            with open(ENV_PATH) as _ef:
                for _line in _ef:
                    _line = _line.strip()
                    if not _line or _line.startswith('#') or '=' not in _line:
                        continue
                    _k, _, _v = _line.partition('=')
                    _k = _k.strip()
                    _v = _v.strip().strip("'").strip('"')
                    if _k:
                        scanner_env_vars[_k] = _v
        except Exception:
            pass

        scan_args = ['--events']
        if sources:
            scan_args.extend(['--sources', ','.join(sources)])
        if selected_sources:
            scan_args.extend(['--selected-sources', json.dumps(selected_sources)])
        if scan_id:
            scan_args.extend(['--scan-id', scan_id])

        # Never log scanner_env_vars: it carries every secret from .env.
        mode_label = "local" if _USE_LOCAL_SCANNER else "service"
        print(f"[scan:{mode_label}] Starting scan {scan_id} args={scan_args}")

        if _USE_LOCAL_SCANNER:
            process = _LocalScan(scan_args, scanner_env_vars)
        else:
            process = _ServiceScan(scan_args, scanner_env_vars)
        with _scan_lock:
            _scan_state['process'] = process
        # Read line by line for real-time logs
        for line in process.stdout:
            stripped = line.rstrip('\n')
            if not stripped:
                continue
            # Detect structured events (prefixed with EVENT:)
            if stripped.startswith('EVENT:'):
                try:
                    event = json.loads(stripped[6:])
                    # Inject timestamp into every event for performance diagnostics
                    if 'timestamp' not in event:
                        event['timestamp'] = datetime.utcnow().isoformat() + 'Z'
                    if scan_id:
                        with _scan_lock:
                            if scan_id not in _scan_events:
                                _scan_events[scan_id] = []
                            _scan_events[scan_id].append(event)
                        # Update DB findings + duration on summary event
                        if event.get('type') == 'summary':
                            try:
                                conn = sqlite3.connect(DB_PATH, timeout=30)
                                conn.execute('PRAGMA journal_mode=WAL')
                                # Use scanner's own duration (includes AI classification)
                                scanner_duration = event.get('duration')
                                if scanner_duration is not None:
                                    conn.execute(
                                        'UPDATE scan_runs SET duration_seconds=? WHERE scan_id=?',
                                        (round(float(scanner_duration), 2), scan_id)
                                    )
                                conn.execute(
                                    'UPDATE scan_runs SET total_findings=?, new_findings=? WHERE scan_id=?',
                                    (event.get('total', 0), event.get('new', 0), scan_id)
                                )
                                conn.commit()
                                conn.close()
                            except Exception:
                                pass
                except (json.JSONDecodeError, ValueError):
                    with _scan_lock:
                        _scan_state['logs'].append(stripped)
            else:
                with _scan_lock:
                    _scan_state['logs'].append(stripped)

        process.wait(timeout=300)
        duration = (datetime.now() - start_time).total_seconds()

        # Determine status: prefer the scanner's own "done" event over exit code,
        # because docker exec on macOS can return spurious non-zero codes (e.g. 135/SIGBUS).
        done_status = None
        if scan_id and scan_id in _scan_events:
            for ev in reversed(_scan_events[scan_id]):
                if ev.get('type') == 'done':
                    done_status = ev.get('status')
                    break
        if done_status in ('completed', 'stopped'):
            final_status = done_status
        else:
            final_status = 'completed' if process.returncode == 0 else 'failed'

        # Update DB BEFORE setting _scan_state['running'] = False
        # so that when the frontend polls /status and sees running=false,
        # the history endpoint already returns the final status.
        if scan_id:
            try:
                events_json = json.dumps(_scan_events.get(scan_id, []))
                conn = sqlite3.connect(DB_PATH, timeout=30)
                conn.execute('PRAGMA journal_mode=WAL')
                conn.execute(
                    '''UPDATE scan_runs
                       SET status=?, completed_at=CURRENT_TIMESTAMP,
                           duration_seconds=COALESCE(duration_seconds, ?), events=?
                       WHERE scan_id=?''',
                    (final_status, round(duration, 2), events_json, scan_id)
                )
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"[scan] DB update error: {e}")

            # Save scan snapshot for before/after comparison
            if final_status == 'completed':
                try:
                    _save_scan_snapshot(scan_id)
                except Exception as e:
                    print(f"[scan] Snapshot save error: {e}")

        with _scan_lock:
            _scan_state['running'] = False
            _scan_state['process'] = None
            _scan_state['result'] = {
                'status': final_status,
                'returncode': process.returncode,
            }
            _last_scan_finished_at = time.time()

    except subprocess.TimeoutExpired:
        try:
            process.kill()
        except Exception:
            pass
        if scan_id:
            try:
                conn = sqlite3.connect(DB_PATH, timeout=30)
                conn.execute('PRAGMA journal_mode=WAL')
                conn.execute(
                    "UPDATE scan_runs SET status='timeout', completed_at=CURRENT_TIMESTAMP WHERE scan_id=?",
                    (scan_id,)
                )
                conn.commit()
                conn.close()
            except Exception:
                pass
        with _scan_lock:
            _scan_state['running'] = False
            _scan_state['process'] = None
            _scan_state['result'] = {'status': 'timeout', 'message': 'Exceeded time limit (5min)'}
            _last_scan_finished_at = time.time()
    except Exception as e:
        if scan_id:
            try:
                conn = sqlite3.connect(DB_PATH, timeout=30)
                conn.execute('PRAGMA journal_mode=WAL')
                conn.execute(
                    "UPDATE scan_runs SET status='error', completed_at=CURRENT_TIMESTAMP WHERE scan_id=?",
                    (scan_id,)
                )
                conn.commit()
                conn.close()
            except Exception:
                pass
        with _scan_lock:
            _scan_state['running'] = False
            _scan_state['process'] = None
            _scan_state['result'] = {'status': 'error', 'message': str(e)}
            _last_scan_finished_at = time.time()


def _start_scan(sources=None, selected_sources=None):
    """Helper: set scan state and launch background thread with a new scan_id."""
    global _scan_state
    scan_id = uuid.uuid4().hex
    with _scan_lock:
        _scan_state['running'] = True
        _scan_state['started_at'] = datetime.now().isoformat()
        _scan_state['result'] = None
        _scan_state['logs'] = []
        _scan_state['current_scan_id'] = scan_id
        _scan_state['stop_requested'] = False

    # Insert into scan_runs DB (include selected_sources if provided)
    try:
        conn = sqlite3.connect(DB_PATH)
        sources_data = {
            'types': sources or [],
            'selected': selected_sources or {}
        }
        conn.execute(
            'INSERT OR IGNORE INTO scan_runs (scan_id, status, sources) VALUES (?, ?, ?)',
            (scan_id, 'running', json.dumps(sources_data))
        )
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"[scan] DB insert error: {e}")

    thread = threading.Thread(
        target=_run_scan_background,
        args=(sources, scan_id, selected_sources),
        daemon=True
    )
    thread.start()
    return scan_id


def _scheduled_scan():
    """Triggered by APScheduler - runs scan if not already running."""
    global _scan_state
    with _scan_lock:
        if _scan_state['running']:
            print("[scheduler] Scan already running, skipping")
            return
    if not _scanner_available():
        print("[scheduler] No scanner available (no scanner service, no local scanner)")
        return

    # Read configured sources from scheduler section
    sources = None
    try:
        config = read_yaml(CONNECTION_PATH)
        sched = config.get('scheduler', {})
        sources = sched.get('sources', []) or None
    except Exception:
        sources = None

    scan_id = _start_scan(sources)
    source_msg = f"sources: {sources}" if sources else "all sources"
    print(f"[scheduler] Scan triggered at {datetime.now().isoformat()} ({source_msg}) scan_id={scan_id}")


def _init_scheduler():
    """Read scheduler config from connection.yml and set up APScheduler job."""
    try:
        config = read_yaml(CONNECTION_PATH)
    except Exception:
        return
    sched_cfg = config.get('scheduler', {})
    if sched_cfg.get('enabled') and sched_cfg.get('interval_hours'):
        hours = sched_cfg['interval_hours']
        scheduler.add_job(_scheduled_scan, 'interval', hours=hours, id='scan_job', replace_existing=True)
        print(f"[scheduler] Scan scheduled every {hours}h")


@app.route('/api/scanner/run', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin', 'analyst')
def scanner_run():
    """Start the scanner in background, return scan_id immediately."""
    global _scan_state, _last_scan_finished_at

    # Check if a scan is already running FIRST (most common case, friendly message)
    with _scan_lock:
        if _scan_state['running']:
            return jsonify({
                'status': 'already_running',
                'error': 'A scan is already in progress. Please wait until it finishes.',
                'scan_id': _scan_state.get('current_scan_id')
            }), 409

    # Cooldown: reject if a scan finished too recently
    elapsed = time.time() - _last_scan_finished_at
    if _last_scan_finished_at > 0 and elapsed < _SCAN_COOLDOWN_SECONDS:
        remaining = int(_SCAN_COOLDOWN_SECONDS - elapsed)
        return jsonify({
            'error': f'Please wait {remaining} seconds before starting a new scan.',
            'retry_after': remaining
        }), 429

    if not _scanner_available():
        return jsonify({'status': 'error', 'message': 'No scanner available (no scanner service, no local scanner)'}), 500

    data = request.get_json() or {}
    sources = data.get('sources')  # Optional list: ['mysql', 's3']
    selected_sources = data.get('selected_sources')  # Optional dict: {'mysql': ['prod'], 's3': ['bucket1']}

    scan_id = _start_scan(sources, selected_sources)
    source_msg = f" ({', '.join(sources)})" if sources else ""
    return jsonify({'status': 'started', 'scan_id': scan_id, 'message': f'Scan started{source_msg}'})


@app.route('/api/scanner/stop', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def scanner_stop():
    """Request to stop the current scan."""
    global _scan_state
    
    with _scan_lock:
        if not _scan_state['running']:
            return jsonify({
                'status': 'not_running',
                'message': 'No scan is currently running'
            })
        
        # Mark stop requested
        _scan_state['stop_requested'] = True
        scan_id = _scan_state.get('current_scan_id')
        process = _scan_state.get('process')

    # Signal the scanner (SIGTERM, locally or via the scanner service): it
    # finishes in-flight sources and reports the scan as "stopped".
    if process is not None:
        try:
            process.stop()
        except Exception as e:
            print(f"[scan] Stop signal failed: {e}")

    return jsonify({
        'status': 'stopping',
        'scan_id': scan_id,
        'message': 'Stop requested'
    })


@app.route('/api/scanner/status', methods=['GET'])
@require_auth
def scanner_status():
    """Return scan status: running, new logs, result (backward-compat polling)"""
    since = request.args.get('since', 0, type=int)
    with _scan_lock:
        new_logs = _scan_state['logs'][since:]
        
        # Build response
        response = {
            'running': _scan_state['running'],
            'started_at': _scan_state['started_at'],
            'result': _scan_state['result'],
            'logs': new_logs,
            'total_logs': len(_scan_state['logs']),
            'scan_id': _scan_state.get('current_scan_id'),
            'stop_requested': _scan_state.get('stop_requested', False),
        }

        return jsonify(response)


# ── SSE stream tickets ──────────────────────────────────────────────────
# EventSource can't send an Authorization header. Instead of putting the JWT
# in the URL (it would end up in proxy/access logs), the browser exchanges
# its JWT for a random ticket: single use, valid 30s, bound to one scan_id.
_STREAM_TICKET_TTL = 30
_stream_tickets = {}  # ticket -> (scan_id, expires_at)
_stream_tickets_lock = threading.Lock()


def _issue_stream_ticket(scan_id):
    now = time.time()
    ticket = secrets.token_urlsafe(32)
    with _stream_tickets_lock:
        for t, (_, exp) in list(_stream_tickets.items()):
            if exp < now:
                del _stream_tickets[t]
        _stream_tickets[ticket] = (scan_id, now + _STREAM_TICKET_TTL)
    return ticket


def _consume_stream_ticket(ticket, scan_id):
    """Return True if the ticket is valid for scan_id. Tickets are single-use."""
    with _stream_tickets_lock:
        entry = _stream_tickets.pop(ticket, None)
    return bool(entry) and entry[0] == scan_id and entry[1] >= time.time()


@app.route('/api/scanner/stream-ticket', methods=['POST'])
@limiter.limit("30 per minute")
@require_auth
def scanner_stream_ticket():
    """Exchange the caller's credentials for a short-lived SSE ticket."""
    data = request.get_json(silent=True) or {}
    scan_id = str(data.get('scan_id') or '').strip()
    if not scan_id:
        return jsonify({'error': 'scan_id is required'}), 400
    return jsonify({'ticket': _issue_stream_ticket(scan_id), 'expires_in': _STREAM_TICKET_TTL})


@app.route('/api/scanner/stream', methods=['GET'])
def scanner_stream():
    """SSE stream of scan events. Auth: ?ticket= (see stream-ticket) or Authorization header."""
    scan_id = request.args.get('scan_id')
    if not scan_id:
        return jsonify({'error': 'scan_id is required'}), 400
    ticket = request.args.get('ticket')
    if ticket:
        if not _consume_stream_ticket(ticket, scan_id):
            return jsonify({'error': 'invalid_ticket', 'message': 'Stream ticket invalid or expired'}), 401
        return _scanner_stream_response(scan_id)
    return require_auth(_scanner_stream_response)(scan_id)


def _scanner_stream_response(scan_id):
    def generate():
        last_idx = 0
        idle_ticks = 0
        while True:
            with _scan_lock:
                events = _scan_events.get(scan_id, [])
                new_events = events[last_idx:]
                last_idx = len(events)
                still_running = _scan_state['running'] and _scan_state.get('current_scan_id') == scan_id

            if new_events:
                idle_ticks = 0
                for event in new_events:
                    yield f"data: {json.dumps(event)}\n\n"
            else:
                idle_ticks += 1
                # Send SSE comment as keepalive every ~5s (every 12 ticks × 0.4s)
                if idle_ticks % 12 == 0:
                    yield ": keepalive\n\n"

            # Check if scan is done
            if not still_running:
                # Emit any remaining events
                with _scan_lock:
                    events = _scan_events.get(scan_id, [])
                    remaining = events[last_idx:]
                    result = _scan_state.get('result') or {}
                for event in remaining:
                    yield f"data: {json.dumps(event)}\n\n"
                # Guarantee a 'done' event reaches the browser even if the scanner
                # exited without emitting one (e.g. early sys.exit with no sources).
                with _scan_lock:
                    all_events = _scan_events.get(scan_id, [])
                has_done = any(e.get('type') in ('done', 'error') for e in all_events)
                if not has_done:
                    yield f"data: {json.dumps({'type': 'done', 'status': result.get('status', 'completed'), 'timestamp': datetime.utcnow().isoformat() + 'Z'})}\n\n"
                # Small delay so the browser processes the final event before the
                # connection closes (prevents onerror racing ahead of onmessage).
                time.sleep(0.5)
                break

            time.sleep(0.4)

    return Response(
        generate(),
        mimetype='text/event-stream',
        headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
            'Connection': 'keep-alive',
        }
    )


@app.route('/api/scanner/history', methods=['GET'])
@require_auth
def scanner_history():
    """List past scan runs."""
    try:
        limit = request.args.get('limit', 50, type=int)
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            'SELECT * FROM scan_runs ORDER BY started_at DESC LIMIT ?', (limit,)
        )
        rows = cursor.fetchall()
        conn.close()
        scans = []
        for row in rows:
            # Normalize sources: stored as {"types": [...], "selected": {...}} or plain list
            raw_sources = json.loads(row['sources']) if row['sources'] else []
            if isinstance(raw_sources, dict):
                # New format: extract types, or selected source keys
                types = raw_sources.get('types') or []
                selected = raw_sources.get('selected') or {}
                if selected:
                    # Show specific sources: "mysql:prod", "s3:logs"
                    source_labels = []
                    for stype, names in selected.items():
                        if isinstance(names, list):
                            for n in names:
                                source_labels.append(f"{stype}:{n}")
                        else:
                            source_labels.append(stype)
                    sources_list = source_labels or types
                else:
                    sources_list = types
            elif isinstance(raw_sources, list):
                sources_list = raw_sources
            else:
                sources_list = []

            scans.append({
                'id': row['id'],
                'scan_id': row['scan_id'],
                'started_at': row['started_at'],
                'completed_at': row['completed_at'],
                'status': row['status'],
                'sources': sources_list,
                'total_findings': row['total_findings'],
                'new_findings': row['new_findings'],
                'duration_seconds': row['duration_seconds'],
            })
        return jsonify({'scans': scans})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scanner/history/<scan_id>', methods=['DELETE'])
@limiter.limit("30 per minute")
@require_role('admin')
def scanner_history_delete(scan_id):
    """Delete a scan run from history."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('DELETE FROM scan_runs WHERE scan_id = ?', (scan_id,))
        if cursor.rowcount == 0:
            conn.close()
            return jsonify({'error': 'Scan not found'}), 404
        conn.commit()
        conn.close()
        return jsonify({'message': 'Scan deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scanner/history/<scan_id>', methods=['GET'])
@require_auth
def scanner_history_detail(scan_id):
    """Get detail of a specific scan run including events."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM scan_runs WHERE scan_id = ?', (scan_id,))
        row = cursor.fetchone()
        conn.close()
        if not row:
            return jsonify({'error': 'Scan not found'}), 404
        return jsonify({
            'id': row['id'],
            'scan_id': row['scan_id'],
            'started_at': row['started_at'],
            'completed_at': row['completed_at'],
            'status': row['status'],
            'sources': json.loads(row['sources']) if row['sources'] else [],
            'total_findings': row['total_findings'],
            'new_findings': row['new_findings'],
            'duration_seconds': row['duration_seconds'],
            'events': json.loads(row['events']) if row['events'] else [],
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# SCAN SNAPSHOTS ENDPOINTS
# ==========================================

@app.route('/api/scans/snapshots', methods=['GET'])
@require_auth
def list_snapshots():
    """List all scan snapshots (summary only, no alerts_detail)."""
    try:
        limit = request.args.get('limit', 50, type=int)
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            'SELECT id, scan_id, created_at, total_alerts, by_severity, by_status, by_source, sources_scanned '
            'FROM scan_snapshots ORDER BY created_at DESC LIMIT ?', (limit,)
        )
        snapshots = []
        for row in cursor.fetchall():
            snapshots.append({
                'id': row['id'],
                'scan_id': row['scan_id'],
                'created_at': row['created_at'],
                'total_alerts': row['total_alerts'],
                'by_severity': json.loads(row['by_severity']) if row['by_severity'] else {},
                'by_status': json.loads(row['by_status']) if row['by_status'] else {},
                'by_source': json.loads(row['by_source']) if row['by_source'] else {},
                'sources_scanned': row['sources_scanned'] if 'sources_scanned' in row.keys() else '',
            })
        conn.close()
        return jsonify({'snapshots': snapshots})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scans/snapshots/<scan_id>', methods=['GET'])
@require_auth
def get_snapshot(scan_id):
    """Get full snapshot detail including all alerts."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM scan_snapshots WHERE scan_id = ?', (scan_id,))
        row = cursor.fetchone()
        conn.close()
        if not row:
            return jsonify({'error': 'Snapshot not found'}), 404
        return jsonify({
            'id': row['id'],
            'scan_id': row['scan_id'],
            'created_at': row['created_at'],
            'total_alerts': row['total_alerts'],
            'by_severity': json.loads(row['by_severity']) if row['by_severity'] else {},
            'by_status': json.loads(row['by_status']) if row['by_status'] else {},
            'by_source': json.loads(row['by_source']) if row['by_source'] else {},
            'alerts': json.loads(row['alerts_detail']) if row['alerts_detail'] else [],
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scans/compare', methods=['GET'])
@require_auth
def compare_snapshots():
    """Compare two scan snapshots side-by-side. Returns diffs in alerts."""
    before_id = request.args.get('before')
    after_id = request.args.get('after')
    if not before_id or not after_id:
        return jsonify({'error': 'Both before and after scan_id params are required'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        cursor.execute('SELECT * FROM scan_snapshots WHERE scan_id = ?', (before_id,))
        before_row = cursor.fetchone()
        cursor.execute('SELECT * FROM scan_snapshots WHERE scan_id = ?', (after_id,))
        after_row = cursor.fetchone()
        conn.close()

        if not before_row:
            return jsonify({'error': f'Snapshot not found for scan {before_id}'}), 404
        if not after_row:
            return jsonify({'error': f'Snapshot not found for scan {after_id}'}), 404

        before_alerts = json.loads(before_row['alerts_detail']) if before_row['alerts_detail'] else []
        after_alerts = json.loads(after_row['alerts_detail']) if after_row['alerts_detail'] else []

        before_hashes = {a['alert_hash'] for a in before_alerts}
        after_hashes = {a['alert_hash'] for a in after_alerts}

        new_hashes = after_hashes - before_hashes
        resolved_hashes = before_hashes - after_hashes
        common_hashes = before_hashes & after_hashes

        new_alerts = [a for a in after_alerts if a['alert_hash'] in new_hashes]
        resolved_alerts = [a for a in before_alerts if a['alert_hash'] in resolved_hashes]

        before_sev = json.loads(before_row['by_severity']) if before_row['by_severity'] else {}
        after_sev = json.loads(after_row['by_severity']) if after_row['by_severity'] else {}
        all_severities = set(list(before_sev.keys()) + list(after_sev.keys()))
        severity_diff = {s: after_sev.get(s, 0) - before_sev.get(s, 0) for s in all_severities}

        return jsonify({
            'before': {
                'scan_id': before_id,
                'created_at': before_row['created_at'],
                'total_alerts': before_row['total_alerts'],
                'by_severity': before_sev,
            },
            'after': {
                'scan_id': after_id,
                'created_at': after_row['created_at'],
                'total_alerts': after_row['total_alerts'],
                'by_severity': after_sev,
            },
            'diff': {
                'total_change': after_row['total_alerts'] - before_row['total_alerts'],
                'severity_change': severity_diff,
                'new_count': len(new_alerts),
                'resolved_count': len(resolved_alerts),
                'unchanged_count': len(common_hashes),
            },
            'new_alerts': new_alerts,
            'resolved_alerts': resolved_alerts,
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# ALERTS EXPORT ENDPOINTS
# ==========================================

@app.route('/api/alerts/export', methods=['GET'])
@require_auth
def export_alerts():
    """Exporta alertas en CSV o JSON"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        # Mismos filtros que /api/alerts
        severity = request.args.get('severity')
        status = request.args.get('status')
        data_source = request.args.get('source')

        where_clauses = []
        params = []
        if severity:
            where_clauses.append('severity = ?')
            params.append(severity)
        if status:
            where_clauses.append('status = ?')
            params.append(status)
        if data_source:
            where_clauses.append('data_source = ?')
            params.append(data_source)

        query = 'SELECT * FROM alerts'
        if where_clauses:
            query += ' WHERE ' + ' AND '.join(where_clauses)
        query += ' ORDER BY first_seen DESC'

        cursor.execute(query, params)
        rows = cursor.fetchall()
        columns = [desc[0] for desc in cursor.description]

        alerts = [dict(zip(columns, row)) for row in rows]
        conn.close()

        fmt = request.args.get('format', 'csv')

        if fmt == 'json':
            return Response(
                json.dumps(alerts, indent=2, default=str),
                mimetype='application/json',
                headers={'Content-Disposition': 'attachment; filename=alerts.json'}
            )

        # CSV
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=columns)
        writer.writeheader()
        writer.writerows(alerts)
        return Response(
            output.getvalue(),
            mimetype='text/csv',
            headers={'Content-Disposition': 'attachment; filename=alerts.csv'}
        )
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# SOURCES HEALTH CHECK
# ==========================================

def resolve_host(host):
    """Resolve hostname; raises if DNS fails so the real error is visible."""
    socket.getaddrinfo(host, None, socket.AF_INET, socket.SOCK_STREAM)
    return host


def resolve_endpoint(url):
    """Reemplaza hostname no resolvible en una URL con localhost"""
    from urllib.parse import urlparse, urlunparse
    parsed = urlparse(url)
    resolved = resolve_host(parsed.hostname)
    if resolved != parsed.hostname:
        netloc = f'{resolved}:{parsed.port}' if parsed.port else resolved
        return urlunparse(parsed._replace(netloc=netloc))
    return url


@app.route('/api/config/sources/health', methods=['GET'])
@require_auth
def sources_health():
    """Check connectivity of each configured source (reads from SOURCE_* env vars)"""
    try:
        sources_list = _get_sources_from_env()
        results = []

        for source in sources_list:
            source_type = source['type']
            name = source['name']
            cfg = source['config']
            entry = {'type': source_type, 'name': name, 'status': 'error', 'message': ''}
            try:
                if source_type == 'mysql':
                    import pymysql
                    host = resolve_host(cfg.get('host', 'localhost'))
                    port = int(cfg.get('port', 3306))
                    conn = pymysql.connect(
                        host=host,
                        port=port,
                        user=cfg.get('user', ''),
                        password=cfg.get('password', ''),
                        database=cfg.get('database', ''),
                        connect_timeout=5,
                    )
                    conn.close()
                    entry['status'] = 'connected'
                    entry['message'] = f'Authenticated to {host}:{port}/{cfg.get("database", "")}'
                elif source_type == 's3':
                    endpoint = cfg.get('endpoint_url', '')
                    bucket = cfg.get('bucket_name', '')
                    if endpoint and bucket:
                        endpoint = resolve_endpoint(endpoint)
                        bucket_url = f"{endpoint.rstrip('/')}/{bucket}"
                        r = requests.get(bucket_url, timeout=3)
                        if r.status_code == 200:
                            entry['status'] = 'connected'
                            entry['message'] = f'Bucket "{bucket}" reachable'
                        elif r.status_code == 404:
                            entry['status'] = 'error'
                            entry['message'] = f'Bucket "{bucket}" not found'
                        else:
                            entry['status'] = 'connected'
                            entry['message'] = f'Bucket responds ({r.status_code})'
                    elif not endpoint:
                        entry['message'] = 'No endpoint_url configured'
                    else:
                        entry['message'] = 'No bucket_name configured'
                elif source_type in ('gdrive', 'onedrive'):
                    entry['status'] = 'configured'
                    entry['message'] = 'Configured (verification requires authentication)'
                elif source_type == 'kafka':
                    try:
                        from kafka import KafkaConsumer
                        bootstrap_servers = cfg.get('bootstrap_servers', 'localhost:9092')
                        c = KafkaConsumer(
                            bootstrap_servers=bootstrap_servers,
                            request_timeout_ms=5000,
                            connections_max_idle_ms=6000,
                        )
                        c.topics()  # triggers connection; raises on failure
                        c.close()
                        entry['status'] = 'connected'
                        entry['message'] = f'Broker reachable: {bootstrap_servers}'
                    except Exception as kafka_err:
                        entry['message'] = str(kafka_err)
                elif source_type == 'oracle':
                    import oracledb
                    host = resolve_host(cfg.get('host', 'localhost'))
                    port = int(cfg.get('port', 1521))
                    service_name = (cfg.get('service_name') or '').strip()
                    sid = (cfg.get('sid') or '').strip()
                    if service_name:
                        dsn = oracledb.makedsn(host, port, service_name=service_name)
                    elif sid:
                        dsn = oracledb.makedsn(host, port, sid=sid)
                    else:
                        raise ValueError('Missing service_name or sid')
                    conn = oracledb.connect(
                        user=cfg.get('user', ''),
                        password=cfg.get('password', ''),
                        dsn=dsn,
                    )
                    conn.close()
                    entry['status'] = 'connected'
                    entry['message'] = f'Authenticated to {host}:{port} ({service_name or sid})'
                elif source_type == 'mssql':
                    import pymssql
                    host = resolve_host(cfg.get('host', 'localhost'))
                    port = int(cfg.get('port', 1433))
                    conn = pymssql.connect(
                        server=host,
                        port=port,
                        user=cfg.get('user', ''),
                        password=cfg.get('password', ''),
                        database=cfg.get('database', ''),
                        login_timeout=5,
                    )
                    conn.close()
                    entry['status'] = 'connected'
                    entry['message'] = f'Authenticated to {host}:{port}/{cfg.get("database", "")}'
                else:
                    entry['message'] = 'Type not supported for health check'
            except Exception as e:
                entry['message'] = str(e)
            results.append(entry)

        return jsonify({'sources': results})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# NOTIFICATION CONFIG ENDPOINTS (.env based)
# ==========================================

# Mapping of channel fields to env vars
NOTIFICATION_ENV_MAP = {
    'slack': {
        'enabled': 'SLACK_ENABLED',
        'webhook_url': 'SLACK_WEBHOOK_URL',
        'severity_filter': 'SLACK_SEVERITY_FILTER',
        'min_confidence': 'SLACK_MIN_CONFIDENCE',
    },
    'smtp': {
        'enabled': 'SMTP_ENABLED',
        'host': 'SMTP_HOST',
        'port': 'SMTP_PORT',
        'username': 'SMTP_USERNAME',
        'password': 'SMTP_PASSWORD',
        'use_tls': 'SMTP_USE_TLS',
        'from_address': 'SMTP_FROM_ADDRESS',
        'from_name': 'SMTP_FROM_NAME',
        'to_addresses': 'SMTP_TO_ADDRESSES',
        'severity_filter': 'SMTP_SEVERITY_FILTER',
        'min_confidence': 'SMTP_MIN_CONFIDENCE',
        'email_theme': 'SMTP_EMAIL_THEME',
    },
    'teams': {
        'enabled': 'TEAMS_ENABLED',
        'webhook_url': 'TEAMS_WEBHOOK_URL',
        'severity_filter': 'TEAMS_SEVERITY_FILTER',
        'min_confidence': 'TEAMS_MIN_CONFIDENCE',
    },
    'thehive': {
        'enabled': 'THEHIVE_ENABLED',
        'url': 'THEHIVE_URL',
        'api_key': 'THEHIVE_API_KEY',
        'user': 'THEHIVE_USER',
        'password': 'THEHIVE_PASSWORD',
        'severity_filter': 'THEHIVE_SEVERITY_FILTER',
        'create_cases': 'THEHIVE_CREATE_CASES',
    },
    'webhook': {
        'enabled': 'WEBHOOK_ENABLED',
        'url': 'WEBHOOK_URL',
        'method': 'WEBHOOK_METHOD',
        'headers': 'WEBHOOK_HEADERS',
        'severity_filter': 'WEBHOOK_SEVERITY_FILTER',
        'min_confidence': 'WEBHOOK_MIN_CONFIDENCE',
    },
    'pagerduty': {
        'enabled': 'PAGERDUTY_ENABLED',
        'routing_key': 'PAGERDUTY_ROUTING_KEY',
        'severity_filter': 'PAGERDUTY_SEVERITY_FILTER',
        'min_confidence': 'PAGERDUTY_MIN_CONFIDENCE',
    },
}


def _get_channel_config_from_env(channel):
    """Build channel config dict from environment variables"""
    mapping = NOTIFICATION_ENV_MAP.get(channel, {})
    if not mapping:
        return {}
    
    config = {}
    for field, env_key in mapping.items():
        val = _env_get(env_key)
        
        if field == 'enabled':
            config[field] = val.lower() == 'true' if val else False
        elif field == 'severity_filter':
            config[field] = _parse_severity_filter(val)
        elif field == 'port':
            config[field] = int(val) if val and val.isdigit() else 587
        elif field == 'min_confidence':
            try:
                config[field] = float(val) if val else 0.0
            except ValueError:
                config[field] = 0.0
        elif field == 'use_tls':
            config[field] = val.lower() == 'true' if val else True
        elif field == 'to_addresses':
            # Comma-separated list
            config[field] = [e.strip() for e in val.split(',')] if val else []
        elif field == 'headers':
            # Try to parse as JSON, fallback to string
            try:
                config[field] = json.loads(val) if val else {}
            except:
                config[field] = {}
        else:
            config[field] = val or ''
    
    return config


def _set_channel_config_to_env(channel, data):
    """Save channel config to environment variables"""
    mapping = NOTIFICATION_ENV_MAP.get(channel, {})
    if not mapping:
        return False
    
    success = True
    for field, env_key in mapping.items():
        if field not in data:
            continue
            
        val = data[field]
        
        if field == 'enabled':
            success = _env_set_bool(env_key, val) and success
        elif field == 'severity_filter':
            success = _env_set(env_key, _format_severity_filter(val)) and success
        elif field == 'min_confidence':
            clamped = min(1.0, max(0.0, float(val)))
            success = _env_set(env_key, str(round(clamped, 2))) and success
        elif field == 'to_addresses':
            # List to comma-separated
            success = _env_set(env_key, ','.join(val) if isinstance(val, list) else str(val)) and success
        elif field == 'headers':
            # Dict to JSON
            success = _env_set(env_key, json.dumps(val) if isinstance(val, dict) else str(val)) and success
        else:
            success = _env_set(env_key, str(val)) and success
    
    return success


@app.route('/api/config/notifications', methods=['GET'])
@require_auth
def get_notifications_config():
    """List notification channels configuration from .env"""
    try:
        channels = {}
        for channel in NOTIFICATION_ENV_MAP.keys():
            config = _get_channel_config_from_env(channel)
            if config:
                channels[channel] = mask_secrets(config)
        return jsonify({'channels': channels})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/notifications/<channel>', methods=['PUT'])
@limiter.limit("10 per minute")
@require_role('admin')
def update_notification_channel(channel):
    """Update notification channel configuration in .env"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'Body JSON requerido'}), 400

        if channel not in NOTIFICATION_ENV_MAP:
            valid = list(NOTIFICATION_ENV_MAP.keys())
            return jsonify({'error': f'Canal invalido. Validos: {valid}'}), 400

        # Masked secrets coming back from the UI mean "keep the stored value"
        data = merge_secrets(data, _get_channel_config_from_env(channel))

        if _set_channel_config_to_env(channel, data):
            return jsonify({
                'message': f'Canal "{channel}" actualizado en .env',
                'note': 'Reinicia los contenedores para aplicar cambios completos'
            })
        else:
            return jsonify({'error': 'Error guardando en .env'}), 500
            
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/notifications/<channel>/test', methods=['POST'])
@limiter.limit("5 per minute")
@require_role('admin')
def test_notification_channel(channel):
    """Send test notification using current .env config"""
    try:
        if channel not in NOTIFICATION_ENV_MAP:
            valid = list(NOTIFICATION_ENV_MAP.keys())
            return jsonify({'error': f'Canal invalido. Validos: {valid}'}), 400

        # Use body config or read from .env
        data = request.get_json(silent=True)
        if data:
            channel_config = merge_secrets(data, _get_channel_config_from_env(channel))
        else:
            channel_config = _get_channel_config_from_env(channel)

        if not channel_config:
            return jsonify({'error': f'Canal "{channel}" no configurado'}), 404

        from notification_manager import NotificationManager
        nm = NotificationManager(config_path=None)

        # Run synchronously so the caller gets the real result/error
        result = nm.send_test(channel, channel_config)
        print(f"[test-notification] {channel}: {result.get('status')} {result.get('error','')}")
        if result.get('status') == 'error':
            return jsonify(result), 500
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# AI PROVIDER ABSTRACTION
# ==========================================

def _get_ai_provider():
    """Return current AI provider: 'ollama' or 'openrouter'."""
    return (_env_get('AI_PROVIDER') or 'ollama').lower().strip()


def _call_ai(prompt, system_prompt=None, temperature=0.7, max_tokens=600, timeout=120):
    """Route AI calls to the configured provider (Ollama or OpenRouter).

    Returns dict with keys: text, model, prompt_tokens, completion_tokens.
    Raises requests.exceptions.ConnectionError, Timeout, or RuntimeError.
    """
    provider = _get_ai_provider()

    if provider == 'openrouter':
        api_key = _env_get('OPENROUTER_API_KEY', '').strip()
        if not api_key:
            raise RuntimeError('OpenRouter API key not configured. Set OPENROUTER_API_KEY in Settings.')

        messages = []
        if system_prompt:
            messages.append({'role': 'system', 'content': system_prompt})
        messages.append({'role': 'user', 'content': prompt})

        resp = requests.post(
            'https://openrouter.ai/api/v1/chat/completions',
            headers={
                'Authorization': f'Bearer {api_key}',
                'Content-Type': 'application/json',
            },
            json={
                'model': _env_get('OPENROUTER_MODEL') or 'openrouter/free',
                'messages': messages,
                'temperature': temperature,
                'max_tokens': max_tokens,
            },
            timeout=timeout,
        )
        if resp.status_code == 401:
            raise RuntimeError('OpenRouter API key is invalid or expired.')
        resp.raise_for_status()
        data = resp.json()

        choice = data.get('choices', [{}])[0]
        usage = data.get('usage', {})
        return {
            'text': choice.get('message', {}).get('content', '').strip(),
            'model': data.get('model', 'openrouter/free'),
            'prompt_tokens': usage.get('prompt_tokens', 0),
            'completion_tokens': usage.get('completion_tokens', 0),
        }

    else:
        # Ollama (default)
        ollama_url = (_env_get('OLLAMA_URL') or 'http://host.docker.internal:11434').rstrip('/')
        ollama_model = _env_get('OLLAMA_MODEL') or 'phi4-mini'

        full_prompt = prompt
        if system_prompt:
            full_prompt = f"[SYSTEM] {system_prompt}\n\n{prompt}"

        resp = requests.post(
            f"{ollama_url}/api/generate",
            json={
                'model': ollama_model,
                'prompt': full_prompt,
                'stream': False,
                'options': {'temperature': temperature, 'num_predict': max_tokens},
            },
            timeout=timeout,
        )
        resp.raise_for_status()
        result = resp.json()
        return {
            'text': result.get('response', '').strip(),
            'model': result.get('model', ollama_model),
            'prompt_tokens': result.get('prompt_eval_count', 0),
            'completion_tokens': result.get('eval_count', 0),
        }


# ==========================================
# OLLAMA CONFIG ENDPOINTS (.env based)
# ==========================================

# Ollama env var mapping
OLLAMA_ENV_MAP = {
    'enabled': 'OLLAMA_ENABLED',
    'url': 'OLLAMA_URL',
    'model': 'OLLAMA_MODEL',
    'ai_confidence_threshold': 'AI_CONFIDENCE_THRESHOLD',
    'severity_filter': 'OLLAMA_SEVERITY_FILTER',
}


def _get_ollama_url():
    """Read the Ollama URL from .env."""
    return _env_get('OLLAMA_URL') or 'http://host.docker.internal:11434'


def _resolve_ollama_url():
    """Get Ollama URL from request body (admin-only) or fall back to .env.
    Validates the URL to prevent SSRF: only http/https, no file:// etc."""
    from urllib.parse import urlparse
    data = request.get_json(silent=True) or {}
    url = (data.get('url') or '').strip()
    if url:
        parsed = urlparse(url)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname:
            return None, 'Invalid URL: only http/https allowed'
        return url.rstrip('/'), None
    return _get_ollama_url(), None


@app.route('/api/ollama/models', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin')
def get_ollama_models():
    """Fetch available models from an Ollama server. Accepts optional {url} in body."""
    url, err = _resolve_ollama_url()
    if err:
        return jsonify({'error': err, 'models': []}), 400
    try:
        resp = requests.get(f"{url}/api/tags", timeout=10)
        resp.raise_for_status()
        models = resp.json().get('models', [])
        return jsonify({'models': [m['name'] for m in models]})
    except Exception as e:
        return jsonify({'error': str(e), 'models': []}), 502


@app.route('/api/ollama/test', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def test_ollama_connection():
    """Test connectivity to an Ollama server. Accepts optional {url} in body."""
    url, err = _resolve_ollama_url()
    if err:
        return jsonify({'status': 'error', 'error': err, 'models': []}), 400
    try:
        resp = requests.get(f"{url}/api/tags", timeout=10)
        resp.raise_for_status()
        models = [m['name'] for m in resp.json().get('models', [])]
        return jsonify({'status': 'ok', 'models': models, 'url': url})
    except requests.exceptions.ConnectionError:
        return jsonify({'status': 'error', 'error': f'Cannot connect to Ollama at {url}', 'models': []}), 502
    except requests.exceptions.Timeout:
        return jsonify({'status': 'error', 'error': f'Timeout connecting to Ollama at {url}', 'models': []}), 504
    except Exception as e:
        return jsonify({'status': 'error', 'error': str(e), 'models': []}), 502


@app.route('/api/config/ollama', methods=['GET'])
@require_auth
def get_ollama_config():
    """Read Ollama config from .env"""
    try:
        config = {}
        for field, env_key in OLLAMA_ENV_MAP.items():
            val = _env_get(env_key)
            if field == 'enabled':
                config[field] = val.lower() == 'true' if val else False
            elif field == 'ai_confidence_threshold':
                try:
                    config[field] = float(val) if val else 0.65
                except ValueError:
                    config[field] = 0.65
            elif field == 'severity_filter':
                config[field] = _parse_severity_filter(val)
            else:
                config[field] = val or ''
        return jsonify(config)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/config/ollama', methods=['PUT'])
@limiter.limit("10 per minute")
@require_role('admin')
def update_ollama_config():
    """Update Ollama config in .env"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'Body JSON requerido'}), 400

        success = True
        for field, env_key in OLLAMA_ENV_MAP.items():
            if field not in data:
                continue
            val = data[field]
            if field == 'enabled':
                success = _env_set_bool(env_key, val) and success
            elif field == 'ai_confidence_threshold':
                clamped = min(1.0, max(0.0, float(val)))
                success = _env_set(env_key, str(round(clamped, 2))) and success
            elif field == 'severity_filter':
                success = _env_set(env_key, _format_severity_filter(val)) and success
            else:
                success = _env_set(env_key, str(val)) and success
        
        if success:
            return jsonify({
                'message': 'Ollama config updated in .env',
                'note': 'Reinicia los contenedores para aplicar cambios completos'
            })
        else:
            return jsonify({'error': 'Error guardando en .env'}), 500
            
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# AI PROVIDER CONFIG ENDPOINTS
# ==========================================

@app.route('/api/ai/status', methods=['GET'])
@require_auth
def ai_status():
    """Return current AI provider and connection status."""
    provider = _get_ai_provider()
    result = {'provider': provider, 'status': 'unknown'}

    try:
        if provider == 'openrouter':
            api_key = _env_get('OPENROUTER_API_KEY', '').strip()
            result['model'] = _env_get('OPENROUTER_MODEL') or 'openrouter/free'
            if not api_key:
                result['status'] = 'not_configured'
                result['message'] = 'API key not set'
            else:
                # Quick check — list models (lightweight)
                resp = requests.get(
                    'https://openrouter.ai/api/v1/models',
                    headers={'Authorization': f'Bearer {api_key}'},
                    timeout=10,
                )
                if resp.status_code == 401:
                    result['status'] = 'error'
                    result['message'] = 'Invalid API key'
                elif resp.ok:
                    result['status'] = 'connected'
                else:
                    result['status'] = 'error'
                    result['message'] = f'HTTP {resp.status_code}'
        else:
            ollama_url = _get_ollama_url()
            result['url'] = ollama_url
            result['model'] = _env_get('OLLAMA_MODEL') or 'phi4-mini'
            resp = requests.get(f"{ollama_url}/api/tags", timeout=5)
            if resp.ok:
                result['status'] = 'connected'
                result['models'] = [m['name'] for m in resp.json().get('models', [])]
            else:
                result['status'] = 'error'
    except requests.exceptions.ConnectionError:
        result['status'] = 'disconnected'
    except requests.exceptions.Timeout:
        result['status'] = 'timeout'
    except Exception as e:
        result['status'] = 'error'
        result['message'] = str(e)

    return jsonify(result)


@app.route('/api/ai/config', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def update_ai_config():
    """Set AI provider and OpenRouter API key in .env."""
    data = request.get_json()
    if not data:
        return jsonify({'error': 'JSON body required'}), 400

    success = True
    provider = data.get('provider')
    if provider:
        if provider not in ('ollama', 'openrouter'):
            return jsonify({'error': 'provider must be ollama or openrouter'}), 400
        success = _env_set('AI_PROVIDER', provider) and success

    enabled = data.get('enabled')
    if enabled is not None:
        success = _env_set('OLLAMA_ENABLED', 'true' if enabled else 'false') and success

    api_key = data.get('openrouter_api_key')
    if api_key is not None:
        success = _env_set('OPENROUTER_API_KEY', api_key.strip()) and success

    model = data.get('openrouter_model')
    if model is not None:
        success = _env_set('OPENROUTER_MODEL', model.strip()) and success

    if success:
        return jsonify({'message': 'AI config updated', 'provider': _get_ai_provider()})
    return jsonify({'error': 'Failed to save config'}), 500


@app.route('/api/openrouter/test', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def test_openrouter_connection():
    """Test OpenRouter connectivity with a provided or saved API key."""
    data = request.get_json(silent=True) or {}
    api_key = (data.get('api_key') or _env_get('OPENROUTER_API_KEY', '')).strip()

    if not api_key:
        return jsonify({'status': 'error', 'error': 'No API key provided'}), 400

    try:
        resp = requests.get(
            'https://openrouter.ai/api/v1/models',
            headers={'Authorization': f'Bearer {api_key}'},
            timeout=10,
        )
        if resp.status_code == 401:
            return jsonify({'status': 'error', 'error': 'Invalid API key'}), 401
        resp.raise_for_status()
        models = resp.json().get('data', [])
        model_ids = [m.get('id', '') for m in models[:20]]
        return jsonify({'status': 'ok', 'models_available': len(models), 'sample_models': model_ids})
    except requests.exceptions.ConnectionError:
        return jsonify({'status': 'error', 'error': 'Cannot connect to OpenRouter'}), 502
    except requests.exceptions.Timeout:
        return jsonify({'status': 'error', 'error': 'Timeout connecting to OpenRouter'}), 504
    except Exception as e:
        return jsonify({'status': 'error', 'error': str(e)}), 502


# ==========================================
# LEGACY CONNECTION.YML ENDPOINTS (Read-only fallback)
# ==========================================

@app.route('/api/config/connection', methods=['GET'])
@require_role('admin')
def get_connection_config():
    """Read connection.yml (for debugging). Secrets are masked."""
    try:
        config = read_yaml(CONNECTION_PATH)
        return jsonify(mask_secrets(config))
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==========================================
# SCHEDULER JOBS ENDPOINTS (Multi-job support)
# ==========================================


def _run_scheduled_scan_with_sources(sources=None):
    """Wrapper to run scan with specific sources (used by APScheduler jobs)."""
    if not _scanner_available():
        print("[scheduler] No scanner available (no scanner service, no local scanner)")
        return
    with _scan_lock:
        if _scan_state['running']:
            print("[scheduler] Scan already running, skipping")
            return
    scan_id = _start_scan(sources)
    source_msg = f"sources: {sources}" if sources else "all sources"
    print(f"[scheduler] Scan triggered ({source_msg}) scan_id={scan_id}")


@app.route('/api/scheduler/jobs', methods=['GET'])
@require_auth
def get_scheduler_jobs():
    """Get all scheduled jobs"""
    try:
        config = read_yaml(CONNECTION_PATH)
        jobs = config.get('scheduler_jobs', [])
        
        # Enrich with next run time from APScheduler
        enriched_jobs = []
        for job in jobs:
            job_id = job.get('id')
            sched_job = scheduler.get_job(job_id)
            enriched_job = job.copy()
            if sched_job and sched_job.next_run_time:
                enriched_job['next_run'] = sched_job.next_run_time.isoformat()
            else:
                enriched_job['next_run'] = None
            enriched_jobs.append(enriched_job)
        
        return jsonify({'jobs': enriched_jobs})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scheduler/jobs', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin')
def create_scheduler_job():
    """Create a new scheduled job"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'Body JSON requerido'}), 400

        job_id = f"job_{uuid.uuid4().hex[:8]}"
        name = data.get('name', 'Tarea programada')
        schedule_type = data.get('schedule_type', 'interval')
        sources = data.get('sources', [])

        job_config = {
            'id': job_id,
            'name': name,
            'schedule_type': schedule_type,
            'sources': sources,
            'enabled': True,
        }

        # Configure APScheduler job
        if schedule_type == 'cron':
            cron_expression = data.get('cron_expression', '0 9 * * 1')
            parts = cron_expression.split()
            if len(parts) != 5:
                return jsonify({'error': 'Formato cron invalido. Usa: min hora dia mes dia_semana'}), 400
            
            job_config['cron_expression'] = cron_expression
            scheduler.add_job(
                _run_scheduled_scan_with_sources, 'cron',
                minute=parts[0], hour=parts[1], day=parts[2], month=parts[3], day_of_week=parts[4],
                id=job_id, replace_existing=True, args=[sources]
            )
        else:
            interval_hours = data.get('interval_hours', 24)
            try:
                interval_hours = float(interval_hours)
                if interval_hours < 0.5:
                    interval_hours = 0.5
            except (TypeError, ValueError):
                interval_hours = 24
            
            job_config['interval_hours'] = interval_hours
            scheduler.add_job(
                _run_scheduled_scan_with_sources, 'interval',
                hours=interval_hours, id=job_id, replace_existing=True, args=[sources]
            )

        # Save to config
        config = read_yaml(CONNECTION_PATH)
        if 'scheduler_jobs' not in config:
            config['scheduler_jobs'] = []
        config['scheduler_jobs'].append(job_config)
        write_yaml(CONNECTION_PATH, config)

        return jsonify({'message': 'Tarea creada', 'job': job_config})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scheduler/jobs/<job_id>', methods=['DELETE'])
@limiter.limit("30 per minute")
@require_role('admin')
def delete_scheduler_job(job_id):
    """Delete a specific scheduled job"""
    try:
        # Remove from APScheduler
        try:
            scheduler.remove_job(job_id)
        except Exception:
            pass
        
        # Remove from config
        config = read_yaml(CONNECTION_PATH)
        if 'scheduler_jobs' in config:
            config['scheduler_jobs'] = [j for j in config['scheduler_jobs'] if j.get('id') != job_id]
            write_yaml(CONNECTION_PATH, config)
        
        return jsonify({'message': 'Tarea eliminada'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/scheduler/jobs/<job_id>', methods=['PUT'])
@limiter.limit("30 per minute")
@require_role('admin')
def update_scheduler_job(job_id):
    """Update a scheduled job"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'Body JSON requerido'}), 400

        config = read_yaml(CONNECTION_PATH)
        jobs = config.get('scheduler_jobs', [])
        job = next((j for j in jobs if j.get('id') == job_id), None)
        
        if not job:
            return jsonify({'error': 'Tarea no encontrada'}), 404

        # Update fields
        if 'name' in data:
            job['name'] = data['name']
        if 'enabled' in data:
            job['enabled'] = data['enabled']

        write_yaml(CONNECTION_PATH, config)
        return jsonify({'message': 'Tarea actualizada', 'job': job})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/validate-regex', methods=['POST'])
@limiter.limit("30 per minute")
@require_auth
def validate_regex_endpoint():
    """Valida una expresión regular contra texto de prueba (ReDoS-safe)"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'Body JSON requerido'}), 400

        regex = data.get('regex', '').strip()
        test_text = data.get('test_text', '')

        if not regex:
            return jsonify({'error': 'Regex es requerido'}), 400

        if len(test_text) > 100_000:
            return jsonify({'error': 'test_text too long (max 100000 characters)'}), 400

        # Validate syntax + ReDoS safety
        is_safe, error_msg = validate_regex(regex)
        if not is_safe:
            return jsonify({
                'valid': False,
                'error': error_msg,
                'matches': []
            })

        # Runs in a killable subprocess: a runaway pattern can't freeze the API
        try:
            match_objects, total = sandboxed_finditer(regex, test_text)
        except TimeoutError:
            return jsonify({
                'valid': True,
                'error': 'Regex execution timed out — pattern may be too complex for the input',
                'matches': [],
                'match_count': 0
            })

        matches = []
        for match in match_objects:
            matches.append({
                'start': match.start(),
                'end': match.end(),
                'value': match.group(),
                'groups': match.groups()
            })

        return jsonify({
            'valid': True,
            'matches': matches,
            'match_count': total
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ============================================================================
# REPORTS
# ============================================================================

try:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib.colors import HexColor
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
    from reportlab.lib.enums import TA_CENTER
    REPORTLAB_AVAILABLE = True
except ImportError:
    REPORTLAB_AVAILABLE = False

try:
    import openpyxl
    from openpyxl.styles import PatternFill, Font, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    OPENPYXL_AVAILABLE = True
except ImportError:
    OPENPYXL_AVAILABLE = False

REPORTS_DIR = '/tmp/poirot_reports'  # container-private dir, created 0700 below  # nosec B108
os.makedirs(REPORTS_DIR, mode=0o700, exist_ok=True)

REPORT_TITLES = {
    'executive':  'Executive Summary',
    'alerts':     'Alerts Report',
    'trends':     'Trend Analysis',
    'compliance': 'Compliance Report',
}

DATE_RANGE_SQL = {
    '24h': '-1 day',
    '7d':  '-7 days',
    '30d': '-30 days',
    '90d': '-90 days',
}


def _get_alerts_for_report(date_range, filters):
    delta = DATE_RANGE_SQL.get(date_range, '-30 days')
    conditions = [f"last_seen >= datetime('now', '{delta}')"]
    params = []
    severities = filters.get('severities', [])
    if severities:
        conditions.append(f"severity IN ({','.join('?'*len(severities))})")
        params.extend(severities)
    statuses = filters.get('statuses', [])
    if statuses:
        conditions.append(f"status IN ({','.join('?'*len(statuses))})")
        params.extend(statuses)
    where = ' AND '.join(conditions)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        f"SELECT * FROM alerts WHERE {where} ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, last_seen DESC LIMIT 10000",  # WHERE built from fixed strings and ? placeholders  # nosec B608
        params
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def _get_stats_for_report(alerts):
    by_sev, by_status, by_source = {}, {}, {}
    for a in alerts:
        by_sev[a['severity']]       = by_sev.get(a['severity'], 0) + 1
        by_status[a['status']]      = by_status.get(a['status'], 0) + 1
        by_source[a['data_source']] = by_source.get(a['data_source'], 0) + 1
    total  = len(alerts)
    closed = sum(by_status.get(s, 0) for s in ('CLOSED', 'FALSE_POSITIVE', 'ACKNOWLEDGED'))
    return {
        'total': total,
        'by_severity': by_sev,
        'by_status': by_status,
        'by_source': by_source,
        'remediation_rate': round(closed / total * 100, 1) if total else 0,
    }


def _generate_pdf_report(report_type, alerts, stats, title, date_range, ai_analysis=None):
    if not REPORTLAB_AVAILABLE:
        raise RuntimeError("reportlab not installed. Run: pip install reportlab")
    report_id = str(uuid.uuid4())
    filepath   = os.path.join(REPORTS_DIR, f"{report_id}.pdf")

    DARK   = HexColor('#0a0f1e')
    NAVY   = HexColor('#0d1b2a')
    CYAN   = HexColor('#00f0ff')
    GRAY   = HexColor('#6b7280')
    LGRAY  = HexColor('#e5e7eb')
    WHITE  = HexColor('#ffffff')
    ALT    = HexColor('#f9fafb')
    SEV_C  = {'CRITICAL': HexColor('#ef4444'), 'HIGH': HexColor('#f97316'),
               'MEDIUM': HexColor('#eab308'), 'LOW': HexColor('#22c55e')}

    doc = SimpleDocTemplate(filepath, pagesize=A4,
                            rightMargin=20*mm, leftMargin=20*mm,
                            topMargin=20*mm, bottomMargin=20*mm)
    S = getSampleStyleSheet()
    sH1   = ParagraphStyle('H1',   parent=S['Normal'], fontSize=22, textColor=WHITE,  fontName='Helvetica-Bold', spaceAfter=2)
    sH2   = ParagraphStyle('H2',   parent=S['Normal'], fontSize=12, textColor=CYAN,   fontName='Helvetica-Bold', spaceBefore=10, spaceAfter=5)
    sMeta = ParagraphStyle('Meta', parent=S['Normal'], fontSize=9,  textColor=GRAY)
    sBody = ParagraphStyle('Body', parent=S['Normal'], fontSize=9,  textColor=HexColor('#374151'), spaceAfter=3)
    sFoot = ParagraphStyle('Foot', parent=S['Normal'], fontSize=7,  textColor=GRAY,   alignment=TA_CENTER)

    story = []

    # Header
    hdr = Table([[Paragraph('<b>POIROT DSPM</b>', sH1),
                  Paragraph(datetime.now().strftime('%B %d, %Y'), sMeta)]], colWidths=['*', 55*mm])
    hdr.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),DARK),
                              ('TOPPADDING',(0,0),(-1,-1),14), ('BOTTOMPADDING',(0,0),(-1,-1),14),
                              ('LEFTPADDING',(0,0),(-1,-1),14), ('RIGHTPADDING',(0,0),(-1,-1),14),
                              ('VALIGN',(0,0),(-1,-1),'MIDDLE'), ('ALIGN',(1,0),(1,0),'RIGHT')]))
    story.append(hdr)

    sub = Table([[Paragraph(f'<b>{title}</b> &nbsp;<font color="#6b7280">· {date_range.upper()} period</font>',
                             ParagraphStyle('S', parent=S['Normal'], fontSize=11, textColor=CYAN, fontName='Helvetica-Bold'))]], colWidths=['*'])
    sub.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),NAVY),
                              ('TOPPADDING',(0,0),(-1,-1),7), ('BOTTOMPADDING',(0,0),(-1,-1),7),
                              ('LEFTPADDING',(0,0),(-1,-1),14), ('LINEBELOW',(0,0),(-1,-1),1.5,CYAN)]))
    story.append(sub)
    story.append(Spacer(1, 8*mm))

    # Stats row
    story.append(Paragraph('SECURITY OVERVIEW', sH2))
    sd = [['Total', 'Critical', 'High', 'Medium', 'Low', 'Remediation'],
          [str(stats['total']),
           str(stats['by_severity'].get('CRITICAL',0)),
           str(stats['by_severity'].get('HIGH',0)),
           str(stats['by_severity'].get('MEDIUM',0)),
           str(stats['by_severity'].get('LOW',0)),
           f"{stats['remediation_rate']}%"]]
    st = Table(sd, colWidths=['*']*6)
    st.setStyle(TableStyle([
        ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),GRAY),
        ('FONTNAME',(0,0),(-1,0),'Helvetica'), ('FONTSIZE',(0,0),(-1,0),8),
        ('FONTSIZE',(0,1),(-1,1),18), ('FONTNAME',(0,1),(-1,1),'Helvetica-Bold'),
        ('TEXTCOLOR',(1,1),(1,1),SEV_C['CRITICAL']), ('TEXTCOLOR',(2,1),(2,1),SEV_C['HIGH']),
        ('TEXTCOLOR',(3,1),(3,1),SEV_C['MEDIUM']),   ('TEXTCOLOR',(4,1),(4,1),SEV_C['LOW']),
        ('TEXTCOLOR',(5,1),(5,1),CYAN),
        ('ALIGN',(0,0),(-1,-1),'CENTER'), ('TOPPADDING',(0,0),(-1,-1),8), ('BOTTOMPADDING',(0,0),(-1,-1),8),
        ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.5,LGRAY),
    ]))
    story.append(st)
    story.append(Spacer(1, 7*mm))

    # Findings table
    if report_type in ('executive', 'alerts', 'compliance'):
        story.append(Paragraph('TOP FINDINGS', sH2))
        top = [a for a in alerts if a['severity'] in ('CRITICAL','HIGH')][:15] if report_type == 'executive' else alerts[:50]
        if top:
            fd = [['Severity','Pattern','Source','Location','Status','Count']]
            for a in top:
                fd.append([a['severity'], a['pattern_name'][:32], a['data_source'][:14],
                            a['location'][:28], a['status'], str(a.get('count',1))])
            ft = Table(fd, colWidths=[18*mm,52*mm,24*mm,46*mm,22*mm,10*mm])
            fts = [('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
                   ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),7.5),
                   ('ALIGN',(0,0),(-1,-1),'LEFT'), ('TOPPADDING',(0,0),(-1,-1),3), ('BOTTOMPADDING',(0,0),(-1,-1),3),
                   ('LEFTPADDING',(0,0),(-1,-1),4), ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
                   ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY)]
            for i, row in enumerate(fd[1:], 1):
                c = SEV_C.get(row[0], GRAY)
                fts += [('TEXTCOLOR',(0,i),(0,i),c), ('FONTNAME',(0,i),(0,i),'Helvetica-Bold')]
            ft.setStyle(TableStyle(fts))
            story.append(ft)
        else:
            story.append(Paragraph('No critical or high findings in the selected period.', sBody))
        story.append(Spacer(1, 7*mm))

    # Trends section
    if report_type == 'trends':
        story.append(Paragraph('ALERT VOLUME BY DAY', sH2))
        conn = sqlite3.connect(DB_PATH)
        rows = conn.execute(
            "SELECT date(last_seen) as d, severity, count(*) as c FROM alerts "
            "WHERE last_seen >= datetime('now', '-90 days') GROUP BY d, severity ORDER BY d DESC LIMIT 200"
        ).fetchall()
        conn.close()
        if rows:
            td = [['Date','Critical','High','Medium','Low']]
            by_day = {}
            for d, sev, cnt in rows:
                if d not in by_day: by_day[d] = {}
                by_day[d][sev] = cnt
            for d in sorted(by_day.keys(), reverse=True)[:30]:
                td.append([d, str(by_day[d].get('CRITICAL',0)), str(by_day[d].get('HIGH',0)),
                            str(by_day[d].get('MEDIUM',0)), str(by_day[d].get('LOW',0))])
            tt = Table(td, colWidths=[35*mm,28*mm,28*mm,28*mm,28*mm])
            tt.setStyle(TableStyle([
                ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
                ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),8.5),
                ('ALIGN',(1,0),(-1,-1),'CENTER'), ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
                ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY),
                ('TOPPADDING',(0,0),(-1,-1),4), ('BOTTOMPADDING',(0,0),(-1,-1),4),
            ]))
            story.append(tt)
        story.append(Spacer(1, 7*mm))

    # Compliance section
    if report_type == 'compliance':
        story.append(Paragraph('COMPLIANCE ASSESSMENT', sH2))
        pci_kw = ['credit card','visa','mastercard','cvv','iban','bank account']
        pii_kw = ['ssn','social security','email','phone','passport','driver']
        pci = [a for a in alerts if any(k in a['pattern_name'].lower() for k in pci_kw)]
        pii = [a for a in alerts if any(k in a['pattern_name'].lower() for k in pii_kw)]
        cd = [['Framework','Findings','Assessment'],
              ['PCI-DSS (Payment Card Data)', str(len(pci)), 'AT RISK' if pci else 'CLEAN'],
              ['PII (Personal Identifiable Info)', str(len(pii)), 'AT RISK' if pii else 'CLEAN']]
        ct = Table(cd, colWidths=[90*mm,30*mm,50*mm])
        ct.setStyle(TableStyle([
            ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
            ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),9),
            ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
            ('TEXTCOLOR',(2,1),(2,1),SEV_C['CRITICAL'] if pci else SEV_C['LOW']),
            ('TEXTCOLOR',(2,2),(2,2),SEV_C['CRITICAL'] if pii else SEV_C['LOW']),
            ('FONTNAME',(2,1),(2,-1),'Helvetica-Bold'),
            ('ALIGN',(1,0),(-1,-1),'CENTER'), ('TOPPADDING',(0,0),(-1,-1),6), ('BOTTOMPADDING',(0,0),(-1,-1),6),
            ('LEFTPADDING',(0,0),(0,-1),6), ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY),
        ]))
        story.append(ct)
        story.append(Spacer(1, 7*mm))

    # Source breakdown
    if stats['by_source']:
        story.append(Paragraph('ALERTS BY DATA SOURCE', sH2))
        srd = [['Source','Count','% of Total']]
        for src, cnt in sorted(stats['by_source'].items(), key=lambda x: -x[1]):
            pct = round(cnt/stats['total']*100,1) if stats['total'] else 0
            srd.append([src, str(cnt), f"{pct}%"])
        srt = Table(srd, colWidths=[80*mm,40*mm,40*mm])
        srt.setStyle(TableStyle([
            ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
            ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),9),
            ('ALIGN',(1,0),(-1,-1),'CENTER'), ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
            ('TOPPADDING',(0,0),(-1,-1),5), ('BOTTOMPADDING',(0,0),(-1,-1),5),
            ('LEFTPADDING',(0,0),(0,-1),6), ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY),
        ]))
        story.append(srt)

    # AI Analysis section
    if ai_analysis:
        story.append(Spacer(1, 7*mm))
        ai_hdr = Table([[Paragraph('<b>AI-POWERED SECURITY ANALYSIS</b>',
                          ParagraphStyle('AIH', parent=S['Normal'], fontSize=11, textColor=HexColor('#a855f7'),
                                         fontName='Helvetica-Bold'))]], colWidths=['*'])
        ai_hdr.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),HexColor('#1a0a2e')),
                                     ('TOPPADDING',(0,0),(-1,-1),8), ('BOTTOMPADDING',(0,0),(-1,-1),8),
                                     ('LEFTPADDING',(0,0),(-1,-1),14),
                                     ('LINEBELOW',(0,0),(-1,-1),1.5,HexColor('#a855f7'))]))
        story.append(ai_hdr)
        story.append(Spacer(1, 4*mm))
        sAI = ParagraphStyle('AI', parent=S['Normal'], fontSize=8.5, textColor=HexColor('#374151'),
                              spaceAfter=2, leading=13)
        sAIH = ParagraphStyle('AIH2', parent=S['Normal'], fontSize=9.5, textColor=HexColor('#a855f7'),
                               fontName='Helvetica-Bold', spaceBefore=5, spaceAfter=2)
        for line in ai_analysis.split('\n'):
            stripped = line.strip()
            if not stripped:
                story.append(Spacer(1, 2*mm))
            elif stripped.startswith('## '):
                story.append(Paragraph(stripped[3:], sAIH))
            elif stripped.startswith('# '):
                story.append(Paragraph(stripped[2:], sAIH))
            elif stripped.startswith('- ') or stripped.startswith('* '):
                story.append(Paragraph(f"• {stripped[2:]}", sAI))
            else:
                # Strip inline **bold** markers for PDF
                clean = stripped.replace('**', '')
                story.append(Paragraph(clean, sAI))
        story.append(Spacer(1, 4*mm))
        story.append(Paragraph('Analysis generated by Ollama AI · Not a substitute for professional security review',
                                ParagraphStyle('AIFoot', parent=S['Normal'], fontSize=7,
                                               textColor=HexColor('#9ca3af'), fontName='Helvetica-Oblique')))

    # Footer
    story.append(Spacer(1, 8*mm))
    story.append(HRFlowable(width='100%', thickness=0.5, color=LGRAY))
    story.append(Spacer(1, 3*mm))
    story.append(Paragraph(
        f"Generated by Poirot DSPM · {datetime.now().strftime('%Y-%m-%d %H:%M UTC')} · CONFIDENTIAL",
        sFoot))
    doc.build(story)
    return filepath, report_id


def _generate_excel_report(report_type, alerts, stats, title, date_range, ai_analysis=None):
    if not OPENPYXL_AVAILABLE:
        raise RuntimeError("openpyxl not installed. Run: pip install openpyxl")
    report_id = str(uuid.uuid4())
    filepath   = os.path.join(REPORTS_DIR, f"{report_id}.xlsx")
    wb = openpyxl.Workbook()

    DARK_F = PatternFill(start_color="0A0F1E", end_color="0A0F1E", fill_type="solid")
    NAVY_F = PatternFill(start_color="0D1B2A", end_color="0D1B2A", fill_type="solid")
    ALT_F  = PatternFill(start_color="F9FAFB", end_color="F9FAFB", fill_type="solid")
    SEV_F  = {'CRITICAL': PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid"),
               'HIGH':    PatternFill(start_color="FFEDD5", end_color="FFEDD5", fill_type="solid"),
               'MEDIUM':  PatternFill(start_color="FEF9C3", end_color="FEF9C3", fill_type="solid"),
               'LOW':     PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")}
    thin  = Border(left=Side(style='thin',color='E5E7EB'), right=Side(style='thin',color='E5E7EB'),
                   top=Side(style='thin',color='E5E7EB'), bottom=Side(style='thin',color='E5E7EB'))

    # Sheet 1: Summary
    ws = wb.active
    ws.title = "Summary"
    ws.merge_cells('A1:G1')
    ws['A1'] = f"POIROT DSPM — {title}"
    ws['A1'].font = Font(bold=True, color='00F0FF', size=14)
    ws['A1'].fill = DARK_F
    ws['A1'].alignment = Alignment(horizontal='center', vertical='center')
    ws.row_dimensions[1].height = 32

    ws.merge_cells('A2:G2')
    ws['A2'] = f"Period: {date_range.upper()}  |  Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    ws['A2'].font = Font(color='6B7280', size=9)
    ws['A2'].fill = DARK_F
    ws['A2'].alignment = Alignment(horizontal='center')

    hdr_data = [('METRIC','VALUE'), ('Total Alerts', stats['total']),
                ('Critical', stats['by_severity'].get('CRITICAL',0)),
                ('High',     stats['by_severity'].get('HIGH',0)),
                ('Medium',   stats['by_severity'].get('MEDIUM',0)),
                ('Low',      stats['by_severity'].get('LOW',0)),
                ('Remediation Rate', f"{stats['remediation_rate']}%")]
    for i, (label, value) in enumerate(hdr_data, 4):
        ws[f'A{i}'] = label
        ws[f'B{i}'] = value
        if i == 4:
            ws[f'A{i}'].font = Font(bold=True, color='00F0FF')
            ws[f'B{i}'].font = Font(bold=True, color='00F0FF')
            ws[f'A{i}'].fill = NAVY_F
            ws[f'B{i}'].fill = NAVY_F
        else:
            ws[f'A{i}'].font = Font(size=10)
            ws[f'B{i}'].font = Font(bold=True, size=12)
            if i % 2 == 0:
                ws[f'A{i}'].fill = ALT_F
                ws[f'B{i}'].fill = ALT_F

    r = 12
    ws[f'A{r}'] = 'SOURCE'; ws[f'B{r}'] = 'COUNT'
    ws[f'A{r}'].font = Font(bold=True, color='00F0FF'); ws[f'B{r}'].font = Font(bold=True, color='00F0FF')
    ws[f'A{r}'].fill = NAVY_F; ws[f'B{r}'].fill = NAVY_F
    for src, cnt in sorted(stats['by_source'].items(), key=lambda x: -x[1]):
        r += 1
        ws[f'A{r}'] = src; ws[f'B{r}'] = cnt
    ws.column_dimensions['A'].width = 30
    ws.column_dimensions['B'].width = 16

    # Sheet 2: Alerts
    ws2 = wb.create_sheet("Alerts")
    hdrs = ['Severity','Pattern','Data Source','Location','Status','First Seen','Last Seen','Count']
    for ci, h in enumerate(hdrs, 1):
        c = ws2.cell(row=1, column=ci, value=h)
        c.font = Font(bold=True, color='00F0FF')
        c.fill = DARK_F
        c.alignment = Alignment(horizontal='center')
        c.border = thin
    for ri, a in enumerate(alerts, 2):
        row_vals = [a['severity'], a['pattern_name'], a['data_source'], a['location'],
                    a['status'], a['first_seen'], a['last_seen'], a.get('count',1)]
        sf = SEV_F.get(a['severity'])
        for ci, v in enumerate(row_vals, 1):
            c = ws2.cell(row=ri, column=ci, value=v)
            c.border = thin
            if ci == 1 and sf:
                c.fill = sf
                c.font = Font(bold=True)
            elif ri % 2 == 0:
                c.fill = ALT_F
    for ci, w in enumerate([12,35,20,35,15,20,20,8], 1):
        ws2.column_dimensions[get_column_letter(ci)].width = w
    ws2.freeze_panes = 'A2'
    ws2.auto_filter.ref = f"A1:H{len(alerts)+1}"

    # AI Analysis sheet
    if ai_analysis:
        ws3 = wb.create_sheet("AI Analysis")
        ws3.merge_cells('A1:C1')
        ws3['A1'] = "AI-POWERED SECURITY ANALYSIS"
        ws3['A1'].font = Font(bold=True, color='A855F7', size=13)
        ws3['A1'].fill = PatternFill(start_color="1A0A2E", end_color="1A0A2E", fill_type="solid")
        ws3['A1'].alignment = Alignment(horizontal='left', vertical='center')
        ws3.row_dimensions[1].height = 28

        ws3['A2'] = "Generated by Ollama AI"
        ws3['A2'].font = Font(italic=True, color='9CA3AF', size=8)
        ws3['A2'].fill = PatternFill(start_color="1A0A2E", end_color="1A0A2E", fill_type="solid")

        row = 4
        for line in ai_analysis.split('\n'):
            stripped = line.strip()
            if not stripped:
                row += 1
                continue
            c = ws3.cell(row=row, column=1, value=stripped.lstrip('#- *'))
            if stripped.startswith('## ') or stripped.startswith('# '):
                c.font = Font(bold=True, color='A855F7', size=11)
            elif stripped.startswith('- ') or stripped.startswith('* '):
                ws3.cell(row=row, column=1, value=f"  •  {stripped[2:]}")
                c.font = Font(size=10)
            else:
                c.font = Font(size=10)
            row += 1
        ws3.column_dimensions['A'].width = 80

    wb.save(filepath)
    return filepath, report_id


def _generate_json_report(report_type, alerts, stats, title, date_range, filters, ai_analysis=None):
    report_id = str(uuid.uuid4())
    filepath   = os.path.join(REPORTS_DIR, f"{report_id}.json")
    data = {
        'report': {'id': report_id, 'type': report_type, 'title': title,
                   'generated_at': datetime.now().isoformat(), 'period': date_range, 'filters': filters},
        'summary': stats,
        'alerts': alerts,
    }
    if ai_analysis:
        data['ai_analysis'] = {'content': ai_analysis, 'generated_by': 'Ollama'}
    with open(filepath, 'w') as f:
        json.dump(data, f, indent=2, default=str)
    return filepath, report_id


@app.route('/api/reports/generate', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def generate_report():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'JSON body required'}), 400
        report_type = data.get('type', 'executive')
        format_type = data.get('format', 'pdf')
        date_range  = data.get('dateRange', '30d')
        filters     = data.get('filters', {})
        ai_analysis = data.get('aiAnalysis') or None   # optional AI text
        if report_type not in REPORT_TITLES:
            return jsonify({'error': f'Unknown report type: {report_type}'}), 400
        if format_type not in ('pdf', 'excel', 'json'):
            return jsonify({'error': f'Unknown format: {format_type}'}), 400
        title   = REPORT_TITLES[report_type]
        alerts  = _get_alerts_for_report(date_range, filters)
        stats   = _get_stats_for_report(alerts)
        if format_type == 'pdf':
            filepath, report_id = _generate_pdf_report(report_type, alerts, stats, title, date_range, ai_analysis)
        elif format_type == 'excel':
            filepath, report_id = _generate_excel_report(report_type, alerts, stats, title, date_range, ai_analysis)
        else:
            filepath, report_id = _generate_json_report(report_type, alerts, stats, title, date_range, filters, ai_analysis)
        file_size = os.path.getsize(filepath)
        conn = sqlite3.connect(DB_PATH)
        conn.execute(
            'INSERT INTO reports (id,type,format,title,status,file_path,file_size,date_range,filters) VALUES (?,?,?,?,?,?,?,?,?)',
            (report_id, report_type, format_type, title, 'completed', filepath, file_size, date_range, json.dumps(filters))
        )
        conn.commit()
        conn.close()
        return jsonify({'message': 'Report generated successfully', 'report_id': report_id,
                        'download_url': f'/api/reports/{report_id}/download?format={format_type}',
                        'file_size': file_size})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/reports', methods=['GET'])
@require_auth
def list_reports():
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        rows = conn.execute('SELECT * FROM reports ORDER BY created_at DESC LIMIT 100').fetchall()
        conn.close()
        reports = []
        for row in rows:
            r = dict(row)
            r['filters']      = json.loads(r.get('filters') or '{}')
            r['download_url'] = f"/api/reports/{r['id']}/download?format={r['format']}"
            reports.append(r)
        return jsonify({'reports': reports})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/reports/<report_id>/download', methods=['GET'])
@require_auth
def download_report(report_id):
    from flask import send_file as _send_file
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        row = conn.execute('SELECT * FROM reports WHERE id = ?', (report_id,)).fetchone()
        conn.close()
        if not row:
            return jsonify({'error': 'Report not found'}), 404
        fp = row['file_path']
        if not fp or not os.path.exists(fp):
            return jsonify({'error': 'Report file not found on disk'}), 404
        mime_map = {'pdf': 'application/pdf',
                    'excel': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    'json': 'application/json'}
        ext_map  = {'pdf': 'pdf', 'excel': 'xlsx', 'json': 'json'}
        fmt  = row['format']
        name = f"poirot_{row['type']}_{datetime.now().strftime('%Y%m%d')}.{ext_map.get(fmt,'bin')}"
        return _send_file(fp, mimetype=mime_map.get(fmt,'application/octet-stream'),
                          as_attachment=True, download_name=name)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/reports/<report_id>', methods=['DELETE'])
@limiter.limit("30 per minute")
@require_role('admin')
def delete_report(report_id):
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        row = conn.execute('SELECT * FROM reports WHERE id = ?', (report_id,)).fetchone()
        if row and row['file_path'] and os.path.exists(row['file_path']):
            os.remove(row['file_path'])
        conn.execute('DELETE FROM reports WHERE id = ?', (report_id,))
        conn.commit()
        conn.close()
        return jsonify({'message': 'Report deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/reports/analyze', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def analyze_report():
    """Generate AI security analysis using configured AI provider (Ollama or OpenRouter)."""
    import time as _time
    try:
        data = request.get_json() or {}

        # Build prompt
        stats   = data.get('stats', {})
        alerts  = data.get('alerts', [])
        dr      = data.get('dateRange', 'unknown')
        rtype   = data.get('type', 'executive')

        # Aggregate top patterns from alert list
        patterns: dict = {}
        for a in alerts[:20]:
            pname = a.get('pattern_name', 'Unknown')
            patterns[pname] = patterns.get(pname, 0) + a.get('count', 1)
        top_patterns = sorted(patterns.items(), key=lambda x: x[1], reverse=True)[:5]
        top_str = ', '.join(f"{p[0]} ({p[1]})" for p in top_patterns) or 'None detected'

        # Per-type system persona + tailored output structure
        type_prompts = {
            'executive': {
                'persona': (
                    "You are a Chief Information Security Officer (CISO) preparing a concise briefing "
                    "for the Board of Directors and C-suite. Your language is business-focused: avoid "
                    "technical jargon, translate risk into business impact (revenue, reputation, regulatory "
                    "fines), and keep recommendations strategic and budget-aware."
                ),
                'sections': (
                    "1. **Business Risk Summary** (2-3 sentences)\n"
                    "   - Overall risk posture and the single most critical exposure\n\n"
                    "2. **Top 3 Business Impacts**\n"
                    "   - What could go wrong if unaddressed (regulatory, financial, reputational)\n\n"
                    "3. **Risk Rating**: CRITICAL / HIGH / MEDIUM / LOW — one-sentence justification\n\n"
                    "4. **Strategic Recommendations** (3 bullet points)\n"
                    "   - Executive-level actions, ownership, and expected outcomes"
                ),
            },
            'alerts': {
                'persona': (
                    "You are a Senior Security Analyst (SOC Tier 2/3) performing operational triage. "
                    "Your audience is the security operations team. Be technical, precise, and focus on "
                    "which alerts need immediate attention, likely false-positive patterns, and the most "
                    "efficient remediation order."
                ),
                'sections': (
                    "1. **Triage Summary** (2-3 sentences)\n"
                    "   - Alert volume, noise vs. signal assessment\n\n"
                    "2. **Priority Findings** (top 5 bullet points)\n"
                    "   - Pattern name, source, why it matters, confidence level\n\n"
                    "3. **Noise / False Positive Candidates**\n"
                    "   - Patterns likely to be benign based on context\n\n"
                    "4. **Immediate Actions** (3 steps)\n"
                    "   - Specific, technical steps for the SOC team to take right now"
                ),
            },
            'trends': {
                'persona': (
                    "You are a Data Security Threat Intelligence Analyst. Your audience is the security "
                    "architecture team. Focus on temporal patterns, emerging threats, anomalies compared "
                    "to expected baselines, and predictive insights about where risk is growing."
                ),
                'sections': (
                    "1. **Trend Overview** (2-3 sentences)\n"
                    "   - Direction of risk: improving, stable, or deteriorating\n\n"
                    "2. **Notable Patterns & Anomalies** (3-5 bullet points)\n"
                    "   - Spikes, new patterns, sources gaining/losing activity\n\n"
                    "3. **Trajectory Forecast**\n"
                    "   - Where this is heading if current trend continues\n\n"
                    "4. **Architectural Recommendations** (3 bullet points)\n"
                    "   - Long-term controls, detection improvements, monitoring gaps to close"
                ),
            },
            'compliance': {
                'persona': (
                    "You are a GRC (Governance, Risk & Compliance) specialist with deep expertise in "
                    "PCI-DSS v4, GDPR, HIPAA, and SOC 2. Your audience is the compliance and legal team. "
                    "Map findings to specific regulatory requirements, quantify exposure, and prioritize "
                    "by regulatory deadline and fine risk."
                ),
                'sections': (
                    "1. **Compliance Status Summary** (2-3 sentences)\n"
                    "   - Which regulations are at risk and overall compliance posture\n\n"
                    "2. **Regulatory Mapping** (bullet points)\n"
                    "   - For each critical finding: map to PCI-DSS requirement, GDPR article, or "
                    "HIPAA safeguard as applicable\n\n"
                    "3. **Exposure & Liability**\n"
                    "   - Potential fine ranges, breach notification obligations\n\n"
                    "4. **Remediation Roadmap** (3 prioritized steps)\n"
                    "   - Ordered by regulatory urgency, with suggested ownership (DPO, CISO, DevOps)"
                ),
            },
        }

        ptype   = type_prompts.get(rtype, type_prompts['executive'])
        persona = ptype['persona']
        sections = ptype['sections']

        prompt = f"""## DSPM SCAN DATA
- **Report Type**: {rtype.upper()}
- **Scan Period**: {dr}
- **Total Alerts**: {stats.get('total_alerts', 0)}
- **Severity Breakdown**:
  - Critical: {stats.get('critical', 0)}
  - High: {stats.get('high', 0)}
  - Medium: {stats.get('medium', 0)}
  - Low: {stats.get('low', 0)}
- **Data Sources**: {json.dumps(stats.get('by_source', {}), indent=2)}
- **Top Detected Patterns**: {top_str}

## YOUR ANALYSIS
Respond with the following sections in clean Markdown. Be professional, specific, and concise.

{sections}"""

        start = _time.time()

        ai_result = _call_ai(prompt, system_prompt=persona, temperature=0.7, max_tokens=600, timeout=120)
        duration = int((_time.time() - start) * 1000)

        return jsonify({
            'analysis':          ai_result['text'],
            'model':             ai_result['model'],
            'provider':          _get_ai_provider(),
            'duration_ms':       duration,
            'prompt_tokens':     ai_result['prompt_tokens'],
            'completion_tokens': ai_result['completion_tokens'],
        })

    except requests.exceptions.ConnectionError:
        provider = _get_ai_provider()
        if provider == 'openrouter':
            return jsonify({'error': 'Cannot connect to OpenRouter', 'message': 'Check your internet connection.'}), 503
        return jsonify({
            'error':   'Cannot connect to Ollama',
            'message': f"Make sure Ollama is running. Configured URL: {_env_get('OLLAMA_URL') or 'http://host.docker.internal:11434'}",
        }), 503
    except requests.exceptions.Timeout:
        return jsonify({'error': f'{_get_ai_provider()} timed out', 'message': 'The model took too long to respond (>120s).'}), 504
    except RuntimeError as e:
        return jsonify({'error': str(e)}), 400
    except Exception as e:
        return jsonify({'error': 'Analysis failed', 'message': str(e)}), 500


# Initialize DB tables and scheduler on app startup
_init_db_tables()
_init_scheduler()


if __name__ == '__main__':
    # Crear directorio de datos si no existe
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

    # Iniciar con gunicorn en producción, flask dev en desarrollo
    debug_mode = os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'

    if debug_mode:
        app.run(host='0.0.0.0', port=5000, debug=True)  # opt-in FLASK_DEBUG=true only; binds inside the container  # nosec B201 B104
    else:
        # Gunicorn se encargará en producción
        app.run(host='0.0.0.0', port=5000, debug=False)  # container listens on all interfaces behind nginx  # nosec B104
