"""API in SCANNER_MODE=service against the real scanner service (fake scanner)."""
import threading
import time

import pytest

pytestmark = pytest.mark.api

FAKE_SCANNER = r'''
import os, signal, sys, time
stop = {"v": False}
signal.signal(signal.SIGTERM, lambda *a: stop.__setitem__("v", True))
print('EVENT:{"type": "start"}', flush=True)
for i in range(int(os.environ.get("FAKE_STEPS", "2"))):
    if stop["v"]:
        print("stopping", flush=True)
        print('EVENT:{"type": "done", "status": "stopped"}', flush=True)
        sys.exit(0)
    print(f"scanning {i}", flush=True)
    time.sleep(float(os.environ.get("FAKE_SLEEP", "0")))
print('EVENT:{"type": "done", "status": "completed"}', flush=True)
'''


@pytest.fixture
def service_mode(scanner_mod, monkeypatch, tmp_path):
    import scanner_service
    (tmp_path / "run_hawk_scanner.py").write_text(FAKE_SCANNER)
    monkeypatch.setattr(scanner_service, "HERE", str(tmp_path))
    monkeypatch.setattr(scanner_service, "_proc", None)
    server = scanner_service.ThreadingHTTPServer(("127.0.0.1", 0), scanner_service.Handler)
    server.token = "svc-token"
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("SCANNER_API_TOKEN", "svc-token")
    monkeypatch.setattr(scanner_mod, "_USE_LOCAL_SCANNER", False)
    monkeypatch.setattr(scanner_mod, "_SCANNER_SERVICE_URL", f"http://127.0.0.1:{server.server_address[1]}")
    monkeypatch.setattr(scanner_mod, "_last_scan_finished_at", 0)
    yield scanner_mod
    scanner_service._stop_running()
    server.shutdown()


def _wait_done(as_role, timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        status = as_role("viewer").get("/api/scanner/status").get_json()
        if not status["running"]:
            return status
        time.sleep(0.2)
    raise AssertionError("scan did not finish")


def test_scan_runs_through_service(service_mode, as_role):
    r = as_role("analyst").post("/api/scanner/run", json={})
    assert r.status_code == 200, r.get_json()
    scan_id = r.get_json()["scan_id"]
    status = _wait_done(as_role)
    assert status["result"]["status"] == "completed", status
    assert "scanning 1" in "\n".join(service_mode._scan_state["logs"])
    assert [e["type"] for e in service_mode._scan_events[scan_id]] == ["start", "done"]
    info = as_role("viewer").get("/api/system/info").get_json()
    assert info["scanner_mode"] == "service"
    assert info["containers"][0]["status"] == "up"


def test_stop_button_stops_the_scan(service_mode, as_role, monkeypatch):
    monkeypatch.setenv("FAKE_STEPS", "400")   # reaches the scanner via the request env
    monkeypatch.setenv("FAKE_SLEEP", "0.05")
    with open(service_mode.ENV_PATH, "a") as f:
        f.write("FAKE_STEPS=400\nFAKE_SLEEP=0.05\n")
    try:
        r = as_role("analyst").post("/api/scanner/run", json={})
        assert r.status_code == 200, r.get_json()
        time.sleep(1)
        assert as_role("analyst").post("/api/scanner/stop").get_json()["status"] == "stopping"
        status = _wait_done(as_role, timeout=10)
        assert status["result"]["status"] == "stopped", status
        assert "stopping" in service_mode._scan_state["logs"]
    finally:
        with open(service_mode.ENV_PATH) as f:
            lines = [ln for ln in f if not ln.startswith("FAKE_")]
        with open(service_mode.ENV_PATH, "w") as f:
            f.writelines(lines)


def test_unreachable_service_fails_the_scan_cleanly(service_mode, as_role, monkeypatch):
    monkeypatch.setattr(service_mode, "_SCANNER_SERVICE_URL", "http://127.0.0.1:9")
    r = as_role("analyst").post("/api/scanner/run", json={})
    assert r.status_code == 200
    status = _wait_done(as_role)
    assert status["result"]["status"] == "error", status
