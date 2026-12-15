"""
Secret masking for API responses.

Config endpoints (sources, notification channels, connection.yml) must never
return credentials to the browser. Secret values are replaced by SECRET_MASK.
When the UI sends a config back, any field still equal to SECRET_MASK means
"unchanged" and is restored from the stored value with merge_secrets().
"""

import re

SECRET_MASK = "••••••••"

# Field names that hold credentials. Matched against the key, case-insensitive.
_SECRET_FIELD_RE = re.compile(
    r"pass(word|wd)?$|secret|token|api[_-]?key|routing[_-]?key|webhook[_-]?url"
    r"|private[_-]?key|sasl[_-]?password|credentials?[_-]?json",
    re.IGNORECASE,
)

# Fields whose value is a mapping where *every* value is sensitive
# (e.g. webhook headers usually carry "Authorization: Bearer ...").
_SECRET_MAPPING_FIELDS = {"headers"}

# Credentials embedded in URLs / connection strings: scheme://user:pass@host
_URL_CREDENTIALS_RE = re.compile(r"(?P<prefix>[a-z][a-z0-9+.\-]*://[^/\s:@]+:)[^@\s/]+(?=@)", re.IGNORECASE)


def is_secret_field(name):
    return bool(name) and bool(_SECRET_FIELD_RE.search(str(name)))


def mask_secrets(obj):
    """Return a deep copy of obj with secret values replaced by SECRET_MASK."""
    if isinstance(obj, dict):
        out = {}
        for key, value in obj.items():
            if key in _SECRET_MAPPING_FIELDS and isinstance(value, dict):
                out[key] = {k: (SECRET_MASK if v not in (None, "") else v) for k, v in value.items()}
            elif is_secret_field(key) and isinstance(value, (str, int, float)) and value != "":
                out[key] = SECRET_MASK
            else:
                out[key] = mask_secrets(value)
        return out
    if isinstance(obj, list):
        return [mask_secrets(v) for v in obj]
    if isinstance(obj, str):
        return _URL_CREDENTIALS_RE.sub(lambda m: m.group("prefix") + SECRET_MASK, obj)
    return obj


def merge_secrets(new, old):
    """
    Return `new` with every SECRET_MASK value replaced by the value at the
    same path in `old` (the stored config). Missing old values become "".
    """
    if isinstance(new, dict):
        old = old if isinstance(old, dict) else {}
        return {k: merge_secrets(v, old.get(k)) for k, v in new.items()}
    if isinstance(new, list):
        old = old if isinstance(old, list) else []
        return [merge_secrets(v, old[i] if i < len(old) else None) for i, v in enumerate(new)]
    if new == SECRET_MASK:
        return old if old is not None else ""
    # URL with a masked embedded password, sent back unchanged
    if isinstance(new, str) and SECRET_MASK in new and isinstance(old, str) and mask_secrets(old) == new:
        return old
    return new


def contains_mask(obj):
    """True if SECRET_MASK appears anywhere in obj."""
    if isinstance(obj, dict):
        return any(contains_mask(v) for v in obj.values())
    if isinstance(obj, list):
        return any(contains_mask(v) for v in obj)
    return isinstance(obj, str) and SECRET_MASK in obj
