import pytest

import notification_manager as nm_mod
from notification_manager import NotificationManager

pytestmark = pytest.mark.unit


class FakeSMTP:
    instances = []

    def __init__(self, host, port, timeout=None):
        self.host, self.port = host, port
        self.calls = []
        FakeSMTP.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.calls.append("closed")
        return False

    def starttls(self):
        self.calls.append("starttls")

    def login(self, user, password):
        self.calls.append(("login", user))

    def sendmail(self, from_addr, to_list, msg):
        self.calls.append(("sendmail", tuple(to_list)))


class FakeSMTPSSL(FakeSMTP):
    pass


@pytest.fixture(autouse=True)
def fake_smtp(monkeypatch):
    FakeSMTP.instances.clear()
    monkeypatch.setattr(nm_mod.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(nm_mod.smtplib, "SMTP_SSL", FakeSMTPSSL)
    monkeypatch.setattr(NotificationManager, "_is_ai_enabled", lambda self: False)


def _cfg(**kw):
    base = {"host": "smtp.example.com", "port": 587, "use_tls": True, "username": "u", "password": "p",
            "from_address": "poirot@example.com", "to_addresses": "a@example.com, b@example.com"}
    base.update(kw)
    return base


def test_port_465_uses_implicit_tls_without_starttls():
    NotificationManager(config_path="/nonexistent")._send_smtp(_cfg(port=465), "body")
    server = FakeSMTP.instances[-1]
    assert isinstance(server, FakeSMTPSSL)
    assert "starttls" not in server.calls


def test_port_587_uses_starttls_and_closes_connection():
    NotificationManager(config_path="/nonexistent")._send_smtp(_cfg(), "body")
    server = FakeSMTP.instances[-1]
    assert type(server) is FakeSMTP
    assert server.calls[0] == "starttls" and server.calls[-1] == "closed"


def test_to_addresses_accepts_list_from_api():
    NotificationManager(config_path="/nonexistent")._send_smtp(
        _cfg(to_addresses=["a@example.com", " b@example.com ", ""]), "body")
    sent = [c for c in FakeSMTP.instances[-1].calls if isinstance(c, tuple) and c[0] == "sendmail"]
    assert sent == [("sendmail", ("a@example.com", "b@example.com"))]
