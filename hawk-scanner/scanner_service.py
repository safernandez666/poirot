#!/usr/bin/env python3
"""Internal scan-control service for the scanner container.

Replaces `docker exec hawk-scanner ...` from the dashboard (which needed the
host Docker socket). Listens on the internal Docker network only (no port
is published) and requires the shared token from scanner_link.

  GET  /health  -> {"status": "ok", "running": bool}        (no auth)
  POST /scan    {"args": [...], "env": {...}}                 (token)
                -> streams the scanner's stdout line by line, then
                   "__POIROT_SCAN_EXIT__ <returncode>"; 409 if busy
  POST /stop    -> SIGTERM to the running scan (graceful "stopped";
                   SIGKILL after STOP_GRACE_SECONDS)          (token)
"""
import json
import os
import signal
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import scanner_link

HERE = os.path.dirname(os.path.abspath(__file__))
MAX_BODY = 1024 * 1024
STOP_GRACE_SECONDS = int(os.environ.get("SCANNER_STOP_GRACE_SECONDS", "60"))

_lock = threading.Lock()
_proc = None  # the running scan (one at a time)


def _stop_running():
    with _lock:
        proc = _proc
    if proc is None or proc.poll() is not None:
        return False
    proc.send_signal(signal.SIGTERM)

    def _escalate():
        try:
            proc.wait(timeout=STOP_GRACE_SECONDS)
        except subprocess.TimeoutExpired:
            proc.kill()
    threading.Thread(target=_escalate, daemon=True).start()
    return True


class Handler(BaseHTTPRequestHandler):
    server_version = "poirot-scanner"
    protocol_version = "HTTP/1.0"  # body is close-delimited (streamed scan output)

    def log_message(self, fmt, *args):
        if self.path == "/health":  # container healthcheck: don't flood the log
            return
        sys.stderr.write("[scanner-service] %s - %s\n" % (self.address_string(), fmt % args))

    def _json(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        presented = self.headers.get("Authorization", "")
        presented = presented[7:] if presented.startswith("Bearer ") else ""
        if scanner_link.token_matches(presented, self.server.token):
            return True
        self._json(401, {"error": "unauthorized"})
        return False

    def do_GET(self):
        if self.path == "/health":
            with _lock:
                running = _proc is not None and _proc.poll() is None
            return self._json(200, {"status": "ok", "running": running})
        self._json(404, {"error": "not_found"})

    def do_POST(self):
        if self.path not in ("/scan", "/stop"):
            return self._json(404, {"error": "not_found"})
        if not self._authorized():
            return None
        if self.path == "/stop":
            return self._json(200, {"stopping": _stop_running()})
        return self._scan()

    def _scan(self):
        global _proc
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY:
                raise ValueError("bad body size")
            req = json.loads(self.rfile.read(length))
            args = scanner_link.validate_args(req.get("args", []))
            env = scanner_link.validate_env(req.get("env", {}))
        except (ValueError, json.JSONDecodeError) as e:
            return self._json(400, {"error": str(e)})

        with _lock:
            if _proc is not None and _proc.poll() is None:
                return self._json(409, {"error": "scan already running"})
            _proc = subprocess.Popen(
                [sys.executable, "-u", os.path.join(HERE, "run_hawk_scanner.py"), *args],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                env={**os.environ, **env}, cwd=HERE,
            )
            proc = _proc

        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        try:
            for line in proc.stdout:
                self.wfile.write(line.encode("utf-8", "replace"))
                self.wfile.flush()
            proc.wait()
            self.wfile.write(f"{scanner_link.EXIT_MARKER} {proc.returncode}\n".encode())
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            # The API went away: don't leave an orphan scan running.
            _stop_running()
        return None


def main():
    token = scanner_link.load_token(create=True)
    port = int(os.environ.get("SCANNER_SERVICE_PORT", scanner_link.DEFAULT_PORT))
    # Internal Docker network only; the port is never published.
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)  # nosec B104
    server.token = token
    server.daemon_threads = True

    def _shutdown(signum, frame):
        _stop_running()
        threading.Thread(target=server.shutdown, daemon=True).start()
    signal.signal(signal.SIGTERM, _shutdown)

    print(f"[scanner-service] listening on :{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
