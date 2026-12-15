"""scheduler endpoints (split from api.py)."""
import uuid
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
import routes_scanner
from core import CONNECTION_PATH, limiter, read_yaml, scheduler, write_yaml
from auth_middleware import require_auth, require_role
from routes_scanner import _scanner_available, _start_scan

bp = Blueprint("scheduler", __name__)


# ==========================================
# SCHEDULER JOBS ENDPOINTS (Multi-job support)
# ==========================================


def _run_scheduled_scan_with_sources(sources=None):
    """Wrapper to run scan with specific sources (used by APScheduler jobs)."""
    if not _scanner_available():
        print("[scheduler] No scanner available (no scanner service, no local scanner)")
        return
    with routes_scanner._scan_lock:
        if routes_scanner._scan_state['running']:
            print("[scheduler] Scan already running, skipping")
            return
    scan_id = _start_scan(sources)
    source_msg = f"sources: {sources}" if sources else "all sources"
    print(f"[scheduler] Scan triggered ({source_msg}) scan_id={scan_id}")


@bp.route('/api/scheduler/jobs', methods=['GET'])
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


@bp.route('/api/scheduler/jobs', methods=['POST'])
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


@bp.route('/api/scheduler/jobs/<job_id>', methods=['DELETE'])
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


@bp.route('/api/scheduler/jobs/<job_id>', methods=['PUT'])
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
