#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MySQL / MariaDB database scanner for Poirot DSPM.
Uses pymysql (pure-Python) so it works on Alpine without extra C libraries.
"""

import json
from datetime import datetime
from scanner_base import load_patterns, scan_text, build_finding
from log_sanitizer import sanitize


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    """
    Scan a MySQL / MariaDB database for sensitive data patterns.

    config keys:
      host       — required
      port       — default 3306
      user       — required
      password   — required
      database   — required
      limit_rows — max rows per table (default 5000, 0 = no limit)
      batch_size — rows per fetch chunk (default 1000)
    """
    import pymysql
    import pymysql.cursors

    host = config.get('host', 'localhost')
    port = int(config.get('port', 3306))
    user = config.get('user', '')
    password = config.get('password', '')
    database = config.get('database', '')
    limit_rows = int(config.get('limit_rows', 5000))
    batch_size = int(config.get('batch_size', 1000))

    if not host or not user or not password or not database:
        print("  [mysql] Missing required fields: host, user, password, database")
        return []

    patterns = load_patterns(fingerprint_path)
    all_findings = []
    src_label = source_name or 'mysql'

    def _emit(event):
        if event_callback:
            event_callback(event)

    try:
        print(f"  [mysql] Connecting to {host}:{port}/{database}...")
        conn = pymysql.connect(
            host=host,
            port=port,
            user=user,
            password=password,
            database=database,
            charset='utf8mb4',
            connect_timeout=10,
            cursorclass=pymysql.cursors.SSCursor,
        )
        cursor = conn.cursor()
        _emit({
            'type': 'scan_progress',
            'source': f'mysql:{src_label}',
            'message': f'Connected to {host}:{port}/{database}',
            'timestamp': datetime.now().isoformat(),
        })

        # Get all tables
        cursor.execute("SHOW TABLES")
        tables = [row[0] for row in cursor.fetchall()]
        print(f"  [mysql] Found {len(tables)} tables in database {database}")

        for table in tables:
            # Get text-like columns
            cursor.execute(
                "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                "WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s "
                "AND DATA_TYPE IN ('varchar','char','text','mediumtext','longtext','tinytext','enum','set') "
                "ORDER BY ORDINAL_POSITION",
                (database, table)
            )
            columns = [row[0] for row in cursor.fetchall()]
            if not columns:
                continue

            _emit({
                'type': 'scan_progress',
                'source': f'mysql:{src_label}',
                'message': f'Scanning table {table} ({len(columns)} columns)',
                'timestamp': datetime.now().isoformat(),
            })

            # Query rows — use LIMIT if limit_rows > 0, otherwise scan all
            quoted_cols = ', '.join(f'`{c}`' for c in columns)
            try:
                if limit_rows > 0:
                    cursor.execute(f"SELECT {quoted_cols} FROM `{table}` LIMIT %s", (limit_rows,))
                else:
                    cursor.execute(f"SELECT {quoted_cols} FROM `{table}`")
            except Exception as tbl_err:
                print(f"  [mysql]   Skip {table}: {tbl_err}")
                continue

            # Scan in chunks to avoid OOM on large tables
            rows_scanned = 0
            while True:
                rows = cursor.fetchmany(batch_size)
                if not rows:
                    break
                rows_scanned += len(rows)
                for row in rows:
                    for col_name, value in zip(columns, row):
                        if value is None:
                            continue
                        text = str(value)
                        hits = scan_text(text, patterns, context={'column_name': col_name})
                        for hit in hits:
                            location = f'{database}.{table}.{col_name}'
                            all_findings.append(build_finding(
                                'mysql', hit,
                                source_name=source_name,
                                database=database,
                                table=table,
                                column=col_name,
                                location=location,
                            ))
                # Emit progress per batch for Live Monitor
                _emit({
                    'type': 'scan_progress',
                    'source': f'mysql:{src_label}',
                    'message': f'{table}: scanned {rows_scanned} rows',
                    'timestamp': datetime.now().isoformat(),
                })

        cursor.close()
        conn.close()

    except pymysql.MySQLError as db_err:
        print(f"  [mysql] Database error: {sanitize(str(db_err))}")
        return all_findings
    except Exception as e:
        print(f"  [mysql] Error: {sanitize(str(e))}")
        return all_findings

    # Deduplicate: one finding per (pattern, database.table.column)
    seen = set()
    unique = []
    for f in all_findings:
        key = (f['pattern_name'], f['location'])
        if key not in seen:
            seen.add(key)
            unique.append(f)

    print(f"  [mysql] {len(unique)} unique findings")

    if output_file:
        with open(output_file, 'w') as fp:
            json.dump(unique, fp, indent=2)

    return unique
