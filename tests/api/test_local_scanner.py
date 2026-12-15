"""SCANNER_MODE=local end to end: API -> real run_hawk_scanner subprocess -> events."""
import time

import pytest

pytestmark = pytest.mark.api


def test_scanner_mode_resolution(scanner_mod, monkeypatch, tmp_path):
    (tmp_path / "run_hawk_scanner.py").write_text("")
    monkeypatch.setattr(scanner_mod, "_SCANNER_LOCAL_DIR", str(tmp_path))
    svc = "http://hawk-scanner:8790"
    # (SCANNER_MODE, SCANNER_SERVICE_URL) -> local?
    for mode, url, expected in [("local", svc, True), ("service", svc, False),
                                ("auto", svc, False), ("auto", "", True),
                                ("docker", svc, False)]:  # removed mode -> service
        monkeypatch.setenv("SCANNER_MODE", mode)
        monkeypatch.setattr(scanner_mod, "_SCANNER_SERVICE_URL", url)
        assert scanner_mod._resolve_scanner_mode() is expected, (mode, url)
    monkeypatch.setattr(scanner_mod, "_SCANNER_LOCAL_DIR", str(tmp_path / "missing"))
    monkeypatch.setenv("SCANNER_MODE", "local")
    assert scanner_mod._resolve_scanner_mode() is False


def test_local_scan_runs_real_scanner_end_to_end(scanner_mod, as_role):
    assert scanner_mod._USE_LOCAL_SCANNER
    admin = as_role("admin")
    # A MySQL source on a closed port: the scanner imports mysql_scanner and
    # scanner_base (missing from the published image), fails to connect and
    # still completes the run.
    r = admin.post("/api/config/sources", json={"type": "mysql", "name": "unreachable", "config": {
        "host": "127.0.0.1", "port": 9, "user": "u", "password": "p", "database": "d"}})
    assert r.status_code == 201
    try:
        r = as_role("analyst").post("/api/scanner/run", json={})
        assert r.status_code == 200, r.get_json()
        scan_id = r.get_json()["scan_id"]
        deadline = time.time() + 60
        while time.time() < deadline:
            status = as_role("viewer").get("/api/scanner/status").get_json()
            if not status["running"]:
                break
            time.sleep(0.5)
        assert not status["running"], "scan did not finish"
        events = scanner_mod._scan_events.get(scan_id, [])
        types = [e.get("type") for e in events]
        logs = "\n".join(scanner_mod._scan_state["logs"])
        assert "done" in types, (types, logs[-2000:])
        assert "ModuleNotFoundError" not in logs and "Traceback" not in logs, logs[-2000:]
        assert "[mysql]" in logs  # the MySQL scanner really ran
    finally:
        admin.delete("/api/config/sources/mysql/unreachable")
