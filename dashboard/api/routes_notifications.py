"""notifications endpoints (split from api.py)."""
import json
import requests
import os
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from secret_masking import mask_secrets, merge_secrets
from flask import Blueprint
from core import _env_get, _env_set, _env_set_bool, _format_severity_filter, _get_thehive_config, _is_thehive_enabled, _parse_severity_filter, limiter
from auth_middleware import require_auth, require_role
from routes_thehive import thehive_headers

bp = Blueprint("notifications", __name__)


# ==========================================
# NOTIFICATIONS STATUS ENDPOINT
# ==========================================

@bp.route('/api/notifications/status', methods=['GET'])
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


@bp.route('/api/config/notifications', methods=['GET'])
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


@bp.route('/api/config/notifications/<channel>', methods=['PUT'])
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


@bp.route('/api/config/notifications/<channel>/test', methods=['POST'])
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
