"""alerts endpoints (split from api.py)."""
import io
import csv
import json
import requests
from flask import jsonify, request, Response
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
from core import _get_thehive_config, _is_thehive_enabled, get_db_connection, limiter
from auth_middleware import require_auth, require_role
from routes_thehive import thehive_headers

bp = Blueprint("alerts", __name__)


@bp.route('/api/alerts', methods=['GET'])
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


@bp.route('/api/alerts/<alert_hash>', methods=['GET'])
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


@bp.route('/api/alerts/<alert_hash>/status', methods=['PATCH'])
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


@bp.route('/api/alerts/bulk-status', methods=['PATCH'])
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


@bp.route('/api/timeline', methods=['GET'])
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
# ALERTS EXPORT ENDPOINTS
# ==========================================

@bp.route('/api/alerts/export', methods=['GET'])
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
