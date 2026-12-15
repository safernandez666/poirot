#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SQL Server (MSSQL) database scanner for Poirot DSPM.
Uses pymssql (pure-Python + FreeTDS) for connectivity.
Supports incremental scanning via checkpoint tracking.
"""

import json
import os
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
from scanner_base import load_patterns, scan_cells, build_finding
from log_sanitizer import sanitize


def _q(name):
    """SQL Server bracket identifier (']' doubled).

    Table/column names come from the catalog, not from user input, but a name
    containing the quote character must not break out of the identifier.
    """
    return '[' + str(name).replace(']', ']]') + ']'


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    """
    Scan a SQL Server database for sensitive data patterns.

    config keys:
      host        — required
      port        — default 1433
      user        — required
      password    — required
      database    — required
      limit_rows  — max rows per table (default 5000, 0 = no limit)
      batch_size  — rows per fetch chunk (default 1000)
      incremental — enable incremental scanning (default true)
    """
    import pymssql

    host = config.get('host', 'localhost')
    port = int(config.get('port', 1433))
    user = config.get('user', '')
    password = config.get('password', '')
    database = config.get('database', '')
    limit_rows = int(config.get('limit_rows', 5000))
    batch_size = int(config.get('batch_size', 1000))
    incremental = str(config.get('incremental', 'true')).lower() not in ('false', '0', 'no')

    if not host or not user or not password or not database:
        print("  [mssql] Missing required fields: host, user, password, database")
        return []

    patterns = load_patterns(fingerprint_path)
    all_findings = []
    src_label = source_name or 'mssql'
    checkpoint_source = f'mssql:{src_label}'

    # Initialize checkpoint system
    checkpoint_mod = None
    if incremental:
        try:
            import checkpoint_manager
            checkpoint_manager.init_checkpoints()
            checkpoint_mod = checkpoint_manager
            print("  [mssql] Incremental scanning enabled")
        except Exception as e:
            print(f"  [mssql] Checkpoint init failed, doing full scan: {e}")
            incremental = False

    def _emit(event):
        if event_callback:
            event_callback(event)

    # Connection params for creating per-thread connections
    conn_kwargs = dict(
        server=host, port=port, user=user, password=password,
        database=database, login_timeout=10, charset='UTF-8',
    )

    def _scan_table(table, schema, columns, identity_col, ts_col):
        """Scan a single table in its own connection. Thread-safe."""
        table_findings = []
        tconn = pymssql.connect(**conn_kwargs)
        tcursor = tconn.cursor()
        table_key = f'{schema}.{table}'
        try:
            # Check for checkpoint
            checkpoint = None
            if incremental and checkpoint_mod:
                checkpoint = checkpoint_mod.get_checkpoint(checkpoint_source, table_key)

            incremental_mode = None
            where_clause = ''
            where_params = ()

            if checkpoint and identity_col and checkpoint.get('last_max_id') is not None:
                where_clause = f'WHERE {_q(identity_col)} > %s'
                where_params = (checkpoint['last_max_id'],)
                incremental_mode = 'identity'
            elif checkpoint and ts_col and checkpoint.get('last_scan_timestamp'):
                where_clause = f'WHERE {_q(ts_col)} > %s'
                where_params = (checkpoint['last_scan_timestamp'],)
                incremental_mode = 'timestamp'

            mode_label = f' (incremental:{incremental_mode})' if incremental_mode else ' (full)'
            _emit({
                'type': 'scan_progress',
                'source': f'mssql:{src_label}',
                'message': f'Scanning {table_key} ({len(columns)} columns){mode_label}',
                'timestamp': datetime.now().isoformat(),
            })

            quoted_cols = ', '.join(f'{_q(c)}' for c in columns)
            # Include identity column in SELECT for tracking
            select_cols = quoted_cols
            id_offset = -1
            if identity_col and identity_col not in columns:
                select_cols = f'{_q(identity_col)}, {quoted_cols}'
                id_offset = 0  # identity is first, data starts at 1
            elif identity_col and identity_col in columns:
                id_offset = columns.index(identity_col)

            # The checkpoint is the highest identity value seen, so rows must come in identity
            # order: with a row limit and no ORDER BY the database may return
            # any subset, and rows below the new checkpoint that weren't in it
            # would never be scanned.
            order_clause = f'ORDER BY {_q(identity_col)}' if identity_col else ''
            try:
                if where_clause:
                    if limit_rows > 0:
                        query = f"SELECT TOP {int(limit_rows)} {select_cols} FROM {_q(schema)}.{_q(table)} {where_clause} {order_clause}"
                        tcursor.execute(query, where_params)
                    else:
                        query = f"SELECT {select_cols} FROM {_q(schema)}.{_q(table)} {where_clause} {order_clause}"
                        tcursor.execute(query, where_params)
                else:
                    if limit_rows > 0:
                        tcursor.execute(f"SELECT TOP {int(limit_rows)} {select_cols} FROM {_q(schema)}.{_q(table)} {order_clause}")  # identifiers escaped by _q()  # nosec B608
                    else:
                        tcursor.execute(f"SELECT {select_cols} FROM {_q(schema)}.{_q(table)} {order_clause}")  # identifiers escaped by _q()  # nosec B608
            except Exception as tbl_err:
                print(f"  [mssql]   Skip {table_key}: {tbl_err}")
                return table_findings

            rows_scanned = 0
            max_id = checkpoint['last_max_id'] if checkpoint and checkpoint.get('last_max_id') is not None else None
            scan_ts = datetime.now().isoformat()

            while True:
                rows = tcursor.fetchmany(batch_size)
                if not rows:
                    break
                rows_scanned += len(rows)
                batch_cells = []
                for row in rows:
                    # Track max identity value
                    if identity_col and id_offset == 0:
                        pk_val = row[0]
                        data_row = row[1:]
                        if pk_val is not None and (max_id is None or pk_val > max_id):
                            max_id = pk_val
                    elif identity_col and id_offset >= 0:
                        pk_val = row[id_offset]
                        data_row = row
                        if pk_val is not None and (max_id is None or pk_val > max_id):
                            max_id = pk_val
                    else:
                        data_row = row

                    batch_cells.extend(zip(columns, data_row))
                # Scan the whole batch at once (multi-core for large batches)
                for col_name, hits in scan_cells(batch_cells, patterns, fingerprint_path):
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
                'message': f'{table_key}: scanned {rows_scanned} rows{mode_label}',
                'timestamp': datetime.now().isoformat(),
            })

            # Save checkpoint
            if incremental and checkpoint_mod:
                checkpoint_mod.save_checkpoint(
                    checkpoint_source, table_key,
                    last_max_id=max_id,
                    last_scan_timestamp=scan_ts,
                    row_count=rows_scanned,
                )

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

        # Gather incremental metadata
        table_meta = {}  # (schema, table) -> (columns, identity_col, ts_col)
        for (schema, table), cols in table_columns.items():
            identity_col = None
            ts_col = None
            if incremental:
                # Find IDENTITY column
                cursor.execute("""
                    SELECT c.name FROM sys.columns c
                    JOIN sys.tables t ON c.object_id = t.object_id
                    JOIN sys.schemas s ON t.schema_id = s.schema_id
                    WHERE s.name = %s AND t.name = %s AND c.is_identity = 1
                """, (schema, table))
                row = cursor.fetchone()
                identity_col = row[0] if row else None

                if not identity_col:
                    # Fallback: timestamp column
                    cursor.execute("""
                        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                        WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
                          AND DATA_TYPE IN ('datetime','datetime2','datetimeoffset')
                          AND COLUMN_NAME IN ('updated_at','modified_at','last_modified','update_time')
                        ORDER BY ORDINAL_POSITION
                    """, (schema, table))
                    row = cursor.fetchone()
                    ts_col = row[0] if row else None

            table_meta[(schema, table)] = (cols, identity_col, ts_col)

        cursor.close()
        conn.close()

        # Scan tables in parallel (each thread gets its own connection)
        # Dynamic: 2 * CPU cores (capped at table count), overridable via SCAN_MAX_WORKERS
        _cpu = os.cpu_count() or 2
        _default = min(_cpu * 2, len(table_meta)) if table_meta else 1
        max_workers = int(os.environ.get('SCAN_MAX_WORKERS', _default)) if table_meta else 1
        max_workers = max(1, min(max_workers, len(table_meta)))
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = {
                pool.submit(_scan_table, tbl, sch, cols, id_col, ts_col): f'{sch}.{tbl}'
                for (sch, tbl), (cols, id_col, ts_col) in table_meta.items()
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
