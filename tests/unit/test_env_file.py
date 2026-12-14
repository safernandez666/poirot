""".env edits must work when .env is a bind-mounted file (Docker)."""
import errno
import os

import pytest

import env_file

pytestmark = pytest.mark.unit


@pytest.fixture
def bind_mounted_env(tmp_path, monkeypatch):
    """Replacing the file fails with EBUSY, as with a bind-mounted .env."""
    path = tmp_path / ".env"
    path.write_text("# comment\nKEEP='1'\nSOURCE_MYSQL_OLD='{}'\n")
    real_replace = os.replace

    def replace(src, dst, *a, **k):
        if os.path.abspath(dst) == str(path):
            raise OSError(errno.EBUSY, "Resource busy", str(dst))
        return real_replace(src, dst, *a, **k)
    monkeypatch.setattr(os, "replace", replace)
    return path


def test_plain_dotenv_fails_on_bind_mounted_file(bind_mounted_env):
    from dotenv import set_key
    with pytest.raises(OSError):  # the bug: python-dotenv >= 1.1 rewrites via os.replace
        set_key(str(bind_mounted_env), "X", "1", quote_mode="always")


def test_env_set_and_unset_edit_in_place(bind_mounted_env):
    inode = os.stat(bind_mounted_env).st_ino
    env_file.env_set(str(bind_mounted_env), "SOURCE_MYSQL_NEW", '{"password": "it\'s"}')
    env_file.env_set(str(bind_mounted_env), "KEEP", "2")
    env_file.env_unset(str(bind_mounted_env), "SOURCE_MYSQL_OLD")
    from dotenv import dotenv_values
    values = dotenv_values(bind_mounted_env)
    assert values == {"KEEP": "2", "SOURCE_MYSQL_NEW": '{"password": "it\'s"}'}
    assert "# comment" in bind_mounted_env.read_text()
    assert os.stat(bind_mounted_env).st_ino == inode  # same file, written in place


def test_env_set_creates_missing_file(tmp_path):
    path = tmp_path / "sub" / ".env"
    env_file.env_set(str(path), "A", "b")
    assert path.read_text().strip() == "A='b'"
