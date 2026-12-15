"""ai endpoints (split from api.py)."""
import requests
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
from core import _env_get, _env_set, _env_set_bool, _format_severity_filter, _parse_severity_filter, limiter
from auth_middleware import require_auth, require_role

bp = Blueprint("ai", __name__)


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


@bp.route('/api/ollama/models', methods=['POST'])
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


@bp.route('/api/ollama/test', methods=['POST'])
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


@bp.route('/api/config/ollama', methods=['GET'])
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


@bp.route('/api/config/ollama', methods=['PUT'])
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

@bp.route('/api/ai/status', methods=['GET'])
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


@bp.route('/api/ai/config', methods=['POST'])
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


@bp.route('/api/openrouter/test', methods=['POST'])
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
