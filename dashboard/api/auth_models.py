"""
Database models for Poirot API Keys.

API Keys are managed by Poirot (not Keycloak) for programmatic access
(CI/CD, scripts, SIEM integrations).
"""

import os
import sqlite3
import secrets
import hmac
import hashlib
from datetime import datetime, timezone

API_KEY_SALT = os.environ.get("API_KEY_SECRET", "poirot-default-salt-change-me")


def _hash_key(raw_key: str) -> str:
    """Hash an API key using HMAC-SHA256 with a server-side salt."""
    return hmac.new(API_KEY_SALT.encode(), raw_key.encode(), hashlib.sha256).hexdigest()

ALERTS_DB_PATH = os.environ.get("ALERTS_DB_PATH", "/app/data/alerts.db")


def _get_db():
    conn = sqlite3.connect(ALERTS_DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_api_keys_table():
    """Create the api_keys table if it doesn't exist."""
    conn = _get_db()
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS api_keys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                key_hash TEXT NOT NULL UNIQUE,
                key_prefix TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'viewer',
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                last_used_at TEXT,
                revoked_at TEXT
            )
        """)
        conn.commit()
    finally:
        conn.close()


def create_api_key(name, role, created_by):
    """
    Create a new API key.
    Returns dict with the full key (only shown once) and metadata.
    """
    raw_key = "poirot_sk_" + secrets.token_hex(16)
    key_hash = _hash_key(raw_key)
    key_prefix = raw_key[:14]
    now = datetime.now(timezone.utc).isoformat()

    conn = _get_db()
    try:
        cursor = conn.execute(
            """INSERT INTO api_keys (name, key_hash, key_prefix, role, created_by, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (name, key_hash, key_prefix, role, created_by, now)
        )
        conn.commit()
        return {
            "id": cursor.lastrowid,
            "name": name,
            "key": raw_key,
            "role": role,
            "prefix": key_prefix,
            "created_at": now,
        }
    finally:
        conn.close()


def list_api_keys():
    """List all non-revoked API keys (without the actual key)."""
    conn = _get_db()
    try:
        rows = conn.execute(
            """SELECT id, name, key_prefix, role, created_by, created_at, last_used_at
               FROM api_keys WHERE revoked_at IS NULL ORDER BY created_at DESC"""
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def get_api_key_by_hash(key_hash):
    """Look up an API key by its SHA-256 hash."""
    conn = _get_db()
    try:
        row = conn.execute(
            "SELECT id, name, key_prefix, role, revoked_at, last_used_at FROM api_keys WHERE key_hash = ?",
            (key_hash,)
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def update_api_key_last_used(key_id):
    """Update the last_used_at timestamp for an API key."""
    now = datetime.now(timezone.utc).isoformat()
    conn = _get_db()
    try:
        conn.execute("UPDATE api_keys SET last_used_at = ? WHERE id = ?", (now, key_id))
        conn.commit()
    finally:
        conn.close()


def revoke_api_key(key_id):
    """Revoke an API key by setting revoked_at."""
    now = datetime.now(timezone.utc).isoformat()
    conn = _get_db()
    try:
        cursor = conn.execute(
            "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
            (now, key_id)
        )
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()
