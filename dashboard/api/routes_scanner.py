"""Scanner endpoints and scan state (split from api.py)."""
import sqlite3
import json
import signal
import subprocess
import threading
import time
import uuid
import secrets
import requests
import os
import sys
from datetime import datetime
from flask import jsonify, request, Response
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
from core import CONNECTION_PATH, DB_PATH, ENV_PATH, get_db_connection, limiter, read_yaml, scheduler
from auth_middleware import require_auth, require_role

bp = Blueprint("scanner", __name__)


# Scan cooldown: track last scan completion time
_last_scan_finished_at = 0.0  # epoch timestamp
_SCAN_COOLDOWN_SECONDS = 15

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


def _scanner_available():
    return _USE_LOCAL_SCANNER or bool(_SCANNER_SERVICE_URL)


print(f"[scanner] mode={'local' if _USE_LOCAL_SCANNER else 'service'}"
      f" (SCANNER_MODE={os.environ.get('SCANNER_MODE', 'auto')}, service_url={_SCANNER_SERVICE_URL or '-'})")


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


@bp.route('/api/scanner/run', methods=['POST'])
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


@bp.route('/api/scanner/stop', methods=['POST'])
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


@bp.route('/api/scanner/status', methods=['GET'])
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


@bp.route('/api/scanner/stream-ticket', methods=['POST'])
@limiter.limit("30 per minute")
@require_auth
def scanner_stream_ticket():
    """Exchange the caller's credentials for a short-lived SSE ticket."""
    data = request.get_json(silent=True) or {}
    scan_id = str(data.get('scan_id') or '').strip()
    if not scan_id:
        return jsonify({'error': 'scan_id is required'}), 400
    return jsonify({'ticket': _issue_stream_ticket(scan_id), 'expires_in': _STREAM_TICKET_TTL})


@bp.route('/api/scanner/stream', methods=['GET'])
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


@bp.route('/api/scanner/history', methods=['GET'])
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


@bp.route('/api/scanner/history/<scan_id>', methods=['DELETE'])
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


@bp.route('/api/scanner/history/<scan_id>', methods=['GET'])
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

@bp.route('/api/scans/snapshots', methods=['GET'])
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


@bp.route('/api/scans/snapshots/<scan_id>', methods=['GET'])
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


@bp.route('/api/scans/compare', methods=['GET'])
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
