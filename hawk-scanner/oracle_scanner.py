#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Oracle database scanner for Poirot DSPM.
Connects in thin mode (no Instant Client needed), lists accessible tables in the
given schema, scans every scannable column for sensitive-data patterns.
"""

import re
import json
import yaml
from datetime import datetime
from safe_regex import safe_findall
from log_sanitizer import sanitize


def _load_patterns(fingerprint_path):
    """Load patterns from fingerprint.yml. Returns {name: {regex, severity}}."""
    with open(fingerprint_path, 'r') as f:
        data = yaml.safe_load(f) or {}
    patterns = {}
    for name, config in data.items():
        if isinstance(config, dict) and 'regex' in config:
            patterns[name] = {
                'regex': config['regex'],
                'severity': config.get('severity', 'MEDIUM'),
            }
        elif isinstance(config, str):
            patterns[name] = {'regex': config, 'severity': 'MEDIUM'}
    return patterns


def _scan_text(text, patterns):
    """Return list of {pattern_name, severity, matches, sample_text} for all hits."""
    hits = []
    for name, info in patterns.items():
        try:
            found = safe_findall(info['regex'], text)
        except (re.error, TimeoutError):
            continue
        if found:
            hits.append({
                'pattern_name': name,
                'severity': info['severity'],
                'matches': list(dict.fromkeys(str(m) for m in found[:5])),
                'sample_text': text[:200],
            })
    return hits


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    """
    Scan an Oracle database for sensitive data patterns.

    config keys:
      host          — required
      port          — default 1521
      service_name  — required (use service_name OR sid, not both)
      sid           — alternative to service_name
      user          — required
      password      — required
      schema        — schema to scan (defaults to user)
      limit_rows    — max rows per table (default 5000, 0 = no limit)
      batch_size    — rows per fetch chunk (default 1000)
    """
    import oracledb

    host = config.get('host', 'localhost')
    port = int(config.get('port', 1521))
    service_name = config.get('service_name', '').strip()
    sid = config.get('sid', '').strip()
    user = config.get('user', '')
    password = config.get('password', '')
    schema = (config.get('schema', '') or user).upper()
    limit_rows = int(config.get('limit_rows', 5000))
    batch_size = int(config.get('batch_size', 1000))

    if not host or not user or not password:
        print("  [oracle] Missing required fields: host, user, password")
        return []
    if not service_name and not sid:
        print("  [oracle] Missing service_name or sid")
        return []

    patterns = _load_patterns(fingerprint_path)
    all_findings = []
    src_label = source_name or 'oracle'

    def _emit(event):
        if event_callback:
            event_callback(event)

    try:
        # Build DSN
        if service_name:
            dsn = oracledb.makedsn(host, port, service_name=service_name)
        else:
            dsn = oracledb.makedsn(host, port, sid=sid)

        print(f"  [oracle] Connecting to {host}:{port} ({service_name or sid})...")
        conn = oracledb.connect(user=user, password=password, dsn=dsn)
        cursor = conn.cursor()
        _emit({
            'type': 'scan_progress',
            'source': f'oracle:{src_label}',
            'message': f'Connected to {host}:{port}',
            'timestamp': datetime.now().isoformat(),
        })

        # Get all tables in schema
        cursor.execute(
            "SELECT table_name FROM all_tables WHERE owner = :schema ORDER BY table_name",
            schema=schema
        )
        tables = [row[0] for row in cursor.fetchall()]
        print(f"  [oracle] Found {len(tables)} tables in schema {schema}")

        for table in tables:
            # Get scannable columns (VARCHAR2, NVARCHAR2, CHAR, NCHAR, CLOB)
            cursor.execute(
                """SELECT column_name FROM all_tab_columns
                   WHERE owner = :sch AND table_name = :tbl
                   AND data_type IN ('VARCHAR2','NVARCHAR2','CHAR','NCHAR','CLOB','VARCHAR')
                   ORDER BY column_id""",
                sch=schema, tbl=table
            )
            columns = [row[0] for row in cursor.fetchall()]
            if not columns:
                continue

            _emit({
                'type': 'scan_progress',
                'source': f'oracle:{src_label}',
                'message': f'Scanning table {table} ({len(columns)} columns)',
                'timestamp': datetime.now().isoformat(),
            })

            # Build SELECT — CLOB columns need TO_CHAR() conversion
            cursor.execute(
                """SELECT column_name, data_type FROM all_tab_columns
                   WHERE owner = :sch AND table_name = :tbl
                   AND column_name IN ({})
                   ORDER BY column_id""".format(
                    ','.join(f"'{c}'" for c in columns)
                ),
                sch=schema, tbl=table
            )
            col_types = {row[0]: row[1] for row in cursor.fetchall()}

            select_cols = []
            for col in columns:
                if col_types.get(col) in ('CLOB', 'NCLOB'):
                    select_cols.append(f'DBMS_LOB.SUBSTR("{col}", 4000, 1)')
                else:
                    select_cols.append(f'"{col}"')

            try:
                if limit_rows > 0:
                    query = f'SELECT {", ".join(select_cols)} FROM "{schema}"."{table}" FETCH FIRST {limit_rows} ROWS ONLY'
                else:
                    query = f'SELECT {", ".join(select_cols)} FROM "{schema}"."{table}"'
                cursor.execute(query)
                cursor.arraysize = batch_size
            except Exception as tbl_err:
                print(f"  [oracle]   Skip {table}: {tbl_err}")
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
                        hits = _scan_text(text, patterns)
                        for hit in hits:
                            location = f'{schema}.{table}.{col_name}'
                            all_findings.append({
                                'data_source': 'oracle',
                                'source_name': source_name or 'oracle',
                                'pattern_name': hit['pattern_name'],
                                'severity': hit['severity'],
                                'schema': schema,
                                'table': table,
                                'column': col_name,
                                'location': location,
                                'matches': hit['matches'],
                                'sample_text': hit['sample_text'],
                            })
                # Emit progress per batch for Live Monitor
                _emit({
                    'type': 'scan_progress',
                    'source': f'oracle:{src_label}',
                    'message': f'{table}: scanned {rows_scanned} rows',
                    'timestamp': datetime.now().isoformat(),
                })

        cursor.close()
        conn.close()

    except oracledb.DatabaseError as db_err:
        print(f"  [oracle] Database error: {sanitize(str(db_err))}")
        return all_findings
    except Exception as e:
        print(f"  [oracle] Error: {sanitize(str(e))}")
        return all_findings

    # Deduplicate: one finding per (pattern, schema.table.column)
    seen = set()
    unique = []
    for f in all_findings:
        key = (f['pattern_name'], f['location'])
        if key not in seen:
            seen.add(key)
            unique.append(f)

    print(f"  [oracle] {len(unique)} unique findings")

    if output_file:
        with open(output_file, 'w') as fp:
            json.dump(unique, fp, indent=2)

    return unique
