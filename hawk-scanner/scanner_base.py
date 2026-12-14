#!/usr/bin/env python3
"""
Shared scanner logic for Poirot DSPM.

Provides pattern loading, text scanning with validator support,
and consistent finding construction used by all scanners.

Includes a global pattern cache that pre-compiles regex patterns
once per fingerprint file, shared across all scanners in a scan run.
"""

import json
import os
import re
import threading
import yaml
from safe_regex import safe_findall, find_matches
from validators import get_validator
from confidence import calculate_confidence


# ── Global pattern cache ──────────────────────────────────────────────────────
# Key: fingerprint file path, Value: {name: {regex, compiled, severity, ...}}
_pattern_cache = {}
_cache_lock = threading.Lock()

# ── Pattern hit ranking ───────────────────────────────────────────────────────
# Tracks cumulative hit counts across scans. Patterns with more hits are
# evaluated first, reducing the number of regex evaluations needed.
_HITS_FILE = os.path.join(os.environ.get('HITS_DATA_DIR', '/app/data'), 'pattern_hits.json')
_hit_counts = {}  # {pattern_name: int}
_hit_lock = threading.Lock()


def load_patterns(fingerprint_path):
    """
    Load patterns from fingerprint.yml with caching.
    On first call, patterns are loaded from disk and regex patterns are
    pre-compiled. Subsequent calls return the cached version.
    Returns {name: {regex, compiled, severity, validator, category}} dict.
    """
    with _cache_lock:
        if fingerprint_path in _pattern_cache:
            return _pattern_cache[fingerprint_path]

    with open(fingerprint_path, 'r') as f:
        data = yaml.safe_load(f) or {}

    patterns = {}
    for name, config in data.items():
        if isinstance(config, dict) and 'regex' in config:
            regex_str = config['regex']
            compiled = _try_compile(regex_str)
            patterns[name] = {
                'regex': regex_str,
                'compiled': compiled,
                'severity': config.get('severity', 'MEDIUM'),
                'validator': config.get('validator'),
                'category': config.get('category', ''),
            }
        elif isinstance(config, str):
            compiled = _try_compile(config)
            patterns[name] = {
                'regex': config,
                'compiled': compiled,
                'severity': 'MEDIUM',
                'validator': None,
                'category': '',
            }

    with _cache_lock:
        _pattern_cache[fingerprint_path] = patterns
    return patterns


def invalidate_pattern_cache(fingerprint_path=None):
    """Clear cached patterns. If path is None, clears all."""
    with _cache_lock:
        if fingerprint_path:
            _pattern_cache.pop(fingerprint_path, None)
        else:
            _pattern_cache.clear()


def _try_compile(regex_str):
    """Pre-compile a regex pattern, returning None on error."""
    try:
        return re.compile(regex_str)
    except re.error:
        return None


def load_hit_counts():
    """Load persisted pattern hit counts from disk."""
    global _hit_counts
    try:
        with open(_HITS_FILE, 'r') as f:
            _hit_counts = json.load(f)
    except (OSError, json.JSONDecodeError):
        _hit_counts = {}


def save_hit_counts():
    """Persist pattern hit counts to disk."""
    with _hit_lock:
        data = dict(_hit_counts)
    os.makedirs(os.path.dirname(_HITS_FILE), exist_ok=True)
    try:
        with open(_HITS_FILE, 'w') as f:
            json.dump(data, f, indent=2)
    except OSError:
        pass


def get_hit_counts():
    """Return a copy of current hit counts."""
    with _hit_lock:
        return dict(_hit_counts)


def _record_hit(pattern_name):
    """Increment hit count for a pattern (thread-safe)."""
    with _hit_lock:
        _hit_counts[pattern_name] = _hit_counts.get(pattern_name, 0) + 1


def _ranked_pattern_order(patterns):
    """
    Return pattern names sorted by descending hit frequency.
    Patterns with more historical hits are evaluated first.
    New/unseen patterns go to the end in original dict order.
    """
    with _hit_lock:
        counts = dict(_hit_counts)
    ranked = sorted(
        patterns.keys(),
        key=lambda n: counts.get(n, 0),
        reverse=True,
    )
    return ranked


def scan_text(text, patterns, context=None, early_exit=False):
    """
    Scan text against all patterns. Uses pre-compiled regex when available.
    Patterns are evaluated in hit-frequency order (most-matched first).
    Runs post-match validators when defined.

    Args:
        text: Text to scan.
        patterns: Pattern dict from load_patterns().
        context: Optional dict with column_name, file_path, etc.
        early_exit: If True, return after first match (fast mode for large datasets).

    Returns list of {pattern_name, severity, matches, sample_text, confidence} for all hits.
    """
    hits = []
    # Evaluate patterns in ranked order (most frequent hits first)
    ranked_names = _ranked_pattern_order(patterns)
    for name in ranked_names:
        info = patterns[name]
        try:
            compiled = info.get('compiled')
            if compiled is not None:
                found = find_matches(compiled, text)
            else:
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

        _record_hit(name)
        hits.append({
            'pattern_name': name,
            'severity': info['severity'],
            'matches': list(dict.fromkeys(str(m) for m in found[:5])),
            'sample_text': text[:200],
            'confidence': confidence,
        })
        if early_exit:
            return hits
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
