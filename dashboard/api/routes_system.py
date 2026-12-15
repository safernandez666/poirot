"""system endpoints (split from api.py)."""
import yaml
import requests
import os
from datetime import datetime
from flask import jsonify
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
import routes_scanner
from core import DB_PATH, _API_START_TIME, _get_sources_from_env, _insecure_defaults, _is_thehive_enabled, get_db_connection, limiter
from auth_middleware import require_auth

bp = Blueprint("system", __name__)


@bp.route('/api/health', methods=['GET'])
def health_check():
    """Endpoint de health check"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.now().isoformat(),
        'db_available': os.path.exists(DB_PATH)
    })


@bp.route('/api/auth/debug', methods=['GET'])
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


@bp.route('/api/system/info', methods=['GET'])
@require_auth
def system_info():
    """System info: build, uptime, DB stats, containers."""
    build_commit = os.environ.get('BUILD_COMMIT', 'dev')
    scanner_mode = 'local' if routes_scanner._USE_LOCAL_SCANNER else 'service'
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
    if not routes_scanner._USE_LOCAL_SCANNER and routes_scanner._SCANNER_SERVICE_URL:
        try:
            health = requests.get(f'{routes_scanner._SCANNER_SERVICE_URL}/health', timeout=3).json()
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


@bp.route('/api/dashboard/overview', methods=['GET'])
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


@bp.route('/api/stats', methods=['GET'])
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


# ==========================================
# FEATURE FLAGS
# ==========================================

@bp.route('/api/config/features', methods=['GET'])
@require_auth
def get_features():
    """Retorna feature flags para el frontend"""
    return jsonify({'thehive_enabled': _is_thehive_enabled()})
