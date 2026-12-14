import os
import re
import time

import pytest
import yaml

import safe_regex
from safe_regex import safe_findall, sandboxed_finditer, validate_regex

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")


def _builtin_patterns():
    with open(FINGERPRINT) as f:
        return yaml.safe_load(f)


@pytest.mark.parametrize("name,cfg", list(_builtin_patterns().items()))
def test_builtin_patterns_pass_validation(name, cfg):
    ok, err = validate_regex(cfg["regex"])
    assert ok, f"{name}: {err}"


@pytest.mark.parametrize("pattern", [
    r"\w*\s*\w*\s*\w*\s*=",  # adjacent quantifiers: bypassed the old heuristics
    r"(a+)+b",                # nested quantifier
    r"(a|aa)*c",              # overlapping alternation
    r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b",  # old quadratic Email
])
def test_redos_patterns_are_rejected(pattern):
    ok, err = validate_regex(pattern)
    assert not ok
    assert err


@pytest.mark.parametrize("pattern,msg", [("", "empty"), ("(", "Invalid"), ("a" * 501, "too long")])
def test_invalid_patterns(pattern, msg):
    ok, err = validate_regex(pattern)
    assert not ok and msg in err


def test_sandbox_returns_matches_and_groups():
    matches, total = sandboxed_finditer(r"(\d{3})-(\d{2})", "123-45 x 987-65")
    assert total == 2
    assert [m.group(0) for m in matches] == ["123-45", "987-65"]
    assert matches[0].groups() == ("123", "45")
    assert (matches[1].start(), matches[1].end()) == (9, 15)


def test_sandbox_caps_returned_matches_but_counts_all():
    matches, total = sandboxed_finditer(r"\d", "1" * 300, max_matches=10)
    assert len(matches) == 10 and total == 300


def test_sandbox_kills_runaway_regex_without_blocking_caller():
    start = time.time()
    with pytest.raises(TimeoutError):
        sandboxed_finditer(r"\w*\s*\w*\s*\w*\s*=", "a" * 10_000, timeout=1)
    assert time.time() - start < 3


def test_sandbox_rejects_bad_syntax_and_huge_text():
    with pytest.raises(re.error):
        sandboxed_finditer("(", "x")
    with pytest.raises(ValueError):
        sandboxed_finditer("a", "a" * (safe_regex.MAX_SANDBOX_TEXT + 1))


def test_safe_findall_returns_full_matches_even_with_groups_and_caches():
    assert safe_findall(r"\d+", "a 12 b 345") == ["12", "345"]
    # re.findall would return ["password"] here
    assert safe_findall(r"(?i)(password|pwd)\s*=\s*\S+", "x password=abc") == ["password=abc"]
    assert safe_regex.get_compiled(r"\d+") is safe_regex.get_compiled(r"\d+")
