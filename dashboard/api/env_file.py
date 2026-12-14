"""Edit the .env file in place.

In Docker the .env is a single bind-mounted file. python-dotenv >= 1.1
rewrites files through a temp file in the same directory plus os.replace(),
and replacing a bind-mounted file fails with EBUSY ("Resource busy"), so
every settings/sources change was lost. Here dotenv edits a private copy
in the system temp dir and the result is written back over the original
in place (same inode), like write_yaml() does for the YAML configs.
"""
import os
import shutil
import tempfile
import threading

from dotenv import set_key, unset_key

_lock = threading.Lock()


def _edit_in_place(path, edit):
    with _lock:
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        fd, work = tempfile.mkstemp(prefix="poirot-env-", suffix=".env")  # 0600
        os.close(fd)
        try:
            if os.path.exists(path):
                shutil.copyfile(path, work)
            edit(work)
            with open(work) as f:
                content = f.read()
            mode = "r+" if os.path.exists(path) else "w"
            with open(path, mode) as f:
                f.seek(0)
                f.write(content)
                f.truncate()
        finally:
            os.remove(work)


def env_set(path, key, value):
    _edit_in_place(path, lambda p: set_key(p, key, value, quote_mode="always"))


def env_unset(path, key):
    _edit_in_place(path, lambda p: unset_key(p, key))
