import sqlite3

import pytest

from db_schema import ensure_alerts_schema

pytestmark = pytest.mark.unit

OLD_SCHEMA = '''CREATE TABLE alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, alert_hash TEXT UNIQUE NOT NULL,
    pattern_name TEXT NOT NULL, data_source TEXT NOT NULL, location TEXT NOT NULL,
    severity TEXT NOT NULL, status TEXT DEFAULT 'NEW')'''


def _columns(conn):
    return {row[1] for row in conn.execute("PRAGMA table_info(alerts)")}


def test_creates_full_schema():
    conn = sqlite3.connect(":memory:")
    ensure_alerts_schema(conn)
    assert {"confidence", "ai_review", "thehive_case_id", "reopen_count"} <= _columns(conn)


def test_migrates_old_database_and_keeps_rows():
    conn = sqlite3.connect(":memory:")
    conn.execute(OLD_SCHEMA)
    conn.execute("INSERT INTO alerts (alert_hash, pattern_name, data_source, location, severity) "
                 "VALUES ('h', 'SSN', 'mysql', 'db.t.c', 'HIGH')")
    ensure_alerts_schema(conn)
    ensure_alerts_schema(conn)  # idempotent
    assert {"confidence", "ai_review"} <= _columns(conn)
    assert conn.execute("SELECT confidence FROM alerts WHERE alert_hash='h'").fetchone() == (0.5,)


def test_api_and_scanner_share_the_definition():
    import alert_manager
    assert alert_manager.ensure_alerts_schema is ensure_alerts_schema
