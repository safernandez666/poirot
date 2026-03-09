#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SQL Server (MSSQL) database scanner for Poirot DSPM.
Uses pymssql (pure-Python + FreeTDS) for connectivity.
"""

import json
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
from scanner_base import load_patterns, scan_text, build_finding
from log_sanitizer import sanitize


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    """
    Scan a SQL Server database for sensitive data patterns.

    config keys:
      host       — required
      port       — default 1433
      user       — required
      password   — required
      database   — required
      limit_rows — max rows per table (default 5000, 0 = no limit)
      batch_size — rows per fetch chunk (default 1000)
    """
    import pymssql

    host = config.get('host', 'localhost')
    port = int(config.get('port', 1433))
    user = config.get('user', '')
    password = config.get('password', '')
    database = config.get('database', '')
    limit_rows = int(config.get('limit_rows', 5000))
    batch_size = int(config.get('batch_size', 1000))

    if not host or not user or not password or not database:
        print("  [mssql] Missing required fields: host, user, password, database")
        return []

    patterns = load_patterns(fingerprint_path)
    all_findings = []
    src_label = source_name or 'mssql'

    def _emit(event):
        if event_callback:
            event_callback(event)

    # Connection params for creating per-thread connections
    conn_kwargs = dict(
        server=host, port=port, user=user, password=password,
        database=database, login_timeout=10, charset='UTF-8',
    )

    def _scan_table(table, schema, columns):
        """Scan a single table in its own connection. Thread-safe."""
        table_findings = []
        tconn = pymssql.connect(**conn_kwargs)
        tcursor = tconn.cursor()
        try:
            _emit({
                'type': 'scan_progress',
                'source': f'mssql:{src_label}',
                'message': f'Scanning {schema}.{table} ({len(columns)} columns)',
                'timestamp': datetime.now().isoformat(),
            })
            quoted_cols = ', '.join(f'[{c}]' for c in columns)
            try:
                if limit_rows > 0:
                    tcursor.execute(f"SELECT TOP {int(limit_rows)} {quoted_cols} FROM [{schema}].[{table}]")
                else:
                    tcursor.execute(f"SELECT {quoted_cols} FROM [{schema}].[{table}]")
            except Exception as tbl_err:
                print(f"  [mssql]   Skip {schema}.{table}: {tbl_err}")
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
                            location = f'{database}.{schema}.{table}.{col_name}'
                            table_findings.append(build_finding(
                                'mssql', hit,
                                source_name=source_name,
                                database=database,
                                schema=schema,
                                table=table,
                                column=col_name,
                                location=location,
                            ))
            _emit({
                'type': 'scan_progress',
                'source': f'mssql:{src_label}',
                'message': f'{schema}.{table}: scanned {rows_scanned} rows',
                'timestamp': datetime.now().isoformat(),
            })
        finally:
            tcursor.close()
            tconn.close()
        return table_findings

    try:
        print(f"  [mssql] Connecting to {host}:{port}/{database}...")
        conn = pymssql.connect(**conn_kwargs)
        cursor = conn.cursor()
        _emit({
            'type': 'scan_progress',
            'source': f'mssql:{src_label}',
            'message': f'Connected to {host}:{port}/{database}',
            'timestamp': datetime.now().isoformat(),
        })

        # Get all user tables with their schemas and text columns
        cursor.execute("""
            SELECT t.TABLE_SCHEMA, t.TABLE_NAME, c.COLUMN_NAME
            FROM INFORMATION_SCHEMA.TABLES t
            JOIN INFORMATION_SCHEMA.COLUMNS c
              ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
            WHERE t.TABLE_TYPE = 'BASE TABLE'
              AND c.DATA_TYPE IN ('varchar','nvarchar','char','nchar','text','ntext','xml')
            ORDER BY t.TABLE_SCHEMA, t.TABLE_NAME, c.ORDINAL_POSITION
        """)

        # Group columns by (schema, table)
        table_columns = {}
        for schema, table, column in cursor.fetchall():
            key = (schema, table)
            if key not in table_columns:
                table_columns[key] = []
            table_columns[key].append(column)

        print(f"  [mssql] Found {len(table_columns)} tables with text columns in {database}")

        cursor.close()
        conn.close()

        # Scan tables in parallel (each thread gets its own connection)
        max_workers = min(4, len(table_columns)) if table_columns else 1
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = {
                pool.submit(_scan_table, tbl, sch, cols): f'{sch}.{tbl}'
                for (sch, tbl), cols in table_columns.items()
            }
            for future in as_completed(futures):
                try:
                    all_findings.extend(future.result())
                except Exception as e:
                    tbl_label = futures[future]
                    print(f"  [mssql]   Error scanning {tbl_label}: {sanitize(str(e))}")

    except pymssql.Error as db_err:
        print(f"  [mssql] Database error: {sanitize(str(db_err))}")
        return all_findings
    except Exception as e:
        print(f"  [mssql] Error: {sanitize(str(e))}")
        return all_findings

    # Deduplicate: one finding per (pattern, location)
    seen = set()
    unique = []
    for f in all_findings:
        key = (f['pattern_name'], f['location'])
        if key not in seen:
            seen.add(key)
            unique.append(f)

    print(f"  [mssql] {len(unique)} unique findings")

    if output_file:
        with open(output_file, 'w') as fp:
            json.dump(unique, fp, indent=2)

    return unique
