"""S3 scanner against an in-memory fake bucket (no boto3 / LocalStack needed)."""
import hashlib
import importlib
import os
import sys
import types

import pytest

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")
CFG = {"access_key": "AK", "secret_key": "SK", "bucket_name": "poc-bucket"}


class FakeBucket:
    def __init__(self):
        self.objects = {}          # key -> bytes
        self.downloads = []
        self.fail_downloads = set()

    def put(self, key, body):
        self.objects[key] = body.encode() if isinstance(body, str) else body

    def etag(self, key):
        return '"' + hashlib.md5(self.objects[key]).hexdigest() + '"'  # nosec B324 - test ETag


@pytest.fixture
def bucket(monkeypatch, tmp_path):
    b = FakeBucket()

    class Paginator:
        def paginate(self, Bucket):
            assert Bucket == "poc-bucket"
            yield {"Contents": [{"Key": k, "Size": len(v), "ETag": b.etag(k)} for k, v in b.objects.items()]}

    class Client:
        def get_paginator(self, name):
            assert name == "list_objects_v2"
            return Paginator()

        def download_file(self, bucket, key, path):
            b.downloads.append(key)
            if key in b.fail_downloads:
                raise ConnectionError("read timeout")
            with open(path, "wb") as f:
                f.write(b.objects[key])

    monkeypatch.setitem(sys.modules, "boto3", types.SimpleNamespace(client=lambda *a, **k: Client()))
    monkeypatch.setitem(sys.modules, "botocore", types.ModuleType("botocore"))
    monkeypatch.setitem(sys.modules, "botocore.config", types.SimpleNamespace(Config=lambda **k: None))
    monkeypatch.setenv("SCAN_MAX_WORKERS", "1")
    import s3_scanner
    s3_scanner = importlib.reload(s3_scanner)
    monkeypatch.setattr(s3_scanner, "_ETAG_CACHE_DIR", str(tmp_path))
    b.scanner = s3_scanner
    return b


def _scan(bucket, **extra):
    return bucket.scanner.execute({**CFG, **extra}, FINGERPRINT, source_name="poc")


def test_scans_text_objects_and_skips_binaries_and_large(bucket, monkeypatch):
    bucket.put("hr/employees.csv", "name,ssn\njane,536-90-4399\n")
    bucket.put("notes", "contact jane.doe@example.com")          # no extension: scanned
    bucket.put("img/logo.png", "jane.doe@example.com")            # binary type: skipped
    bucket.put("big.log", "x" * 50)
    monkeypatch.setattr(bucket.scanner, "_MAX_FILE_SIZE", 40)     # big.log: too large
    found = {(f["pattern_name"], f["location"]) for f in _scan(bucket)}
    assert ("Social Security Number (SSN)", "hr/employees.csv") in found
    assert ("Email Address", "notes") in found
    assert sorted(bucket.downloads) == ["hr/employees.csv", "notes"]
    assert all(f["source_name"] == "poc" and f["bucket"] == "poc-bucket" for f in _scan(bucket, force_scan=True))


def test_etag_cache_skips_unchanged_and_rescans_changed(bucket):
    bucket.put("a.txt", "ssn 536-90-4399")
    bucket.put("b.txt", "nothing here")
    _scan(bucket)
    bucket.downloads.clear()
    assert _scan(bucket) == [] and bucket.downloads == []        # unchanged: cached
    bucket.put("b.txt", "now jane.doe@example.com")               # new content -> new ETag
    assert [f["location"] for f in _scan(bucket)] == ["b.txt"]
    assert bucket.downloads == ["b.txt"]
    bucket.downloads.clear()
    _scan(bucket, force_scan=True)
    assert sorted(bucket.downloads) == ["a.txt", "b.txt"]


def test_failed_download_is_retried_on_the_next_scan(bucket):
    bucket.put("a.txt", "ssn 536-90-4399")
    bucket.fail_downloads.add("a.txt")
    assert _scan(bucket) == []
    bucket.fail_downloads.clear()
    bucket.downloads.clear()
    # The object was never scanned, so it must not be cached as "unchanged"
    assert [f["location"] for f in _scan(bucket)] == ["a.txt"]
    assert bucket.downloads == ["a.txt"]


def test_missing_config_returns_no_findings(bucket):
    assert bucket.scanner.execute({"bucket_name": "poc-bucket"}, FINGERPRINT) == []
    assert bucket.scanner.execute({"access_key": "a", "secret_key": "b"}, FINGERPRINT) == []
