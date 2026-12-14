import os
import random
import string
import sys

import pytest

sys.path.insert(0, os.path.dirname(__file__))
import scanner_base  # noqa: E402
from scanner_base import load_patterns, scan_batch, scan_cells, scan_text  # noqa: E402
from test_patterns_corpus import CORPUS  # noqa: E402

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml"))


@pytest.fixture
def pool(monkeypatch):
    monkeypatch.setattr(scanner_base, "SCAN_PROCESSES", 2)
    monkeypatch.setattr(scanner_base, "POOL_MIN_CHARS", 1)
    monkeypatch.setattr(scanner_base, "POOL_CHUNK_CHARS", 2_000)
    monkeypatch.setattr(scanner_base, "_pool_broken", False)
    yield
    scanner_base.shutdown_scan_pool()


def _items():
    rnd = random.Random(3)
    values = [t for t, _ in CORPUS.values()]
    noise = string.ascii_letters + string.digits + " .-@:/"
    items = [(t, {"column_name": "c"}) for t in values]
    items += [("".join(rnd.choices(noise, k=rnd.randint(5, 60))), {"column_name": "n"}) for _ in range(500)]
    rnd.shuffle(items)
    return items


def _norm(results):
    return [sorted((h["pattern_name"], tuple(h["matches"])) for h in hits) for hits in results]


def test_pool_results_match_in_process_scan(pool):
    patterns = load_patterns(FINGERPRINT)
    items = _items()
    expected = [scan_text(t, patterns, context=c) for t, c in items]
    got = scan_batch(items, patterns, FINGERPRINT)
    assert scanner_base._pool is not None  # really used the workers
    assert _norm(got) == _norm(expected)


def test_hit_counts_are_recorded_in_parent(pool):
    patterns = load_patterns(FINGERPRINT)
    before = scanner_base.get_hit_counts().get("IBAN", 0)
    scan_batch([(CORPUS["IBAN"][0], {})] * 3, patterns, FINGERPRINT)
    assert scanner_base.get_hit_counts().get("IBAN", 0) == before + 3


def test_scan_cells_skips_none_and_keeps_columns():
    patterns = load_patterns(FINGERPRINT)
    out = scan_cells([("iban", CORPUS["IBAN"][0]), ("empty", None), ("note", "nothing here")], patterns)
    assert [col for col, _ in out] == ["iban"]
    assert out[0][1][0]["pattern_name"] == "IBAN"


def test_falls_back_to_in_process_when_pool_cannot_start(pool, monkeypatch, capsys):
    def boom():
        raise OSError("no fork for you")
    monkeypatch.setattr(scanner_base, "_make_pool", boom)
    patterns = load_patterns(FINGERPRINT)
    got = scan_batch([(CORPUS["IBAN"][0], {})], patterns, FINGERPRINT)
    assert got[0][0]["pattern_name"] == "IBAN"
    assert scanner_base._pool_broken


def test_small_batches_stay_in_process(monkeypatch):
    monkeypatch.setattr(scanner_base, "SCAN_PROCESSES", 2)
    monkeypatch.setattr(scanner_base, "_make_pool", lambda: (_ for _ in ()).throw(AssertionError("pool used")))
    patterns = load_patterns(FINGERPRINT)
    assert scan_batch([("short text", {})], patterns, FINGERPRINT) == [[]]


@pytest.mark.parametrize("limit,cpus,expected", [
    (None, 16, 8),   # no quota: all cores, capped at 8
    (0.5, 16, 1),    # k8s limit 500m -> in-process
    (2.0, 16, 2),
    (4.0, 2, 2),     # quota above affinity
])
def test_default_scan_processes_honours_cgroup_quota(monkeypatch, limit, cpus, expected):
    monkeypatch.setattr(scanner_base, "_cgroup_cpu_limit", lambda: limit)
    monkeypatch.setattr(scanner_base.os, "sched_getaffinity", lambda pid: set(range(cpus)), raising=False)
    assert scanner_base._default_scan_processes() == expected
