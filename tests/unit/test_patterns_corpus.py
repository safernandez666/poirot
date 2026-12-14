"""
One realistic positive sample per built-in pattern, run through the real
scan path (scan_text: regex + validators + confidence).

Guards against regressions in the patterns, the matching code and any
performance optimisation (prefilters, batching, multiprocessing).
"""
import os

import pytest
import yaml

import scanner_base
from scanner_base import scan_text

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")


def luhn_complete(prefix, length):
    """Return a Luhn-valid number with the given prefix and length."""
    body = prefix + "0" * (length - len(prefix) - 1)
    total = 0
    for i, ch in enumerate(reversed(body)):
        n = int(ch)
        if i % 2 == 0:
            n = n * 2 - 9 if n * 2 > 9 else n * 2
        total += n
    return body + str((10 - total % 10) % 10)


VISA = luhn_complete("453201511283", 16)
MASTERCARD = luhn_complete("542523343010", 16)
AMEX = luhn_complete("3742454554", 15)
DISCOVER = luhn_complete("6011514433", 16)

# pattern name -> (text containing the value, expected full match)
CORPUS = {
    "Credit Card - Visa": (f"card={VISA};", VISA),
    "Credit Card - Mastercard": (f"pan {MASTERCARD} exp 12/29", MASTERCARD),
    "Credit Card - American Express": (f"amex {AMEX}", AMEX),
    "Credit Card - Discover": (f"discover {DISCOVER}", DISCOVER),
    "IBAN": ("transfer to GB82WEST12345698765432 today", "GB82WEST12345698765432"),
    # note: '=' belongs to the key alphabet, so "secret=<key>" would make a 41-char run
    "AWS Secret Key": ("aws secret: wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY ok",
                       "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"),
    "Private Key": ("-----BEGIN RSA PRIVATE KEY-----\nMIIEow", "-----BEGIN RSA PRIVATE KEY-----"),
    "AWS Access Key": ("key AKIAIOSFODNN7EXAMPLE used", "AKIAIOSFODNN7EXAMPLE"),
    "Generic Password": ("db password=SuperS3cret! retry", "password=SuperS3cret!"),
    "API Key": ("api_key: abcdefghijklmnopqrstuvwxyz123456", "api_key: abcdefghijklmnopqrstuvwxyz123456"),
    "JWT Token": ("Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk",
                  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    "URL with Credentials": ("see https://admin:hunter2@intranet.corp/x", "https://admin:hunter2@intranet.corp/x"),
    "Social Security Number (SSN)": ("ssn 536-90-4399", "536-90-4399"),
    "Email Address": ("contact jane.doe@example.com now", "jane.doe@example.com"),
    "Phone Number - US": ("call (415) 555-2671", "(415) 555-2671"),
    "Phone Number - International": ("tel +44 20 7946 0958", "+44 20 7946 0958"),
    # (kept below) US phone with parentheses and international with leading '+'
    # were never detected: \b before '(' or '+' needs a word char before it
    "IP Address - Private": ("host 10.20.30.40 down", "10.20.30.40"),
    "Bitcoin Address": ("send to 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"),
    "GitHub PAT": ("token ghp_" + "a1B2" * 9, "ghp_" + "a1B2" * 9),
    "GitHub OAuth Token": ("gho_" + "Z9y8" * 9, "gho_" + "Z9y8" * 9),
    "GitHub User-to-Server Token": ("ghu_" + "Q1w2" * 9, "ghu_" + "Q1w2" * 9),
    "GitHub Server-to-Server Token": ("ghs_" + "E3r4" * 9, "ghs_" + "E3r4" * 9),
    "GitHub Refresh Token": ("ghr_" + "T5y6" * 9, "ghr_" + "T5y6" * 9),
    "Slack Bot Token": ("xox" + "b-1234567890-1234567890123-abcdefghijklmnopqrstuvwx",
                        "xox" + "b-1234567890-1234567890123-abcdefghijklmnopqrstuvwx"),
    "Slack User Token": ("xox" + "p-1234567890-1234567890-1234567890-" + "ab12" * 8,
                         "xox" + "p-1234567890-1234567890-1234567890-" + "ab12" * 8),
    "Stripe Secret Key": ("sk_live_" + "4eC39HqLyjWDarjtT1zdp7dc", "sk_live_" + "4eC39HqLyjWDarjtT1zdp7dc"),
    "Stripe Publishable Key": ("pk_live_" + "TYooMQauvdEDq54NiTphI7jx", "pk_live_" + "TYooMQauvdEDq54NiTphI7jx"),
    "Stripe Restricted Key": ("rk_live_" + "9xYz8wVu7tSr6qPo5nMl4kJi", "rk_live_" + "9xYz8wVu7tSr6qPo5nMl4kJi"),
    "Google API Key": ("AIza" + "SyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY", "AIza" + "SyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY"),
    "Azure Connection String": (
        "DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=" + "A" * 86 + "==;EndpointSuffix=core",
        None),
    "npm Token": ("npm_" + "k8J7" * 9, "npm_" + "k8J7" * 9),
    "Twilio API Key": ("SK" + "0123456789abcdef" * 2, "SK" + "0123456789abcdef" * 2),
    "SendGrid API Key": ("SG." + "a" * 22 + "." + "b" * 43, "SG." + "a" * 22 + "." + "b" * 43),
    "HashiCorp Vault Token": ("hvs." + "CAESIJ7zZ3qXfQh2tq1Wn4Pm", "hvs." + "CAESIJ7zZ3qXfQh2tq1Wn4Pm"),
    "Database Connection String": ("DSN mysql://root:Passw0rd@db.internal:3306/app",
                                   "mysql://root:Passw0rd@db.internal:3306/app"),
    "Argentina DNI": ("dni 30.123.456", "30.123.456"),
    "Argentina CUIL/CUIT": ("cuit 20-12345678-9", "20-12345678-9"),
    "Brazil CPF": ("cpf 123.456.789-09", "123.456.789-09"),
}


@pytest.fixture(scope="module")
def patterns():
    with open(FINGERPRINT) as f:
        data = yaml.safe_load(f)
    return {name: {"regex": c["regex"], "compiled": __import__("re").compile(c["regex"]),
                   "severity": c.get("severity", "MEDIUM"), "validator": c.get("validator"),
                   "category": c.get("category", "")} for name, c in data.items()}


def test_corpus_covers_every_builtin_pattern(patterns):
    assert set(CORPUS) == set(patterns)


@pytest.mark.parametrize("name", sorted(CORPUS))
def test_builtin_pattern_detects_full_value(patterns, name):
    text, expected = CORPUS[name]
    hits = scan_text(text, {name: patterns[name]})
    assert hits, f"{name} not detected in {text!r}"
    if expected is not None:
        assert expected in hits[0]["matches"], hits[0]["matches"]
