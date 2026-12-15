"""Shared engine for file-based cloud sources (Google Drive, OneDrive).

A connector only lists files (RemoteFile) and knows how to download them;
this module filters, skips unchanged files, downloads in parallel,
extracts text (file_text) and turns pattern hits into findings.

Unchanged files are skipped using each file's version (Drive md5Checksum
or modifiedTime, OneDrive cTag), cached per source like the S3 ETag cache.
A file that fails to download or can't be read is never cached, so it is
retried on the next scan.
"""
import json
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime
from typing import Callable, Optional

from file_text import extract_text, is_supported
from log_sanitizer import sanitize
from scanner_base import build_finding, scan_batch

MAX_FILE_SIZE = 10 * 1024 * 1024
_CACHE_DIR = os.environ.get('ETAG_CACHE_DIR', '/app/data')
_CACHE_FILE = 'cloud_file_cache.json'


@dataclass
class RemoteFile:
    id: str
    name: str
    path: str
    size: int
    version: Optional[str]
    fetch: Callable[[], bytes]


def _cache_path():
    return os.path.join(_CACHE_DIR, _CACHE_FILE)


def _load_cache():
    try:
        with open(_cache_path()) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _save_cache(cache):
    os.makedirs(_CACHE_DIR, exist_ok=True)
    with open(_cache_path(), 'w') as f:
        json.dump(cache, f)


def scan_remote_files(data_source, source_name, files, patterns, fingerprint_path,
                      force_scan=False, event_callback=None):
    """Scan an iterable of RemoteFile; returns findings (one per pattern/file)."""
    label = f'{data_source}:{source_name or data_source}'
    cache_key = label
    cache = _load_cache()
    known = {} if force_scan else cache.get(cache_key, {})
    new_versions, todo = {}, []
    skipped = cached = failed = scanned = 0

    def emit(message):
        if event_callback:
            event_callback({'type': 'scan_progress', 'source': label, 'message': message,
                            'timestamp': datetime.now().isoformat()})

    for rf in files:
        if not is_supported(rf.name) or rf.size > MAX_FILE_SIZE:
            skipped += 1
            continue
        if rf.version and known.get(rf.id) == rf.version:
            cached += 1
            new_versions[rf.id] = rf.version
            continue
        todo.append(rf)

    def _scan_one(rf):
        try:
            data = rf.fetch()
        except Exception as e:
            print(f"  [{data_source}] Error downloading {rf.path}: {sanitize(str(e))}")
            return None
        if len(data) > MAX_FILE_SIZE:
            return []
        text = extract_text(data, rf.name)
        if text is None:
            print(f"  [{data_source}] Could not read {rf.path}")
            return None
        emit(f'Scanning {rf.path}')
        hits = scan_batch([(text, {'file_path': rf.path})], patterns, fingerprint_path)[0]
        return [build_finding(data_source, hit, source_name=source_name, file_id=rf.id,
                              file_name=rf.name, file_path=rf.path, location=rf.path)
                for hit in hits]

    findings = []
    workers = max(1, min(int(os.environ.get('SCAN_MAX_WORKERS', (os.cpu_count() or 2) * 4)), len(todo) or 1))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(_scan_one, rf): rf for rf in todo}
        for fut in as_completed(futures):
            rf = futures[fut]
            result = fut.result()
            if result is None:
                failed += 1
                continue
            scanned += 1
            findings.extend(result)
            if rf.version:
                new_versions[rf.id] = rf.version

    cache[cache_key] = new_versions
    try:
        _save_cache(cache)
    except OSError as e:
        print(f"  [{data_source}] Warning: could not save file cache: {sanitize(str(e))}")

    extra = f", {cached} unchanged" if cached else ""
    extra += f", {failed} failed (retried next scan)" if failed else ""
    print(f"  [{data_source}] {source_name}: scanned {scanned} files, skipped {skipped}{extra}, "
          f"found {len(findings)} matches")

    # One finding per (pattern, file)
    seen, unique = set(), []
    for f in findings:
        key = (f['pattern_name'], f['location'])
        if key not in seen:
            seen.add(key)
            unique.append(f)
    return unique
