#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Scan checkpoint manager for incremental database scanning.
Tracks the last scanned position per source/table so subsequent scans
only process new or modified rows.

Thread-safe: uses WAL mode + busy timeout for concurrent table scans.
"""

import os
import sqlite3
import threading
from datetime import datetime


_DB_PATH = os.environ.get('ALERTS_DB_PATH', '/app/data/alerts.db')
_lock = threading.Lock()


def _connect(db_path=None):
    """Return a WAL-mode connection with a 30s busy timeout."""
    path = db_path or _DB_PATH
    conn = sqlite3.connect(path, timeout=30)
    conn.execute('PRAGMA journal_mode=WAL')
    conn.row_factory = sqlite3.Row
    return conn


def init_checkpoints(db_path=None):
    """Create the scan_checkpoints table if it doesn't exist."""
    with _lock:
        conn = _connect(db_path)
        try:
            conn.execute('''
                CREATE TABLE IF NOT EXISTS scan_checkpoints (
                    source_name TEXT NOT NULL,
                    table_name TEXT NOT NULL,
                    last_max_id INTEGER,
                    last_scan_timestamp TEXT,
                    row_count INTEGER DEFAULT 0,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (source_name, table_name)
                )
            ''')
            conn.commit()
        finally:
            conn.close()


def get_checkpoint(source_name, table_name, db_path=None):
    """
    Get the last checkpoint for a source/table pair.
    Returns dict with last_max_id, last_scan_timestamp, row_count or None.
    """
    conn = _connect(db_path)
    try:
        row = conn.execute(
            'SELECT last_max_id, last_scan_timestamp, row_count FROM scan_checkpoints '
            'WHERE source_name = ? AND table_name = ?',
            (source_name, table_name)
        ).fetchone()
        if row:
            return {
                'last_max_id': row['last_max_id'],
                'last_scan_timestamp': row['last_scan_timestamp'],
                'row_count': row['row_count'],
            }
        return None
    finally:
        conn.close()


def save_checkpoint(source_name, table_name, last_max_id=None,
                    last_scan_timestamp=None, row_count=0, db_path=None):
    """
    Upsert a checkpoint for a source/table pair.
    Thread-safe via WAL mode + busy timeout.
    """
    now = datetime.utcnow().isoformat()
    ts = last_scan_timestamp or now
    conn = _connect(db_path)
    try:
        conn.execute(
            '''INSERT INTO scan_checkpoints
               (source_name, table_name, last_max_id, last_scan_timestamp, row_count, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(source_name, table_name) DO UPDATE SET
                 last_max_id = excluded.last_max_id,
                 last_scan_timestamp = excluded.last_scan_timestamp,
                 row_count = excluded.row_count,
                 updated_at = excluded.updated_at
            ''',
            (source_name, table_name, last_max_id, ts, row_count, now)
        )
        conn.commit()
    finally:
        conn.close()


def clear_checkpoints(source_name=None, db_path=None):
    """
    Clear checkpoints. If source_name is given, only clear that source.
    Otherwise clear all checkpoints.
    """
    conn = _connect(db_path)
    try:
        if source_name:
            conn.execute(
                'DELETE FROM scan_checkpoints WHERE source_name = ?',
                (source_name,)
            )
        else:
            conn.execute('DELETE FROM scan_checkpoints')
        conn.commit()
    finally:
        conn.close()
