"""Scanner service (replaces docker exec) and its shared contract."""
import json
import os
import stat
import threading
import time
import urllib.error
import urllib.request

import pytest

import scanner_link
import scanner_service

pytestmark = pytest.mark.unit

FAKE_SCANNER = r'''
import json, os, signal, sys, time
stop = {"v": False}
signal.signal(signal.SIGTERM, lambda *a: stop.__setitem__("v", True))
print("args=" + json.dumps(sys.argv[1:]))
print("env=" + os.environ.get("SOURCE_MYSQL_POC", ""))
for i in range(int(os.environ.get("FAKE_STEPS", "3"))):
    if stop["v"]:
        print('EVENT:{"type": "done", "status": "stopped"}')
        sys.exit(0)
    print(f"step {i}", flush=True)
    time.sleep(float(os.environ.get("FAKE_SLEEP", "0")))
print('EVENT:{"type": "done", "status": "completed"}')
sys.exit(int(os.environ.get("FAKE_RC", "0")))
'''


# ── contract ────────────────────────────────────────────────────────────

def test_validate_args_accepts_known_flags_only():
    ok = ["--events", "--sources", "mysql,s3", "--scan-id", "abc", "--selected-sources", "{}"]
    assert scanner_link.validate_args(ok) == ok
    for bad in (["--config", "/etc/passwd"], ["--sources"], ["--sources", "--events"], "--events", [1]):
        with pytest.raises(ValueError):
            scanner_link.validate_args(bad)


def test_validate_env_rejects_loader_and_interpreter_overrides():
    assert scanner_link.validate_env({"SOURCE_MYSQL_X": "{}", "SMTP_PASSWORD": "p"})
    for bad in ({"LD_PRELOAD": "/x.so"}, {"PYTHONPATH": "/tmp"}, {"PATH": "/tmp"},
                {"bad-name": "x"}, {"OK": 1}, []):
        with pytest.raises(ValueError):
            scanner_link.validate_env(bad)


def test_token_env_wins_else_shared_0600_file(tmp_path, monkeypatch):
    monkeypatch.setenv("SCANNER_TOKEN_DIR", str(tmp_path))
    monkeypatch.delenv("SCANNER_API_TOKEN", raising=False)
    assert scanner_link.load_token() is None
    tok = scanner_link.load_token(create=True)
    assert len(tok) >= 40 and scanner_link.load_token() == tok
    assert stat.S_IMODE(os.stat(tmp_path / ".scanner_token").st_mode) == 0o600
    monkeypatch.setenv("SCANNER_API_TOKEN", "from-env")
    assert scanner_link.load_token() == "from-env"
    assert scanner_link.token_matches("from-env", "from-env")
    assert not scanner_link.token_matches("", "from-env") and not scanner_link.token_matches("x", "")


# ── live service ────────────────────────────────────────────────────────

@pytest.fixture
def service(tmp_path, monkeypatch):
    (tmp_path / "run_hawk_scanner.py").write_text(FAKE_SCANNER)
    monkeypatch.setattr(scanner_service, "HERE", str(tmp_path))
    monkeypatch.setattr(scanner_service, "_proc", None)
    server = scanner_service.ThreadingHTTPServer(("127.0.0.1", 0), scanner_service.Handler)
    server.token = "t0ken"
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    scanner_service._stop_running()
    server.shutdown()


def _post(url, body=None, token="t0ken"):
    req = urllib.request.Request(url, data=json.dumps(body or {}).encode(), method="POST",
                                 headers={"Authorization": f"Bearer {token}",
                                          "Content-Type": "application/json"})
    return urllib.request.urlopen(req, timeout=30)


def test_scan_streams_output_and_exit_code(service):
    body = {"args": ["--events", "--scan-id", "s1"],
            "env": {"SOURCE_MYSQL_POC": "cfg", "FAKE_RC": "3"}}
    lines = _post(f"{service}/scan", body).read().decode().splitlines()
    assert lines[0] == 'args=["--events", "--scan-id", "s1"]'
    assert lines[1] == "env=cfg"  # request env reaches the scanner
    assert "step 2" in lines
    assert lines[-1] == f"{scanner_link.EXIT_MARKER} 3"


def test_scan_requires_token_and_valid_request(service):
    for token in ("", "wrong"):
        with pytest.raises(urllib.error.HTTPError) as e:
            _post(f"{service}/scan", {"args": []}, token=token)
        assert e.value.code == 401
    with pytest.raises(urllib.error.HTTPError) as e:
        _post(f"{service}/scan", {"args": ["--config", "x"]})
    assert e.value.code == 400
    with pytest.raises(urllib.error.HTTPError) as e:
        _post(f"{service}/scan", {"args": [], "env": {"LD_PRELOAD": "/x.so"}})
    assert e.value.code == 400
    health = json.loads(urllib.request.urlopen(f"{service}/health", timeout=5).read())
    assert health == {"status": "ok", "running": False}


def test_stop_sends_sigterm_and_second_scan_is_rejected(service):
    resp = _post(f"{service}/scan", {"args": ["--events"],
                                      "env": {"FAKE_STEPS": "200", "FAKE_SLEEP": "0.05"}})
    first = resp.readline().decode()
    assert first.startswith("args=")
    with pytest.raises(urllib.error.HTTPError) as e:  # one scan at a time
        _post(f"{service}/scan", {"args": ["--events"]})
    assert e.value.code == 409
    assert json.loads(_post(f"{service}/stop").read()) == {"stopping": True}
    started = time.time()
    rest = resp.read().decode()
    assert '"status": "stopped"' in rest and rest.endswith(f"{scanner_link.EXIT_MARKER} 0\n")
    assert time.time() - started < 5
