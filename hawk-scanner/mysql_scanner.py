#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MySQL / MariaDB database scanner for Poirot DSPM.
Uses pymysql (pure-Python) so it works on Alpine without extra C libraries.
Supports incremental scanning via checkpoint tracking.
"""

import json
import os
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
from scanner_base import load_patterns, scan_cells, build_finding
from log_sanitizer import sanitize


def _q(name):
    """MySQL quoted identifier (backticks doubled).

    Table/column names come from the catalog, not from user input, but a name
    containing the quote character must not break out of the identifier.
    """
    return '`' + str(name).replace('`', '``') + '`'


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    """
    Scan a MySQL / MariaDB database for sensitive data patterns.

    config keys:
      host        — required
      port        — default 3306
      user        — required
      password    — required
      database    — required
      limit_rows  — max rows per table (default 5000, 0 = no limit)
      batch_size  — rows per fetch chunk (default 1000)
      incremental — enable incremental scanning (default true)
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
    incremental = str(config.get('incremental', 'true')).lower() not in ('false', '0', 'no')

    if not host or not user or not password or not database:
        print("  [mysql] Missing required fields: host, user, password, database")
        return []

    patterns = load_patterns(fingerprint_path)
    all_findings = []
    src_label = source_name or 'mysql'
    checkpoint_source = f'mysql:{src_label}'

    # Initialize checkpoint system
    checkpoint_mod = None
    if incremental:
        try:
            import checkpoint_manager
            checkpoint_manager.init_checkpoints()
            checkpoint_mod = checkpoint_manager
            print("  [mysql] Incremental scanning enabled")
        except Exception as e:
            print(f"  [mysql] Checkpoint init failed, doing full scan: {e}")
            incremental = False

    def _emit(event):
        if event_callback:
            event_callback(event)

    # Connection params for creating per-thread connections
    conn_kwargs = dict(
        host=host, port=port, user=user, password=password,
        database=database, charset='utf8mb4', connect_timeout=10,
        cursorclass=pymysql.cursors.SSCursor,
    )

    def _get_pk_column(cursor, table):
        """Find auto_increment primary key column for incremental scanning."""
        cursor.execute(
            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
            "WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s "
            "AND COLUMN_KEY = 'PRI' AND EXTRA LIKE '%%auto_increment%%'",
            (database, table)
        )
        row = cursor.fetchone()
        return row[0] if row else None

    def _get_timestamp_column(cursor, table):
        """Find a suitable timestamp column for incremental fallback."""
        cursor.execute(
            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
            "WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s "
            "AND DATA_TYPE IN ('datetime','timestamp') "
            "AND COLUMN_NAME IN ('updated_at','modified_at','last_modified','update_time') "
            "ORDER BY ORDINAL_POSITION LIMIT 1",
            (database, table)
        )
        row = cursor.fetchone()
        return row[0] if row else None

    def _scan_table(table, columns, pk_col, ts_col):
        """Scan a single table in its own connection/cursor. Thread-safe."""
        table_findings = []
        tconn = pymysql.connect(**conn_kwargs)
        tcursor = tconn.cursor()
        try:
            # Check for checkpoint
            checkpoint = None
            if incremental and checkpoint_mod:
                checkpoint = checkpoint_mod.get_checkpoint(checkpoint_source, table)

            incremental_mode = None
            where_clause = ''

            if checkpoint and pk_col and checkpoint.get('last_max_id') is not None:
                where_clause = f'WHERE {_q(pk_col)} > %s'
                where_params = (checkpoint['last_max_id'],)
                incremental_mode = 'pk'
            elif checkpoint and ts_col and checkpoint.get('last_scan_timestamp'):
                where_clause = f'WHERE {_q(ts_col)} > %s'
                where_params = (checkpoint['last_scan_timestamp'],)
                incremental_mode = 'timestamp'
            else:
                where_params = ()

            mode_label = f' (incremental:{incremental_mode})' if incremental_mode else ' (full)'
            _emit({
                'type': 'scan_progress',
                'source': f'mysql:{src_label}',
                'message': f'Scanning table {table} ({len(columns)} columns){mode_label}',
                'timestamp': datetime.now().isoformat(),
            })

            quoted_cols = ', '.join(f'{_q(c)}' for c in columns)
            # Include PK column in SELECT for tracking max_id
            select_cols = quoted_cols
            if pk_col and pk_col not in columns:
                select_cols = f'{_q(pk_col)}, {quoted_cols}'
                pk_offset = 1  # PK is first column
            elif pk_col and pk_col in columns:
                pk_offset = 0  # PK is already in columns
            else:
                pk_offset = -1  # No PK tracking

            # The checkpoint is the highest PK seen, so rows must come in PK
            # order: with a row limit and no ORDER BY the database may return
            # any subset, and rows below the new checkpoint that weren't in it
            # would never be scanned.
            order_clause = f'ORDER BY {_q(pk_col)}' if pk_col else ''
            try:
                if where_clause:
                    if limit_rows > 0:
                        query = f"SELECT {select_cols} FROM {_q(table)} {where_clause} {order_clause} LIMIT %s"
                        tcursor.execute(query, where_params + (limit_rows,))
                    else:
                        query = f"SELECT {select_cols} FROM {_q(table)} {where_clause} {order_clause}"
                        tcursor.execute(query, where_params)
                else:
                    if limit_rows > 0:
                        tcursor.execute(f"SELECT {select_cols} FROM {_q(table)} {order_clause} LIMIT %s", (limit_rows,))  # identifiers escaped by _q(), values bound  # nosec B608
                    else:
                        tcursor.execute(f"SELECT {select_cols} FROM {_q(table)} {order_clause}")  # identifiers escaped by _q()  # nosec B608
            except Exception as tbl_err:
                print(f"  [mysql]   Skip {table}: {tbl_err}")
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
                    # Track max PK value
                    if pk_col and pk_offset >= 0:
                        pk_idx = columns.index(pk_col) if pk_col in columns else 0
                        if pk_offset == 1:
                            pk_val = row[0]
                            data_row = row[1:]
                        else:
                            pk_val = row[pk_idx]
                            data_row = row
                        if pk_val is not None and (max_id is None or pk_val > max_id):
                            max_id = pk_val
                    else:
                        data_row = row

                    batch_cells.extend(zip(columns, data_row))
                # Scan the whole batch at once (multi-core for large batches)
                for col_name, hits in scan_cells(batch_cells, patterns, fingerprint_path):
                    for hit in hits:
                        location = f'{database}.{table}.{col_name}'
                        table_findings.append(build_finding(
                            'mysql', hit,
                            source_name=source_name,
                            database=database,
                            table=table,
                            column=col_name,
                            location=location,
                        ))

            _emit({
                'type': 'scan_progress',
                'source': f'mysql:{src_label}',
                'message': f'{table}: scanned {rows_scanned} rows{mode_label}',
                'timestamp': datetime.now().isoformat(),
            })

            # Save checkpoint
            if incremental and checkpoint_mod:
                checkpoint_mod.save_checkpoint(
                    checkpoint_source, table,
                    last_max_id=max_id,
                    last_scan_timestamp=scan_ts,
                    row_count=rows_scanned,
                )

        finally:
            tcursor.close()
            tconn.close()
        return table_findings

    try:
        print(f"  [mysql] Connecting to {host}:{port}/{database}...")
        conn = pymysql.connect(**conn_kwargs)
        # Metadata queries return a handful of rows: use a buffered cursor.
        # With the connection's SSCursor, fetchone() in the PK/timestamp
        # lookups left the unbuffered result unread, so the next query
        # emitted "Previous unbuffered result was left incomplete".
        # Table data (_scan_table) keeps streaming through SSCursor.
        cursor = conn.cursor(pymysql.cursors.Cursor)
        _emit({
            'type': 'scan_progress',
            'source': f'mysql:{src_label}',
            'message': f'Connected to {host}:{port}/{database}',
            'timestamp': datetime.now().isoformat(),
        })

        # Get all tables and their text columns
        cursor.execute("SHOW TABLES")
        tables = [row[0] for row in cursor.fetchall()]
        print(f"  [mysql] Found {len(tables)} tables in database {database}")

        # Gather metadata: text columns + PK/timestamp info for incremental
        table_meta = {}  # table -> (columns, pk_col, ts_col)
        for table in tables:
            cursor.execute(
                "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                "WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s "
                "AND DATA_TYPE IN ('varchar','char','text','mediumtext','longtext','tinytext','enum','set') "
                "ORDER BY ORDINAL_POSITION",
                (database, table)
            )
            columns = [row[0] for row in cursor.fetchall()]
            if columns:
                pk_col = _get_pk_column(cursor, table) if incremental else None
                ts_col = _get_timestamp_column(cursor, table) if (incremental and not pk_col) else None
                table_meta[table] = (columns, pk_col, ts_col)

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
                pool.submit(_scan_table, tbl, cols, pk, ts): tbl
                for tbl, (cols, pk, ts) in table_meta.items()
            }
            for future in as_completed(futures):
                try:
                    all_findings.extend(future.result())
                except Exception as e:
                    tbl = futures[future]
                    print(f"  [mysql]   Error scanning {tbl}: {sanitize(str(e))}")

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
