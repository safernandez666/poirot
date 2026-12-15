import pytest

from secret_masking import SECRET_MASK, contains_mask, mask_secrets, merge_secrets

pytestmark = pytest.mark.unit


def test_masks_credentials_but_keeps_identifiers():
    cfg = {"host": "db", "port": 3306, "user": "root", "password": "s3cr3t", "database": "app"}
    assert mask_secrets(cfg) == {**cfg, "password": SECRET_MASK}


@pytest.mark.parametrize("field", [
    "password", "secret_key", "client_secret", "refresh_token", "api_key",
    "routing_key", "webhook_url", "SMTP_PASSWORD", "sasl_password",
])
def test_secret_field_names(field):
    assert mask_secrets({field: "value"})[field] == SECRET_MASK


def test_does_not_mask_non_secret_fields_or_empty_values():
    cfg = {"access_key": "AKIA...", "bucket_name": "b", "url": "http://thehive:9000", "password": ""}
    assert mask_secrets(cfg) == cfg


def test_masks_header_values_and_nested_sources():
    cfg = {
        "headers": {"Authorization": "Bearer abc", "Content-Type": "application/json"},
        "sources": [{"type": "mysql", "config": {"password": "x"}}],
    }
    masked = mask_secrets(cfg)
    assert masked["headers"] == {"Authorization": SECRET_MASK, "Content-Type": SECRET_MASK}
    assert masked["sources"][0]["config"]["password"] == SECRET_MASK


def test_masks_password_embedded_in_url():
    masked = mask_secrets({"dsn": "postgres://app:hunter2@db:5432/x"})
    assert masked["dsn"] == f"postgres://app:{SECRET_MASK}@db:5432/x"


def test_mask_does_not_mutate_input():
    cfg = {"password": "x"}
    mask_secrets(cfg)
    assert cfg == {"password": "x"}


def test_merge_restores_unchanged_secrets_and_applies_edits():
    stored = {"host": "db", "password": "old", "api_key": "k1", "headers": {"Authorization": "Bearer t"}}
    from_ui = mask_secrets(stored)
    from_ui["host"] = "db2"
    from_ui["api_key"] = "k2"  # user typed a new key
    assert merge_secrets(from_ui, stored) == {
        "host": "db2", "password": "old", "api_key": "k2", "headers": {"Authorization": "Bearer t"},
    }


def test_merge_restores_masked_url():
    stored = {"dsn": "mysql://u:pw@h/db"}
    assert merge_secrets(mask_secrets(stored), stored) == stored


def test_merge_without_stored_value_yields_empty_string():
    assert merge_secrets({"password": SECRET_MASK}, {}) == {"password": ""}


def test_contains_mask():
    assert contains_mask({"a": [{"b": SECRET_MASK}]})
    assert contains_mask({"dsn": f"mysql://u:{SECRET_MASK}@h"})
    assert not contains_mask({"a": "plain"})


def test_gdrive_service_account_json_is_masked():
    from secret_masking import SECRET_MASK, mask_secrets
    cfg = {"credentials_json": '{"type": "service_account", "private_key": "-----BEGIN PRIVATE KEY-----..."}',
           "credentials_file": "/app/credentials/gdrive.json", "folder_name": "Finance"}
    masked = mask_secrets(cfg)
    assert masked["credentials_json"] == SECRET_MASK
    assert masked["credentials_file"] == "/app/credentials/gdrive.json"  # a path, not a secret
