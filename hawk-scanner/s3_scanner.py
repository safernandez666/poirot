"""
Native S3/S3-compatible scanner.

Replaces the hawk_scanner S3 command which doesn't support endpoint_url
(needed for LocalStack, MinIO, and other S3-compatible services).

Each object in the bucket is downloaded to a temp file, scanned line-by-line
against all fingerprint patterns, then deleted.
"""

import re
import json
import tempfile
import os
import yaml
from datetime import datetime
import boto3
from botocore.config import Config
from safe_regex import safe_findall
from log_sanitizer import sanitize


# Text extensions we can scan; skip binaries
_SCANNABLE_EXTENSIONS = {
    '.txt', '.log', '.csv', '.json', '.xml', '.yaml', '.yml',
    '.conf', '.cfg', '.ini', '.env', '.md', '.sql', '.py',
    '.js', '.ts', '.html', '.htm', '.sh', '.bash', '.tf',
}

_MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


def _load_patterns(fingerprint_path):
    """Load patterns from fingerprint.yml — supports both flat and structured formats."""
    with open(fingerprint_path, 'r') as f:
        data = yaml.safe_load(f)

    patterns = {}
    for name, val in data.items():
        if isinstance(val, dict) and 'regex' in val:
            patterns[name] = {
                'regex': val['regex'],
                'severity': val.get('severity', 'MEDIUM'),
            }
        elif isinstance(val, str):
            patterns[name] = {'regex': val, 'severity': 'MEDIUM'}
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

    if not bucket_name:
        print(f"  [s3] Missing required config (bucket_name) for {source_name or 'unknown'}")
        return []

    # For access_key auth, explicit credentials are required
    if auth_method != 'iam_role' and not (access_key and secret_key):
        print(f"  [s3] Missing access_key/secret_key for {source_name or 'unknown'}. Use auth_method=iam_role to use instance profile.")
        return []

    patterns = _load_patterns(fingerprint_path)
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

    try:
        for page in paginator.paginate(Bucket=bucket_name):
            for obj in page.get('Contents', []):
                key = obj['Key']
                size = obj.get('Size', 0)

                # Only scan text-like files
                ext = os.path.splitext(key)[1].lower()
                if ext and ext not in _SCANNABLE_EXTENSIONS:
                    skipped += 1
                    continue
                if size > _MAX_FILE_SIZE:
                    skipped += 1
                    continue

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

                    hits = _scan_text(text, patterns)
                    for hit in hits:
                        findings.append({
                            'data_source': 's3',
                            'source': source_name or 's3',
                            'bucket': bucket_name,
                            'file_path': key,
                            'location': key,
                            'pattern_name': hit['pattern_name'],
                            'severity': hit['severity'],
                            'matches': hit['matches'],
                            'sample_text': hit['sample_text'],
                        })
                    scanned += 1
                except Exception as e:
                    print(f"  [s3] Error scanning {key}: {sanitize(str(e))}")
                finally:
                    try:
                        os.unlink(tmp_path)
                    except OSError:
                        pass

    except Exception as e:
        print(f"  [s3] Error listing bucket {bucket_name}: {sanitize(str(e))}")
        return findings

    print(f"  [s3] {bucket_name}: scanned {scanned} files, skipped {skipped}, found {len(findings)} matches")

    if output_file:
        with open(output_file, 'w') as f:
            json.dump(findings, f, indent=2)

    return findings
