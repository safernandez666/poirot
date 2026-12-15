"""sources endpoints (split from api.py)."""
import json
import socket
import requests
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from secret_masking import mask_secrets, merge_secrets, contains_mask
from flask import Blueprint
from core import CONNECTION_PATH, _build_connection_yml, _env_delete, _env_get, _env_set, _get_sources_from_env, _source_env_key, limiter, read_yaml
from auth_middleware import require_auth, require_role

bp = Blueprint("sources", __name__)


@bp.route('/api/config/sources', methods=['GET'])
@require_auth
def get_config_sources():
    """List configured sources from SOURCE_* env vars (.env is the single source of truth)"""
    try:
        result = mask_secrets(_get_sources_from_env())
        return jsonify({'sources': result, 'total': len(result)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/config/sources', methods=['POST'])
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
            'onedrive': ['client_id', 'client_secret', 'tenant_id'],
            'kafka': ['bootstrap_servers', 'topics'],
            'oracle': ['host', 'user', 'password'],
            'mssql': ['host', 'user', 'password', 'database'],
        }
        if source_type in required:
            missing = [f for f in required[source_type] if not source_config.get(f)]
            if missing:
                return jsonify({'error': f'Missing required fields: {", ".join(missing)}'}), 400
        # One of several alternatives is required
        alternatives = {
            # service-account / authorized-user JSON, pasted or as a file path
            'gdrive': ('credentials_json', 'credentials_file'),
            # delegated (refresh_token) or app-only for a user / a drive
            'onedrive': ('refresh_token', 'user_id', 'drive_id'),
        }
        if source_type in alternatives and not any(source_config.get(f) for f in alternatives[source_type]):
            return jsonify({'error': f'One of these fields is required: {", ".join(alternatives[source_type])}'}), 400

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


@bp.route('/api/config/sources/<source_type>/<name>', methods=['PUT'])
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


@bp.route('/api/config/sources/<source_type>/<name>', methods=['DELETE'])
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


@bp.route('/api/config/sources/health', methods=['GET'])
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
# LEGACY CONNECTION.YML ENDPOINTS (Read-only fallback)
# ==========================================

@bp.route('/api/config/connection', methods=['GET'])
@require_role('admin')
def get_connection_config():
    """Read connection.yml (for debugging). Secrets are masked."""
    try:
        config = read_yaml(CONNECTION_PATH)
        return jsonify(mask_secrets(config))
    except Exception as e:
        return jsonify({'error': str(e)}), 500
