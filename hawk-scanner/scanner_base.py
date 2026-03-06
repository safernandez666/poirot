#!/usr/bin/env python3
"""
Shared scanner logic for Poirot DSPM.

Provides pattern loading, text scanning with validator support,
and consistent finding construction used by all scanners.
"""

import re
import yaml
from safe_regex import safe_findall
from validators import get_validator
from confidence import calculate_confidence


def load_patterns(fingerprint_path):
    """
    Load patterns from fingerprint.yml.
    Returns {name: {regex, severity, validator}} dict.
    """
    with open(fingerprint_path, 'r') as f:
        data = yaml.safe_load(f) or {}

    patterns = {}
    for name, config in data.items():
        if isinstance(config, dict) and 'regex' in config:
            patterns[name] = {
                'regex': config['regex'],
                'severity': config.get('severity', 'MEDIUM'),
                'validator': config.get('validator'),
                'category': config.get('category', ''),
            }
        elif isinstance(config, str):
            patterns[name] = {'regex': config, 'severity': 'MEDIUM', 'validator': None, 'category': ''}
    return patterns


def scan_text(text, patterns, context=None):
    """
    Scan text against all patterns. Runs post-match validators when defined.
    Returns list of {pattern_name, severity, matches, sample_text, confidence} for all hits.

    context: optional dict with column_name, file_path, etc. for confidence scoring.
    """
    hits = []
    for name, info in patterns.items():
        try:
            found = safe_findall(info['regex'], text)
        except (re.error, TimeoutError):
            continue
        if not found:
            continue

        # Apply validator if defined
        validator_name = info.get('validator')
        has_validator = bool(validator_name)
        validator_passed = False
        if validator_name:
            validator_fn = get_validator(validator_name)
            if validator_fn:
                validated = []
                for m in found:
                    try:
                        if validator_fn(str(m)):
                            validated.append(m)
                    except Exception:
                        validated.append(m)  # keep match if validator errors
                found = validated
                if not found:
                    continue
                validator_passed = True

        # Calculate confidence score
        representative_match = str(found[0]) if found else ''
        conf_context = dict(context or {})
        conf_context['has_validator'] = has_validator
        conf_context['validator_passed'] = validator_passed
        conf_context['category'] = info.get('category', '')
        confidence = calculate_confidence(representative_match, name, conf_context)

        hits.append({
            'pattern_name': name,
            'severity': info['severity'],
            'matches': list(dict.fromkeys(str(m) for m in found[:5])),
            'sample_text': text[:200],
            'confidence': confidence,
        })
    return hits


def build_finding(data_source, hit, source_name=None, **location_fields):
    """
    Build a consistent finding dict from a scan hit and location metadata.
    """
    finding = {
        'data_source': data_source,
        'source_name': source_name or data_source,
        'pattern_name': hit['pattern_name'],
        'severity': hit['severity'],
        'confidence': hit.get('confidence', 0.5),
        'matches': hit['matches'],
        'sample_text': hit['sample_text'],
    }
    finding.update(location_fields)
    return finding
