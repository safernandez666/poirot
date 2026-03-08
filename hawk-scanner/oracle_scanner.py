#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Oracle database scanner for Poirot DSPM.
Connects in thin mode (no Instant Client needed), lists accessible tables in the
given schema, scans every scannable column for sensitive-data patterns.
"""

import json
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
from scanner_base import load_patterns, scan_text, build_finding
from log_sanitizer import sanitize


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

    patterns = load_patterns(fingerprint_path)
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

        # Gather table metadata (columns, types) on main connection
        table_meta = {}
        for table in tables:
            cursor.execute(
                """SELECT column_name, data_type FROM all_tab_columns
                   WHERE owner = :sch AND table_name = :tbl
                   AND data_type IN ('VARCHAR2','NVARCHAR2','CHAR','NCHAR','CLOB','VARCHAR')
                   ORDER BY column_id""",
                sch=schema, tbl=table
            )
            col_info = cursor.fetchall()
            if col_info:
                table_meta[table] = col_info  # list of (col_name, data_type)

        cursor.close()
        conn.close()

        # Connection params for per-thread connections
        conn_kwargs = dict(user=user, password=password, dsn=dsn)

        def _scan_table(table, col_info):
            """Scan a single table in its own connection. Thread-safe."""
            columns = [row[0] for row in col_info]
            col_types = {row[0]: row[1] for row in col_info}
            table_findings = []

            _emit({
                'type': 'scan_progress',
                'source': f'oracle:{src_label}',
                'message': f'Scanning table {table} ({len(columns)} columns)',
                'timestamp': datetime.now().isoformat(),
            })

            select_cols = []
            for col in columns:
                if col_types.get(col) in ('CLOB', 'NCLOB'):
                    select_cols.append(f'DBMS_LOB.SUBSTR("{col}", 4000, 1)')
                else:
                    select_cols.append(f'"{col}"')

            tconn = oracledb.connect(**conn_kwargs)
            tcursor = tconn.cursor()
            try:
                if limit_rows > 0:
                    query = f'SELECT {", ".join(select_cols)} FROM "{schema}"."{table}" FETCH FIRST {limit_rows} ROWS ONLY'
                else:
                    query = f'SELECT {", ".join(select_cols)} FROM "{schema}"."{table}"'
                tcursor.execute(query)
                tcursor.arraysize = batch_size
            except Exception as tbl_err:
                print(f"  [oracle]   Skip {table}: {tbl_err}")
                tcursor.close()
                tconn.close()
                return table_findings

            rows_scanned = 0
            while True:
                rows = tcursor.fetchmany(batch_size)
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
                            location = f'{schema}.{table}.{col_name}'
                            table_findings.append(build_finding(
                                'oracle', hit,
                                source_name=source_name,
                                schema=schema,
                                table=table,
                                column=col_name,
                                location=location,
                            ))
            _emit({
                'type': 'scan_progress',
                'source': f'oracle:{src_label}',
                'message': f'{table}: scanned {rows_scanned} rows',
                'timestamp': datetime.now().isoformat(),
            })
            tcursor.close()
            tconn.close()
            return table_findings

        # Scan tables in parallel (each thread gets its own connection)
        max_workers = min(4, len(table_meta)) if table_meta else 1
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = {
                pool.submit(_scan_table, tbl, cols): tbl
                for tbl, cols in table_meta.items()
            }
            for future in as_completed(futures):
                try:
                    all_findings.extend(future.result())
                except Exception as e:
                    tbl = futures[future]
                    print(f"  [oracle]   Error scanning {tbl}: {sanitize(str(e))}")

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
