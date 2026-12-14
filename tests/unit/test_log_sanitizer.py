import pytest

from log_sanitizer import mask_match, redact_finding, sanitize

pytestmark = pytest.mark.unit


@pytest.mark.parametrize("value,expected", [
    ("4111111111111111", "41…11 (16 chars)"),
    ("123-45-6789", "12…89 (11 chars)"),
    ("secret1", "s… (7 chars)"),
    ("abc", "**** (3 chars)"),
])
def test_mask_match(value, expected):
    assert mask_match(value) == expected


def test_mask_match_never_contains_the_middle_of_the_value():
    key = "AKIAIOSFODNN7EXAMPLE"
    assert key[2:-2] not in mask_match(key)


def test_redact_finding_masks_matches_and_drops_sample_text():
    finding = {"pattern_name": "SSN", "matches": ["123-45-6789"], "sample_text": "ssn=123-45-6789", "table": "t"}
    red = redact_finding(finding)
    assert red == {"pattern_name": "SSN", "matches": ["12…89 (11 chars)"], "sample_text": "[redacted]", "table": "t"}
    assert finding["matches"] == ["123-45-6789"]  # original untouched (still used in memory)


def test_sanitize_masks_credentials_in_messages():
    msg = sanitize("connect mysql://root:hunter2@db failed, password=hunter2")
    assert "hunter2" not in msg
