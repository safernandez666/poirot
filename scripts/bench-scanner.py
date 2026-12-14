#!/usr/bin/env python3
"""
Benchmark the scanner's matching engine (scan_text) on synthetic data.

    python scripts/bench-scanner.py [--rows 5000] [--cols 10] [--blob-mb 5]

Reports:
  * DB-like workload: rows x cols short cells (what MySQL/Oracle/MSSQL do)
  * file-like workload: one large text blob (what S3 does per object)

Uses the real fingerprint.yml and the real scan path (regex, validators,
confidence). Data is deterministic (fixed seed) so runs are comparable.
"""
import argparse
import os
import random
import string
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "hawk-scanner"))
os.environ.setdefault("HITS_DATA_DIR", tempfile.mkdtemp())

import scanner_base  # noqa: E402


def make_cell(rnd):
    r = rnd.random()
    if r < 0.02:
        return "4532015112830366"
    if r < 0.04:
        return f"{rnd.randint(100, 899)}-{rnd.randint(10, 99)}-{rnd.randint(1000, 9999)}"
    if r < 0.06:
        return f"user{rnd.randint(1, 999)}@example.com"
    if r < 0.5:
        return str(rnd.randint(1, 10 ** 6))
    words = ("".join(rnd.choices(string.ascii_lowercase, k=rnd.randint(3, 10))) for _ in range(rnd.randint(1, 12)))
    return " ".join(words)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rows", type=int, default=5000)
    ap.add_argument("--cols", type=int, default=10)
    ap.add_argument("--blob-mb", type=float, default=5)
    ap.add_argument("--repeat", type=int, default=3, help="best of N runs")
    ap.add_argument("--concurrent", action="store_true",
                    help="simulate the scanners: 4 tables / 8 files scanned from threads via the worker pool")
    args = ap.parse_args()
    if args.concurrent:
        return concurrent_bench(args)

    patterns = scanner_base.load_patterns(os.path.join(ROOT, "hawk-scanner", "fingerprint.yml"))
    rnd = random.Random(1)
    rows = [[make_cell(rnd) for _ in range(args.cols)] for _ in range(args.rows)]
    cols = [f"c{i}" for i in range(args.cols)]
    blob_rows = []
    size = 0
    while size < args.blob_mb * 1_000_000:
        line = " ".join(make_cell(rnd) for _ in range(args.cols))
        blob_rows.append(line)
        size += len(line) + 1
    blob = "\n".join(blob_rows)

    def db_workload():
        hits = 0
        for row in rows:
            for col, value in zip(cols, row):
                hits += len(scanner_base.scan_text(value, patterns, context={"column_name": col}))
        return hits

    def file_workload():
        return len(scanner_base.scan_text(blob, patterns, context={"file_path": "bench.txt"}))

    for label, fn, unit, amount in (
        ("DB cells", db_workload, "cells/s", args.rows * args.cols),
        ("file blob", file_workload, "MB/s", len(blob) / 1e6),
    ):
        best, hits = float("inf"), 0
        for _ in range(args.repeat):
            t = time.perf_counter()
            hits = fn()
            best = min(best, time.perf_counter() - t)
        print(f"{label:10} {best:7.3f}s  {amount / best:12,.1f} {unit}  ({hits} hits)")


def concurrent_bench(args):
    """Tables and files scanned from I/O threads, as mysql_scanner / s3_scanner do."""
    from concurrent.futures import ThreadPoolExecutor
    fp = os.path.join(ROOT, "hawk-scanner", "fingerprint.yml")
    patterns = scanner_base.load_patterns(fp)
    rnd = random.Random(2)
    cols = [f"c{i}" for i in range(args.cols)]
    tables = [[[make_cell(rnd) for _ in cols] for _ in range(args.rows)] for _ in range(4)]
    files = [" ".join(make_cell(rnd) for _ in range(120_000)) for _ in range(8)]
    scanner_base.start_scan_pool()
    print(f"worker processes: {scanner_base.SCAN_PROCESSES if scanner_base._pool else 'none (in-process)'}")

    def scan_table(rows):
        n = 0
        for i in range(0, len(rows), 1000):  # fetchmany(1000)
            batch = [cell for row in rows[i:i + 1000] for cell in zip(cols, row)]
            n += len(scanner_base.scan_cells(batch, patterns, fp))
        return n

    def scan_file(text):
        return len(scanner_base.scan_batch([(text, {"file_path": "f"})], patterns, fp)[0])

    for label, fn, work, unit, amount in (
        ("4 tables", scan_table, tables, "cells/s", 4 * args.rows * args.cols),
        ("8 files", scan_file, files, "MB/s", sum(map(len, files)) / 1e6),
    ):
        best = float("inf")
        for _ in range(args.repeat):
            t = time.perf_counter()
            with ThreadPoolExecutor(max_workers=len(work)) as ex:
                list(ex.map(fn, work))
            best = min(best, time.perf_counter() - t)
        print(f"{label:10} {best:7.3f}s  {amount / best:12,.1f} {unit}")
    scanner_base.shutdown_scan_pool()


if __name__ == "__main__":
    main()
