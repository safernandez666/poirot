"""patterns endpoints (split from api.py)."""
import json
import re
import requests
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from safe_regex import sandboxed_finditer, validate_regex
from flask import Blueprint, current_app
from core import FINGERPRINT_PATH, SEVERITY_MAP, get_db_connection, limiter, read_yaml, write_yaml
from auth_middleware import require_auth, require_role
from routes_ai import _call_ai, _get_ai_provider

bp = Blueprint("patterns", __name__)


@bp.route('/api/patterns', methods=['GET'])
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


@bp.route('/api/patterns/generate-regex', methods=['POST'])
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
            current_app.logger.warning(f'[generate-regex] First attempt parse failed, raw: {response_text[:300]}')
            retry_prompt = prompt + '\n\nIMPORTANT: You MUST respond with ONLY a JSON object. No markdown, no explanation, no code blocks. Just the raw JSON.'
            try:
                retry_result = _call_ai(retry_prompt, temperature=0.0, max_tokens=500, timeout=30)
                retry_text = retry_result['text']
                if retry_text and retry_text.strip():
                    parsed = _parse_ai_json(retry_text)
                    if parsed and 'regex' in parsed:
                        response_text = retry_text
                    else:
                        current_app.logger.warning(f'[generate-regex] Retry parse also failed, raw: {retry_text[:300]}')
            except Exception as retry_err:
                current_app.logger.warning(f'[generate-regex] Retry call failed: {retry_err}')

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


@bp.route('/api/patterns/test-regex', methods=['POST'])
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


@bp.route('/api/config/patterns', methods=['GET'])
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

@bp.route('/api/config/patterns', methods=['POST'])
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


@bp.route('/api/config/patterns/<name>', methods=['PUT'])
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


@bp.route('/api/config/patterns/<name>', methods=['DELETE'])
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


@bp.route('/api/validate-regex', methods=['POST'])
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
