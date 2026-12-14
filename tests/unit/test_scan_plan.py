"""The scan plan (combined prefilter + required literals) must never change results."""
import os
import sys
sys.path.insert(0, os.path.dirname(__file__))
import random
import re
import string

import pytest

import scanner_base
from scanner_base import _combinable, _required_literal, load_patterns, scan_text

from test_patterns_corpus import CORPUS

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")


def reference_scan(text, patterns):
    """Unoptimised scan: every pattern, no prefilters (same validators/confidence)."""
    plan = scanner_base._build_scan_plan(patterns)
    plan["combined"] = None
    plan["entries"] = [(n, i, c, "") for n, i, c, _ in plan["entries"]]
    key = id(patterns)
    saved = scanner_base._plans.get(key)
    scanner_base._plans[key] = plan
    try:
        return scan_text(text, patterns)
    finally:
        if saved is None:
            scanner_base._plans.pop(key, None)
        else:
            scanner_base._plans[key] = saved


def _norm(hits):
    return sorted((h["pattern_name"], tuple(h["matches"]), h["confidence"]) for h in hits)


def _texts():
    rnd = random.Random(7)
    alphabet = string.ascii_letters + string.digits + " .-_@:/+=()#$!\n"
    out = [t for t, _ in CORPUS.values()]
    out += ["", " ", "PRIVATE KEY", "ghp_short", "AKIA", "+", "@", "a@b", "4" * 16, "(415)", "x" * 500]
    out += ["".join(rnd.choice(alphabet) for _ in range(rnd.randint(1, 80))) for _ in range(3000)]
    # corpus values embedded in noise, and several in the same text
    values = [t for t, _ in CORPUS.values()]
    out += [" ".join(rnd.sample(values, 4)) + " " + "".join(rnd.choices(alphabet, k=40)) for _ in range(300)]
    return out


def test_optimised_scan_matches_reference():
    patterns = load_patterns(FINGERPRINT)
    for text in _texts():
        assert _norm(scan_text(text, patterns)) == _norm(reference_scan(text, patterns)), text


@pytest.mark.parametrize("regex,literal", [
    (r"\bghp_[A-Za-z0-9]{36}\b", "ghp_"),
    (r"-----BEGIN (RSA|EC) PRIVATE KEY-----", " PRIVATE KEY-----"),
    (r"(?i)password=\S+", ""),             # case-insensitive: no literal
    (r"(?:abc)?xyz", "xyz"),               # optional group isn't required
    (r"foo|barbaz", ""),                   # alternation: neither side required
    (r"(?:ab){2,}c", "ab"),                # repeated at least once
    (r"(?<!x)abc", "abc"),                 # lookbehind content isn't required
    (r"(?=zzz)a", "a"),
])
def test_required_literal(regex, literal):
    assert _required_literal(regex) == literal


def test_required_literal_is_always_in_matches():
    patterns = load_patterns(FINGERPRINT)
    for name, (text, _) in CORPUS.items():
        lit = _required_literal(patterns[name]["regex"])
        for m in re.finditer(patterns[name]["regex"], text):
            assert lit in m.group(0), (name, lit, m.group(0))


def test_global_flags_become_scoped_in_combined_regex():
    alt = _combinable(r"(?i)password=\S+")
    assert alt == r"(?:(?i:password=\S+))"
    assert re.search(alt + "|nope", "PASSWORD=x")


def test_patterns_with_backreferences_disable_combined_prefilter():
    patterns = {
        "dup": {"regex": r"(\w)\1", "compiled": re.compile(r"(\w)\1"), "severity": "LOW"},
        "x": {"regex": r"xyz", "compiled": re.compile("xyz"), "severity": "LOW"},
    }
    plan = scanner_base._build_scan_plan(patterns)
    assert plan["combined"] is None
    assert [h["pattern_name"] for h in scan_text("aa", patterns)] == ["dup"]


def test_plan_is_rebuilt_for_a_new_patterns_dict():
    a = {"x": {"regex": "abc", "compiled": re.compile("abc"), "severity": "LOW"}}
    b = {"y": {"regex": "abc", "compiled": re.compile("abc"), "severity": "LOW"}}
    assert scan_text("abc", a)[0]["pattern_name"] == "x"
    assert scan_text("abc", b)[0]["pattern_name"] == "y"
