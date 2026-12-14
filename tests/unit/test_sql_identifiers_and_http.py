"""Identifier quoting in the SQL scanners and the http(s)-only urlopen."""
from urllib.request import Request

import pytest

pytestmark = pytest.mark.unit


@pytest.mark.parametrize("module, name, expected", [
    ("mysql_scanner", "users", "`users`"),
    ("mysql_scanner", "we`ird", "`we``ird`"),
    ("mssql_scanner", "users", "[users]"),
    ("mssql_scanner", "we]ird", "[we]]ird]"),
    ("oracle_scanner", "USERS", '"USERS"'),
    ("oracle_scanner", 'we"ird', '"we""ird"'),
])
def test_identifier_quoting_escapes_the_quote_char(module, name, expected):
    mod = __import__(module)
    assert mod._q(name) == expected


@pytest.mark.parametrize("url", ["file:///etc/passwd", "ftp://example.com/x"])
def test_safe_urlopen_rejects_non_http_schemes(url, monkeypatch):
    import safe_http
    monkeypatch.setattr(safe_http, "urlopen", lambda *a, **k: pytest.fail("must not open"))
    with pytest.raises(ValueError, match="only http/https"):
        safe_http.safe_urlopen(Request(url), timeout=1)
    with pytest.raises(ValueError):
        safe_http.safe_urlopen(url, timeout=1)


def test_safe_urlopen_allows_http_and_https(monkeypatch):
    import safe_http
    opened = []
    monkeypatch.setattr(safe_http, "urlopen", lambda req, timeout: opened.append((req.full_url, timeout)))
    safe_http.safe_urlopen(Request("https://hooks.example.com/x"), timeout=10)
    safe_http.safe_urlopen("http://ollama:11434/api/tags", timeout=5)
    assert opened == [("https://hooks.example.com/x", 10), ("http://ollama:11434/api/tags", 5)]
