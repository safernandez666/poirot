"""thehive endpoints (split from api.py)."""
import requests
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
from core import _get_thehive_config, _is_thehive_enabled, get_db_connection, limiter
from auth_middleware import require_auth, require_role

bp = Blueprint("thehive", __name__)


@bp.route('/api/thehive/cases/<case_id>/status', methods=['PATCH'])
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


# ==========================================
# THEHIVE PROXY ENDPOINTS
# ==========================================

def thehive_headers():
    _, api_key = _get_thehive_config()
    return {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}


@bp.route('/api/thehive/status', methods=['GET'])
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


@bp.route('/api/thehive/cases', methods=['GET'])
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


@bp.route('/api/thehive/cases/<case_id>', methods=['GET'])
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


@bp.route('/api/thehive/sync', methods=['POST'])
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
