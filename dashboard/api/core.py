"""Shared configuration, helpers and state for the API (split from api.py)."""
import sqlite3
import json
import re
import yaml
import os
from datetime import datetime
from dotenv import load_dotenv
from env_file import env_set, env_unset
import shared_path  # noqa: F401  (must precede the shared-module imports)
from db_schema import ensure_alerts_schema
from apscheduler.schedulers.background import BackgroundScheduler
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

# Load .env file if it exists
ENV_PATH = os.environ.get('POIROT_ENV_PATH', '/app/.env')
load_dotenv(ENV_PATH, override=False)

# Reads its config from the environment at import: after load_dotenv.

_API_START_TIME = datetime.now()

# Bound to the app in api.py (limiter.init_app); defined here so blueprints
# can decorate routes at import time.
limiter = Limiter(
    get_remote_address,
    storage_uri="memory://",
    default_limits=["200/minute"],
)

# Started in api.py.
scheduler = BackgroundScheduler()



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
        # The replacement is a function so re.sub inserts the YAML literally:
        # as a string, backslash escapes in values (\n inside a JSON key, a
        # password like p\ss) were interpreted and corrupted the file.
        new_content = _re.sub(
            r'^sources:.*?(?=^\S|\Z)',
            lambda _m: sources_yaml + '\n',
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
