#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Oracle database scanner for Poirot DSPM.
Connects in thin mode (no Instant Client needed), lists accessible tables in the
given schema, scans every scannable column for sensitive-data patterns.
Supports incremental scanning via checkpoint tracking.
"""

import json
import os
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
from scanner_base import load_patterns, scan_cells, build_finding
from log_sanitizer import sanitize


def _q(name):
    """Oracle quoted identifier (double quotes doubled).

    Table/column names come from the catalog, not from user input, but a name
    containing the quote character must not break out of the identifier.
    """
    return '"' + str(name).replace('"', '""') + '"'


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
      incremental   — enable incremental scanning (default true)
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
    incremental = str(config.get('incremental', 'true')).lower() not in ('false', '0', 'no')

    if not host or not user or not password:
        print("  [oracle] Missing required fields: host, user, password")
        return []
    if not service_name and not sid:
        print("  [oracle] Missing service_name or sid")
        return []

    patterns = load_patterns(fingerprint_path)
    all_findings = []
    src_label = source_name or 'oracle'
    checkpoint_source = f'oracle:{src_label}'

    # Initialize checkpoint system
    checkpoint_mod = None
    if incremental:
        try:
            import checkpoint_manager
            checkpoint_manager.init_checkpoints()
            checkpoint_mod = checkpoint_manager
            print("  [oracle] Incremental scanning enabled")
        except Exception as e:
            print(f"  [oracle] Checkpoint init failed, doing full scan: {e}")
            incremental = False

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

        # Gather table metadata (columns, types) + incremental info on main connection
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
            if not col_info:
                continue

            # Find ROWID-friendly numeric PK or timestamp column for incremental
            pk_col = None
            ts_col = None
            if incremental:
                # Look for a numeric primary key (single-column, number type)
                cursor.execute(
                    """SELECT cols.column_name
                       FROM all_constraints cons
                       JOIN all_cons_columns cols
                         ON cons.constraint_name = cols.constraint_name
                         AND cons.owner = cols.owner
                       JOIN all_tab_columns tc
                         ON tc.owner = cols.owner
                         AND tc.table_name = cols.table_name
                         AND tc.column_name = cols.column_name
                       WHERE cons.owner = :sch AND cons.table_name = :tbl
                         AND cons.constraint_type = 'P'
                         AND tc.data_type = 'NUMBER'
                       ORDER BY cols.position""",
                    sch=schema, tbl=table
                )
                pk_rows = cursor.fetchall()
                if len(pk_rows) == 1:
                    pk_col = pk_rows[0][0]

                if not pk_col:
                    # Fallback: timestamp column
                    cursor.execute(
                        """SELECT column_name FROM all_tab_columns
                           WHERE owner = :sch AND table_name = :tbl
                             AND data_type IN ('DATE','TIMESTAMP(6)','TIMESTAMP')
                             AND LOWER(column_name) IN ('updated_at','modified_at','last_modified','update_time')
                           ORDER BY column_id""",
                        sch=schema, tbl=table
                    )
                    ts_row = cursor.fetchone()
                    ts_col = ts_row[0] if ts_row else None

            table_meta[table] = (col_info, pk_col, ts_col)

        cursor.close()
        conn.close()

        # Connection params for per-thread connections
        conn_kwargs = dict(user=user, password=password, dsn=dsn)

        def _scan_table(table, col_info, pk_col, ts_col):
            """Scan a single table in its own connection. Thread-safe."""
            columns = [row[0] for row in col_info]
            col_types = {row[0]: row[1] for row in col_info}
            table_findings = []

            # Check for checkpoint
            checkpoint = None
            if incremental and checkpoint_mod:
                checkpoint = checkpoint_mod.get_checkpoint(checkpoint_source, table)

            incremental_mode = None
            where_clause = ''
            where_bind = {}

            if checkpoint and pk_col and checkpoint.get('last_max_id') is not None:
                where_clause = f'WHERE {_q(pk_col)} > :last_id'
                where_bind = {'last_id': checkpoint['last_max_id']}
                incremental_mode = 'pk'
            elif checkpoint and ts_col and checkpoint.get('last_scan_timestamp'):
                where_clause = f"WHERE {_q(ts_col)} > TO_TIMESTAMP(:last_ts, 'YYYY-MM-DD\"T\"HH24:MI:SS.FF')"
                where_bind = {'last_ts': checkpoint['last_scan_timestamp']}
                incremental_mode = 'timestamp'

            mode_label = f' (incremental:{incremental_mode})' if incremental_mode else ' (full)'
            _emit({
                'type': 'scan_progress',
                'source': f'oracle:{src_label}',
                'message': f'Scanning table {table} ({len(columns)} columns){mode_label}',
                'timestamp': datetime.now().isoformat(),
            })

            select_cols = []
            for col in columns:
                if col_types.get(col) in ('CLOB', 'NCLOB'):
                    select_cols.append(f'DBMS_LOB.SUBSTR({_q(col)}, 4000, 1)')
                else:
                    select_cols.append(f'{_q(col)}')

            # Include PK column for tracking max_id
            pk_in_select = False
            if pk_col and pk_col not in columns:
                select_cols.insert(0, f'{_q(pk_col)}')
                pk_in_select = True

            # The checkpoint is the highest PK seen, so rows must come in PK
            # order: with a row limit and no ORDER BY the database may return
            # any subset, and rows below the new checkpoint that weren't in it
            # would never be scanned.
            order_clause = f'ORDER BY {_q(pk_col)}' if pk_col else ''
            tconn = oracledb.connect(**conn_kwargs)
            tcursor = tconn.cursor()
            try:
                if limit_rows > 0:
                    query = f'SELECT {", ".join(select_cols)} FROM {_q(schema)}.{_q(table)} {where_clause} {order_clause} FETCH FIRST {int(limit_rows)} ROWS ONLY'
                else:
                    query = f'SELECT {", ".join(select_cols)} FROM {_q(schema)}.{_q(table)} {where_clause} {order_clause}'
                tcursor.execute(query, **where_bind) if where_bind else tcursor.execute(query)
                tcursor.arraysize = batch_size
            except Exception as tbl_err:
                print(f"  [oracle]   Skip {table}: {tbl_err}")
                tcursor.close()
                tconn.close()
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
                    # Track max PK
                    if pk_in_select:
                        pk_val = row[0]
                        data_row = row[1:]
                        if pk_val is not None and (max_id is None or pk_val > max_id):
                            max_id = pk_val
                    elif pk_col and pk_col in columns:
                        pk_idx = columns.index(pk_col)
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

            tcursor.close()
            tconn.close()
            return table_findings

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
