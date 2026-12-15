"""
Native S3/S3-compatible scanner.

Replaces the hawk_scanner S3 command which doesn't support endpoint_url
(needed for LocalStack, MinIO, and other S3-compatible services).

Each object in the bucket is downloaded to a temp file, scanned line-by-line
against all fingerprint patterns, then deleted.
"""

import json
import re
import tempfile
import os
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
import boto3
from botocore.config import Config
from scanner_base import load_patterns, scan_batch, build_finding
from log_sanitizer import sanitize


# Text extensions we can scan; skip binaries
_SCANNABLE_EXTENSIONS = {
    '.txt', '.log', '.csv', '.json', '.xml', '.yaml', '.yml',
    '.conf', '.cfg', '.ini', '.env', '.md', '.sql', '.py',
    '.js', '.ts', '.html', '.htm', '.sh', '.bash', '.tf',
}

_MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
_ETAG_CACHE_DIR = os.environ.get('ETAG_CACHE_DIR', '/app/data')
_ETAG_CACHE_FILE = 's3_etag_cache.json'


def _etag_cache_path():
    return os.path.join(_ETAG_CACHE_DIR, _ETAG_CACHE_FILE)


def _load_etag_cache():
    """Load ETag cache from disk. Returns {bucket: {key: etag}}."""
    try:
        with open(_etag_cache_path()) as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def _save_etag_cache(cache):
    """Persist ETag cache to disk."""
    os.makedirs(_ETAG_CACHE_DIR, exist_ok=True)
    with open(_etag_cache_path(), 'w') as f:
        json.dump(cache, f)


_ETAG_RE = re.compile(r'^"?[a-f0-9]{32}(-\d+)?"?$')


def _valid_etag(etag):
    """Validate ETag format to prevent cache pollution."""
    return bool(etag and _ETAG_RE.match(etag))


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    """
    Scan an S3 / S3-compatible bucket for sensitive data patterns.

    config keys:
      access_key, secret_key, bucket_name  — required
      endpoint_url                          — optional (LocalStack, MinIO, …)
      region_name                           — default us-east-1
    """
    access_key  = config.get('access_key') or config.get('aws_access_key_id')
    secret_key  = config.get('secret_key') or config.get('aws_secret_access_key')
    bucket_name = config.get('bucket_name') or config.get('bucket')
    endpoint_url = config.get('endpoint_url')
    region = config.get('region_name', config.get('aws_region', 'us-east-1'))
    auth_method = config.get('auth_method', 'access_key')  # 'access_key' | 'iam_role'
    force_scan = config.get('force_scan', False)  # skip ETag cache when True

    if not bucket_name:
        print(f"  [s3] Missing required config (bucket_name) for {source_name or 'unknown'}")
        return []

    # For access_key auth, explicit credentials are required
    if auth_method != 'iam_role' and not (access_key and secret_key):
        print(f"  [s3] Missing access_key/secret_key for {source_name or 'unknown'}. Use auth_method=iam_role to use instance profile.")
        return []

    patterns = load_patterns(fingerprint_path)
    src_label = source_name or 's3'

    def _emit(event):
        if event_callback:
            event_callback(event)

    boto_kwargs = dict(
        region_name=region,
        config=Config(signature_version='s3v4'),
    )
    # Only pass explicit credentials when using access key auth
    if auth_method != 'iam_role' and access_key and secret_key:
        boto_kwargs['aws_access_key_id'] = access_key
        boto_kwargs['aws_secret_access_key'] = secret_key
    if endpoint_url:
        boto_kwargs['endpoint_url'] = endpoint_url

    try:
        s3 = boto3.client('s3', **boto_kwargs)
        paginator = s3.get_paginator('list_objects_v2')
        _emit({
            'type': 'scan_progress',
            'source': f's3:{src_label}',
            'message': f'Connected to bucket {bucket_name}',
            'timestamp': datetime.now().isoformat(),
        })
    except Exception as e:
        print(f"  [s3] Failed to connect to bucket {bucket_name}: {sanitize(str(e))}")
        return []

    findings = []
    scanned = 0
    skipped = 0
    cached = 0
    failed = 0

    # Load ETag cache for this bucket
    etag_cache = _load_etag_cache()
    bucket_cache = etag_cache.get(bucket_name, {}) if not force_scan else {}
    new_etags = {}  # keys scanned this run

    def _download_and_scan(key, ext):
        """Download and scan a single S3 object. Thread-safe.
        Returns its findings, or None if it could not be scanned."""
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext or '.tmp') as tmp:
            tmp_path = tmp.name
        try:
            s3.download_file(bucket_name, key, tmp_path)
            _emit({
                'type': 'scan_progress',
                'source': f's3:{src_label}',
                'message': f'Scanning {key}',
                'timestamp': datetime.now().isoformat(),
            })
            with open(tmp_path, 'r', errors='replace') as f:
                text = f.read()
            # Regex work runs in the worker pool; this thread keeps downloading
            hits = scan_batch([(text, {'file_path': key})], patterns, fingerprint_path)[0]
            file_findings = []
            for hit in hits:
                file_findings.append(build_finding(
                    's3', hit,
                    source_name=source_name,
                    bucket=bucket_name,
                    file_path=key,
                    location=key,
                ))
            return file_findings
        except Exception as e:
            print(f"  [s3] Error scanning {key}: {sanitize(str(e))}")
            return None  # not scanned: must not be cached as up to date
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

    try:
        # Collect scannable objects first, skip unchanged (same ETag)
        scannable = []
        for page in paginator.paginate(Bucket=bucket_name):
            for obj in page.get('Contents', []):
                key = obj['Key']
                size = obj.get('Size', 0)
                etag = obj.get('ETag', '')
                ext = os.path.splitext(key)[1].lower()
                if ext and ext not in _SCANNABLE_EXTENSIONS:
                    skipped += 1
                    continue
                if size > _MAX_FILE_SIZE:
                    skipped += 1
                    continue
                # Validate ETag format to prevent cache pollution
                if not _valid_etag(etag):
                    etag = ''
                # ETag cache: skip if unchanged since last scan
                if not force_scan and etag and bucket_cache.get(key) == etag:
                    cached += 1
                    new_etags[key] = etag  # keep in cache
                    continue
                scannable.append((key, ext, etag))

        # Download and scan in parallel (I/O-bound: 4 * CPU cores, overridable)
        _cpu = os.cpu_count() or 2
        _default = min(_cpu * 4, len(scannable)) if scannable else 1
        max_workers = int(os.environ.get('SCAN_MAX_WORKERS', _default)) if scannable else 1
        max_workers = max(1, min(max_workers, len(scannable)))
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = {pool.submit(_download_and_scan, key, ext): (key, etag) for key, ext, etag in scannable}
            for future in as_completed(futures):
                try:
                    file_findings = future.result()
                    if file_findings is None:
                        failed += 1
                        continue
                    findings.extend(file_findings)
                    scanned += 1
                    # Update ETag cache for scanned file
                    fkey, fetag = futures[future]
                    if fetag and _valid_etag(fetag):
                        new_etags[fkey] = fetag
                except Exception as e:
                    print(f"  [s3] Error: {sanitize(str(e))}")

        # Persist updated ETag cache
        if new_etags:
            etag_cache[bucket_name] = new_etags
            try:
                _save_etag_cache(etag_cache)
            except Exception as e:
                print(f"  [s3] Warning: could not save ETag cache: {sanitize(str(e))}")

    except Exception as e:
        print(f"  [s3] Error listing bucket {bucket_name}: {sanitize(str(e))}")
        return findings

    cache_msg = f", {cached} cached (unchanged)" if cached else ""
    failed_msg = f", {failed} failed (retried next scan)" if failed else ""
    print(f"  [s3] {bucket_name}: scanned {scanned} files, skipped {skipped}{cache_msg}{failed_msg}, found {len(findings)} matches")

    if output_file:
        with open(output_file, 'w') as f:
            json.dump(findings, f, indent=2)

    return findings
