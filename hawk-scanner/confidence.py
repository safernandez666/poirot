#!/usr/bin/env python3
"""
Confidence scoring engine for Poirot DSPM.

Calculates a 0.0-1.0 confidence score for each finding based on
multiple signals: regex match, validator result, pattern prefix
specificity, column name hints, and known test data.
"""

import re

# Patterns with unique prefixes that are extremely unlikely to be false positives
_HIGH_SPECIFICITY_PATTERNS = {
    'GitHub PAT', 'GitHub OAuth Token', 'GitHub User-to-Server Token',
    'GitHub Server-to-Server Token', 'GitHub Refresh Token',
    'Slack Bot Token', 'Slack User Token',
    'Stripe Secret Key', 'Stripe Publishable Key', 'Stripe Restricted Key',
    'Google API Key', 'Azure Connection String',
    'npm Token', 'Twilio API Key', 'SendGrid API Key',
    'HashiCorp Vault Token',
    'Private Key', 'JWT Token',
    'AWS Access Key',
}

# Column/field name hints that boost confidence per category
_COLUMN_HINTS = {
    'PCI': re.compile(r'(?i)(credit.?card|card.?num|pan|cc.?num|card.?no)', re.IGNORECASE),
    'PII': re.compile(r'(?i)(ssn|social.?sec|tax.?id|cpf|dni|cuil|cuit|passport|license)', re.IGNORECASE),
    'CREDENTIALS': re.compile(r'(?i)(password|secret|token|api.?key|access.?key|credential|auth)', re.IGNORECASE),
}

# Known test/example values that should lower confidence
_KNOWN_TEST_DATA = {
    # Visa test cards
    '4111111111111111', '4012888888881881', '4222222222222',
    # Mastercard test
    '5500000000000004', '5105105105105100',
    # Amex test
    '378282246310005', '371449635398431',
    # Discover test
    '6011111111111117', '6011000990139424',
    # Stripe test keys
    'sk_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    'pk_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxx',
}


def calculate_confidence(match_str, pattern_name, context=None):
    """
    Calculate confidence score for a finding.

    Args:
        match_str: The matched string value
        pattern_name: Name of the pattern that matched
        context: Optional dict with contextual info:
            - column_name: DB column name where match was found
            - file_path: S3/file path where match was found
            - category: Pattern category (PCI, PII, CREDENTIALS, etc.)
            - has_validator: Whether a validator was applied
            - validator_passed: Whether the validator passed

    Returns:
        float: Confidence score between 0.0 and 1.0
    """
    ctx = context or {}
    score = 0.5  # base score for any regex match

    # Validator signal (+0.3)
    if ctx.get('has_validator'):
        if ctx.get('validator_passed'):
            score += 0.3
        else:
            # Validator failed but match was kept (validator error) - no boost
            pass

    # High-specificity prefix pattern (+0.3)
    if pattern_name in _HIGH_SPECIFICITY_PATTERNS:
        score += 0.3

    # Column name hint (+0.1)
    column_name = ctx.get('column_name') or ctx.get('file_path') or ''
    category = ctx.get('category', '')
    hint_re = _COLUMN_HINTS.get(category)
    if hint_re and column_name and hint_re.search(column_name):
        score += 0.1

    # Known test data (-0.3)
    clean_match = re.sub(r'[\s\-]', '', str(match_str))
    if clean_match in _KNOWN_TEST_DATA:
        score -= 0.3

    return round(min(1.0, max(0.0, score)), 2)
