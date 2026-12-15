"""Incremental scans with a row limit must cover every row exactly once.

The checkpoint is the highest PK/identity seen. If the data query has a
LIMIT/TOP/FETCH FIRST but no ORDER BY, the database may return any subset;
the checkpoint then jumps past rows that were never read. fake_sql returns
rows in storage order (not key order) to catch that.
"""
import os
import sys
import types

import pytest

sys.path.insert(0, os.path.dirname(__file__))
from fake_sql import Checkpoints, Table, run_select  # noqa: E402

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")
STORAGE_ORDER = [5, 2, 7, 1, 6, 3, 4]


def _rows(upper=False):
    return [(i, f"user{i}@example.com", "ssn 536-90-4399" if i == 1 else "ok") for i in STORAGE_ORDER]


class Recorder:
    """Wraps run_select and records which PK values each scan run read."""

    def __init__(self, tables, pk_table, pk_col):
        self.tables, self.pk_table, self.pk_col = tables, pk_table, pk_col
        self.read = []

    def select(self, sql, params=(), binds=None):
        rows = run_select(sql, self.tables, params, binds)
        if self.pk_col in sql:  # data query includes the PK first
            self.read.extend(r[0] for r in rows)
        return rows


class Cursor:
    def __init__(self, handler):
        self.handler, self.rows, self.arraysize = handler, [], 100

    def execute(self, sql, params=None, **binds):
        self.rows = list(self.handler(" ".join(sql.split()), params or (), binds))

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None

    def fetchmany(self, n=None):
        out, self.rows = self.rows[:n], self.rows[n:]
        return out

    def fetchall(self):
        out, self.rows = self.rows, []
        return out

    def close(self):
        pass


class Conn:
    def __init__(self, handler):
        self.handler = handler

    def cursor(self, *a):
        return Cursor(self.handler)

    def close(self):
        pass


@pytest.fixture
def checkpoints(monkeypatch):
    ck = Checkpoints()
    monkeypatch.setitem(sys.modules, "checkpoint_manager", ck)
    monkeypatch.setenv("SCAN_MAX_WORKERS", "1")
    return ck


def _run_until_done(scan, recorder, runs=5):
    per_run, findings = [], []
    for _ in range(runs):
        before = len(recorder.read)
        findings += scan()
        per_run.append(recorder.read[before:])
    return per_run, findings


def _assert_full_coverage(per_run, findings):
    assert per_run[0] == [1, 2, 3], per_run          # first batch: lowest keys
    assert sorted(sum(per_run, [])) == list(range(1, 8)), per_run  # each row exactly once
    assert {f["pattern_name"] for f in findings} >= {"Email Address", "Social Security Number (SSN)"}


def test_mysql_incremental_with_limit_reads_every_row(monkeypatch, checkpoints):
    rec = Recorder({"customers": Table(["id", "email", "notes"], _rows(), "id")}, "customers", "`id`")

    def handler(sql, params, binds):
        if sql == "SHOW TABLES":
            return [("customers",)]
        if "COLUMN_KEY = 'PRI'" in sql:
            return [("id",)]
        if "INFORMATION_SCHEMA.COLUMNS" in sql:
            return [] if "datetime" in sql else [("email",), ("notes",)]
        return rec.select(sql, params)

    cursors = types.SimpleNamespace(Cursor=object, SSCursor=object)
    monkeypatch.setitem(sys.modules, "pymysql", types.SimpleNamespace(
        connect=lambda **k: Conn(handler), cursors=cursors, MySQLError=Exception))
    monkeypatch.setitem(sys.modules, "pymysql.cursors", cursors)
    import mysql_scanner
    cfg = {"host": "db", "user": "u", "password": "p", "database": "pocdb", "limit_rows": 3, "batch_size": 2}
    _assert_full_coverage(*_run_until_done(lambda: mysql_scanner.execute(dict(cfg), FINGERPRINT), rec))


def test_mssql_incremental_with_limit_reads_every_row(monkeypatch, checkpoints):
    rec = Recorder({"customers": Table(["id", "email", "notes"], _rows(), "id")}, "customers", "[id]")

    def handler(sql, params, binds):
        if "INFORMATION_SCHEMA.TABLES" in sql:
            return [("dbo", "customers", "email"), ("dbo", "customers", "notes")]
        if "is_identity = 1" in sql:
            return [("id",)]
        if "INFORMATION_SCHEMA.COLUMNS" in sql:
            return []
        return rec.select(sql, params)

    monkeypatch.setitem(sys.modules, "pymssql", types.SimpleNamespace(
        connect=lambda **k: Conn(handler), Error=Exception))
    import mssql_scanner
    cfg = {"host": "db", "user": "u", "password": "p", "database": "app", "limit_rows": 3, "batch_size": 2}
    _assert_full_coverage(*_run_until_done(lambda: mssql_scanner.execute(dict(cfg), FINGERPRINT), rec))


def test_oracle_incremental_with_limit_reads_every_row(monkeypatch, checkpoints):
    rows = [(i, e, n) for i, e, n in _rows()]
    rec = Recorder({"CUSTOMERS": Table(["ID", "EMAIL", "NOTES"], rows, "ID")}, "CUSTOMERS", '"ID"')

    def handler(sql, params, binds):
        if "FROM all_tables" in sql:
            return [("CUSTOMERS",)]
        if "all_constraints" in sql:
            return [("ID",)]
        if "FROM all_tab_columns" in sql:
            return [] if "'DATE'" in sql else [("EMAIL", "VARCHAR2"), ("NOTES", "CLOB")]
        return rec.select(sql, binds=binds)

    monkeypatch.setitem(sys.modules, "oracledb", types.SimpleNamespace(
        makedsn=lambda *a, **k: "dsn", connect=lambda **k: Conn(handler), DatabaseError=Exception))
    import oracle_scanner
    cfg = {"host": "db", "user": "scanner", "password": "p", "service_name": "XEPDB1",
           "limit_rows": 3, "batch_size": 2}
    per_run, findings = _run_until_done(lambda: oracle_scanner.execute(dict(cfg), FINGERPRINT), rec)
    _assert_full_coverage(per_run, findings)
    # CLOB columns are read through DBMS_LOB.SUBSTR; locations are SCHEMA.TABLE.COLUMN
    assert {f["location"] for f in findings} >= {"SCANNER.CUSTOMERS.EMAIL", "SCANNER.CUSTOMERS.NOTES"}
