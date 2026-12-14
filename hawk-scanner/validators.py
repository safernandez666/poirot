#!/usr/bin/env python3
"""
Post-match validators for Poirot DSPM scanner.

Each validator receives a matched string and returns True if the match
is likely a true positive, False if it should be discarded.
"""

import hmac
import math
import re


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

_VALIDATORS = {}


def register(name):
    """Decorator to register a validator function by name."""
    def wrapper(fn):
        _VALIDATORS[name] = fn
        return fn
    return wrapper


def get_validator(name):
    """Return a validator function by name, or None if not found."""
    return _VALIDATORS.get(name)


# ---------------------------------------------------------------------------
# Credit Card — Luhn algorithm
# ---------------------------------------------------------------------------

@register('luhn_check')
def luhn_check(match_str: str) -> bool:
    """Validate a credit card number using the Luhn algorithm."""
    digits = re.sub(r'[\s\-]', '', match_str)
    if not digits.isdigit() or len(digits) < 12:
        return False

    total = 0
    reverse = digits[::-1]
    for i, ch in enumerate(reverse):
        n = int(ch)
        if i % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n

    return total % 10 == 0


# ---------------------------------------------------------------------------
# SSN — range validation
# ---------------------------------------------------------------------------

@register('ssn_range_check')
def ssn_range_check(match_str: str) -> bool:
    """
    Validate US Social Security Number ranges.
    Invalid: area 000, 666, 900-999; group 00; serial 0000.
    """
    parts = match_str.split('-')
    if len(parts) != 3:
        return False

    area, group, serial = parts
    if not (area.isdigit() and group.isdigit() and serial.isdigit()):
        return False

    area_num = int(area)
    group_num = int(group)
    serial_num = int(serial)

    if area_num == 0 or area_num == 666 or area_num >= 900:
        return False
    if group_num == 0:
        return False
    if serial_num == 0:
        return False

    # Known invalid/example SSNs used in documentation and testing
    known_invalid = {
        '078-05-1120',  # Woolworth wallet SSN (widely publicized)
        '219-09-9999',  # SSA advertising SSN
        '123-45-6789',  # Common example/placeholder
    }
    if match_str in known_invalid:
        return False

    return True


# ---------------------------------------------------------------------------
# AWS Secret Key — Shannon entropy
# ---------------------------------------------------------------------------

@register('aws_secret_key_entropy')
def aws_secret_key_entropy(match_str: str) -> bool:
    """
    Check Shannon entropy of a potential AWS secret key.
    Real AWS secret keys have high entropy (typically > 4.5).
    Low entropy strings are likely UUIDs, hashes, or padding.
    """
    s = match_str.strip()
    if len(s) < 20:
        return False

    entropy = _shannon_entropy(s)
    return entropy > 4.5


def _shannon_entropy(s: str) -> float:
    """Calculate Shannon entropy of a string."""
    if not s:
        return 0.0
    length = len(s)
    freq = {}
    for ch in s:
        freq[ch] = freq.get(ch, 0) + 1
    return -sum(
        (count / length) * math.log2(count / length)
        for count in freq.values()
    )


# ---------------------------------------------------------------------------
# IBAN — ISO 7064 Mod 97-10
# ---------------------------------------------------------------------------

@register('iban_check')
def iban_check(match_str: str) -> bool:
    """
    Validate IBAN using ISO 7064 Mod 97-10 check digits.
    Move first 4 chars to end, convert letters to numbers (A=10..Z=35),
    result mod 97 must equal 1.
    """
    iban = re.sub(r'\s', '', match_str).upper()
    if len(iban) < 5:
        return False

    # Country code must be 2 letters, followed by 2 check digits
    if not (iban[0:2].isalpha() and iban[2:4].isdigit()):
        return False

    # Move first 4 chars to end
    rearranged = iban[4:] + iban[:4]

    # Convert letters to numbers
    numeric_str = ''
    for ch in rearranged:
        if ch.isdigit():
            numeric_str += ch
        elif ch.isalpha():
            numeric_str += str(ord(ch) - ord('A') + 10)
        else:
            return False

    try:
        return int(numeric_str) % 97 == 1
    except (ValueError, OverflowError):
        return False


# ---------------------------------------------------------------------------
# Bitcoin — Base58Check validation
# ---------------------------------------------------------------------------

_BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'


@register('bitcoin_base58check')
def bitcoin_base58check(match_str: str) -> bool:
    """
    Validate a Bitcoin address using Base58Check.
    Decodes the address and verifies the 4-byte checksum (double SHA-256).
    """
    import hashlib

    addr = match_str.strip()
    if not addr or addr[0] not in ('1', '3'):
        return False

    # Decode base58
    try:
        n = 0
        for ch in addr:
            idx = _BASE58_ALPHABET.index(ch)
            n = n * 58 + idx
    except ValueError:
        return False

    # Convert to 25 bytes
    try:
        raw = n.to_bytes(25, byteorder='big')
    except OverflowError:
        return False

    payload = raw[:-4]
    checksum = raw[-4:]

    h1 = hashlib.sha256(payload).digest()
    h2 = hashlib.sha256(h1).digest()

    return hmac.compare_digest(h2[:4], checksum)


# ---------------------------------------------------------------------------
# Database Connection String — password in URL
# ---------------------------------------------------------------------------

@register('has_password_in_url')
def has_password_in_url(match_str: str) -> bool:
    """
    Validate that a database connection string URL contains a real password.
    Rejects placeholder passwords like 'password', 'xxx', 'changeme', etc.
    """
    # Extract the password portion from scheme://user:password@host
    m = re.search(r'://[^:]+:([^@]+)@', match_str)
    if not m:
        return False

    password = m.group(1)

    # Reject common placeholders
    placeholders = {
        'password', 'pass', 'passwd', 'secret', 'changeme',
        'xxx', 'xxxx', 'xxxxx', 'your_password', 'your-password',
        '<password>', '{password}', '${PASSWORD}', 'example',
        'test', 'admin', 'root', '123456',
    }
    if password.lower() in placeholders:
        return False

    # Reject very short passwords (likely placeholders)
    if len(password) < 4:
        return False

    return True
