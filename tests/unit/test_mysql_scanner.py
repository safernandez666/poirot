"""MySQL scanner against an in-memory fake pymysql (no MySQL needed).

The fake reproduces pymysql's unbuffered-result rule: with an SSCursor the
result stays "active" until a fetch hits the end, and sending another
command on the same connection while it is active emits
"Previous unbuffered result was left incomplete" (and silently drains it).
"""
import os
import sys
import types
import warnings

import pytest

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")

# table -> (column metadata, rows); "id" is an auto_increment PK
TABLES = {
    "customers": {
        "text_cols": ["email", "notes"],
        "pk": "id",
        "rows": [(1, "jane.doe@example.com", "vip"), (2, "nobody", "card 4532015112830366")],
    },
    "audit": {  # no PK -> timestamp lookup path
        "text_cols": ["message"],
        "pk": None,
        "rows": [("login ok",), ("ssn 536-90-4399",)],
    },
}


def _result_for(sql, params):
    s = " ".join(sql.split())
    if s == "SHOW TABLES":
        return [(t,) for t in TABLES]
    if "COLUMN_KEY = 'PRI'" in s:
        pk = TABLES[params[1]]["pk"]
        return [(pk,)] if pk else []
    if "DATA_TYPE IN ('datetime','timestamp')" in s:
        return []
    if "INFORMATION_SCHEMA.COLUMNS" in s:
        return [(c,) for c in TABLES[params[1]]["text_cols"]]
    if s.startswith("SELECT"):
        table = s.split("FROM `")[1].split("`")[0]
        return list(TABLES[table]["rows"])
    raise AssertionError(f"unexpected SQL: {s}")


class _Conn:
    def __init__(self, cursorclass):
        self.cursorclass = cursorclass
        self.unbuffered_active = False

    def send_command(self):
        if self.unbuffered_active:
            warnings.warn("Previous unbuffered result was left incomplete", stacklevel=2)
            self.unbuffered_active = False

    def cursor(self, cursor=None):
        return (cursor or self.cursorclass)(self)

    def close(self):
        pass


class Cursor:
    """Buffered: the whole result is read at execute()."""
    unbuffered = False

    def __init__(self, conn):
        self.conn = conn
        self.rows = []

    def execute(self, sql, params=()):
        self.conn.send_command()
        self.rows = _result_for(sql, params)
        self.conn.unbuffered_active = self.unbuffered and True

    def _end(self):
        if not self.rows:
            self.conn.unbuffered_active = False

    def fetchone(self):
        row = self.rows.pop(0) if self.rows else None
        if row is None:
            self._end()
        return row

    def fetchmany(self, n):
        out, self.rows = self.rows[:n], self.rows[n:]
        if not out:
            self._end()
        return out

    def fetchall(self):
        out, self.rows = self.rows, []
        self._end()
        return out

    def close(self):
        # Like pymysql's SSCursor.close(): drain whatever is left.
        self.rows = []
        self.conn.unbuffered_active = False


class SSCursor(Cursor):
    """Unbuffered: stays active until a fetch reaches the end."""
    unbuffered = True


@pytest.fixture
def fake_mysql(monkeypatch):
    cursors = types.SimpleNamespace(Cursor=Cursor, SSCursor=SSCursor)

    class MySQLError(Exception):
        pass

    def connect(**kwargs):
        return _Conn(kwargs.get("cursorclass", Cursor))

    mod = types.SimpleNamespace(connect=connect, cursors=cursors, MySQLError=MySQLError)
    monkeypatch.setitem(sys.modules, "pymysql", mod)
    monkeypatch.setitem(sys.modules, "pymysql.cursors", cursors)

    saved = {}
    ckpt = types.SimpleNamespace(
        init_checkpoints=lambda: None,
        get_checkpoint=lambda src, table: None,
        save_checkpoint=lambda src, table, **kw: saved.__setitem__(table, kw),
    )
    monkeypatch.setitem(sys.modules, "checkpoint_manager", ckpt)
    monkeypatch.setenv("SCAN_MAX_WORKERS", "1")
    return saved


CFG = {"host": "db", "user": "u", "password": "p", "database": "pocdb"}


def test_no_unbuffered_result_left_incomplete(fake_mysql):
    import mysql_scanner
    with warnings.catch_warnings():
        warnings.simplefilter("error")  # any leftover unbuffered result fails the test
        findings = mysql_scanner.execute(dict(CFG), FINGERPRINT, source_name="poc")
    locations = {(f["pattern_name"], f["location"]) for f in findings}
    assert ("Email Address", "pocdb.customers.email") in locations
    assert ("Credit Card - Visa", "pocdb.customers.notes") in locations
    assert ("Social Security Number (SSN)", "pocdb.audit.message") in locations


def test_incremental_checkpoint_tracks_max_pk(fake_mysql):
    import mysql_scanner
    mysql_scanner.execute(dict(CFG), FINGERPRINT, source_name="poc")
    assert fake_mysql["customers"]["last_max_id"] == 2
    assert fake_mysql["customers"]["row_count"] == 2
    assert fake_mysql["audit"]["row_count"] == 2
