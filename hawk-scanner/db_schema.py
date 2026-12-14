"""
Single definition of the `alerts` table, shared by the scanner
(alert_manager) and the dashboard API.

Both processes may create the database first (the API usually does, on a
fresh install, before any scan has run), so both must end up with exactly
the same columns. To add a column, append it to ALERT_COLUMNS: existing
databases get it via ALTER TABLE.
"""

import sqlite3

# (name, definition). The first two are part of the original table and are
# never added by migration (ALTER TABLE can't add PRIMARY KEY/UNIQUE columns).
ALERT_COLUMNS = [
    ('id', 'INTEGER PRIMARY KEY AUTOINCREMENT'),
    ('alert_hash', 'TEXT UNIQUE NOT NULL'),
    ('pattern_name', "TEXT NOT NULL DEFAULT ''"),
    ('data_source', "TEXT NOT NULL DEFAULT ''"),
    ('location', "TEXT NOT NULL DEFAULT ''"),
    ('severity', "TEXT NOT NULL DEFAULT 'MEDIUM'"),
    ('status', "TEXT DEFAULT 'NEW'"),
    ('first_seen', 'TIMESTAMP'),
    ('last_seen', 'TIMESTAMP'),
    ('count', 'INTEGER DEFAULT 1'),
    ('notes', 'TEXT'),
    ('thehive_case_id', 'TEXT'),
    ('thehive_status', 'TEXT'),
    ('reopen_count', 'INTEGER DEFAULT 0'),
    ('confidence', 'REAL DEFAULT 0.5'),
    ('ai_review', 'TEXT'),
    ('created_at', 'TIMESTAMP'),
]

# Defaults that SQLite only accepts in CREATE TABLE (not in ALTER TABLE ADD)
_CREATE_ONLY_DEFAULTS = {
    'first_seen': 'DEFAULT CURRENT_TIMESTAMP',
    'last_seen': 'DEFAULT CURRENT_TIMESTAMP',
    'created_at': 'DEFAULT CURRENT_TIMESTAMP',
}

CREATE_ALERTS_TABLE = 'CREATE TABLE IF NOT EXISTS alerts (\n    ' + ',\n    '.join(
    f"{name} {definition} {_CREATE_ONLY_DEFAULTS.get(name, '')}".rstrip()
    for name, definition in ALERT_COLUMNS
) + '\n)'

ALERT_INDEXES = [
    'CREATE INDEX IF NOT EXISTS idx_alert_hash ON alerts(alert_hash)',
    'CREATE INDEX IF NOT EXISTS idx_severity ON alerts(severity)',
    'CREATE INDEX IF NOT EXISTS idx_status ON alerts(status)',
    'CREATE INDEX IF NOT EXISTS idx_thehive_case ON alerts(thehive_case_id)',
]


def ensure_alerts_schema(conn):
    """Create or migrate the alerts table. Does not commit."""
    conn.execute(CREATE_ALERTS_TABLE)
    existing = {row[1] for row in conn.execute('PRAGMA table_info(alerts)')}
    for name, definition in ALERT_COLUMNS[2:]:
        if name not in existing:
            try:
                conn.execute(f'ALTER TABLE alerts ADD COLUMN {name} {definition}')
            except sqlite3.OperationalError:
                pass  # added concurrently by the other process
    for sql in ALERT_INDEXES:
        conn.execute(sql)
