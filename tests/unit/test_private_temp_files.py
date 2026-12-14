"""Scan temp files hold credentials: 0600, unpredictable names, removable."""
import importlib
import os
import stat

import pytest
import yaml

pytestmark = pytest.mark.unit


@pytest.fixture
def runner(tmp_path, monkeypatch):
    monkeypatch.setenv("POIROT_RESULTS_DIR", str(tmp_path / "alerts"))
    monkeypatch.setattr("sys.argv", ["run_hawk_scanner.py"])  # parses args at import
    import run_hawk_scanner
    return importlib.reload(run_hawk_scanner)


def test_private_yaml_is_0600_with_random_name(runner):
    data = {"sources": {"mysql": {"poc": {"password": "s3cr3t"}}}}
    a = runner._write_private_yaml(data, "connection_compat_mysql_")
    b = runner._write_private_yaml(data, "connection_compat_mysql_")
    try:
        assert a != b
        assert os.path.basename(a).startswith("connection_compat_mysql_")
        assert stat.S_IMODE(os.stat(a).st_mode) == 0o600
        with open(a) as f:
            assert yaml.safe_load(f) == data
    finally:
        runner._remove_quietly(a)
        runner._remove_quietly(b)
    assert not os.path.exists(a) and not os.path.exists(b)
    runner._remove_quietly(a)  # already gone: no error


def test_expanded_connection_written_privately(runner):
    path = runner.prepare_expanded_connection(config={"notify": {"channels": {}}})
    try:
        assert stat.S_IMODE(os.stat(path).st_mode) == 0o600
        assert not path.startswith("/tmp/connection_expanded.yml")
    finally:
        runner._remove_quietly(path)
