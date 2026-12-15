"""Google Drive and OneDrive scanners against fake Drive v3 / Graph APIs."""
import json
import os
import re
import types

import pytest

import cloud_files
import gdrive_scanner
import onedrive_scanner

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")
SSN = "ssn 536-90-4399"
FOLDER = gdrive_scanner.FOLDER


@pytest.fixture(autouse=True)
def cache_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(cloud_files, "_CACHE_DIR", str(tmp_path))
    monkeypatch.setenv("SCAN_MAX_WORKERS", "1")


class Resp:
    def __init__(self, status=200, data=None, content=b""):
        self.status_code, self._data, self.content = status, data, content
        self.ok = status < 400

    def json(self):
        return self._data

    def raise_for_status(self):
        if not self.ok:
            raise RuntimeError(f"HTTP {self.status_code}")


# ── Google Drive ────────────────────────────────────────────────────────

class FakeDrive:
    """Drive v3 files.list / get?alt=media / export, 2 items per page."""

    def __init__(self):
        self.items = {}      # id -> metadata
        self.content = {}    # id -> bytes
        self.downloads = []
        self.fail = set()

    def add(self, id_, name, parent=None, mime="text/plain", content=b"", md5=None):
        self.items[id_] = {"id": id_, "name": name, "mimeType": mime, "parents": [parent] if parent else [],
                           "size": str(len(content)), "md5Checksum": md5 or f"md5-{id_}",
                           "modifiedTime": "2026-01-01T00:00:00Z"}
        if mime.startswith("application/vnd.google-apps."):
            del self.items[id_]["size"], self.items[id_]["md5Checksum"]
        self.content[id_] = content

    def _match(self, q):
        out = []
        for it in self.items.values():
            ok = True
            for cond in q.split(" and "):
                if cond == "trashed=false":
                    continue
                if m := re.fullmatch(r"'(.+)' in parents", cond):
                    ok &= m.group(1) in it["parents"]
                elif m := re.fullmatch(r"mimeType(!?)='(.+)'", cond):
                    ok &= (it["mimeType"] == m.group(2)) != bool(m.group(1))
                elif m := re.fullmatch(r"name='(.+)'", cond):
                    ok &= it["name"] == m.group(1)
                else:
                    raise AssertionError(f"unexpected q: {cond}")
            if ok:
                out.append(it)
        return out

    def get(self, url, params=None, timeout=None):
        params = params or {}
        assert timeout
        if url.endswith("/files"):
            assert params["supportsAllDrives"] == "true" and params["corpora"] == "allDrives"
            matched = self._match(params["q"])
            start = int(params.get("pageToken", 0))
            page = {"files": matched[start:start + 2]}
            if start + 2 < len(matched):
                page["nextPageToken"] = str(start + 2)
            return Resp(data=page)
        fid = re.search(r"/files/([^/]+)", url).group(1)
        self.downloads.append(fid)
        if fid in self.fail:
            return Resp(503)
        if url.endswith("/export"):
            assert params["mimeType"] in ("text/plain", "text/csv")
        else:
            assert params["alt"] == "media"
        return Resp(content=self.content[fid])


@pytest.fixture
def drive(monkeypatch):
    d = FakeDrive()
    monkeypatch.setattr(gdrive_scanner, "_session", lambda config: d)
    d.add("f1", "Finance", mime=FOLDER)
    d.add("f2", "2024", "f1", mime=FOLDER)
    d.add("a", "notes.txt", "f2", content=SSN.encode())
    d.add("b", "Payroll", "f1", mime="application/vnd.google-apps.spreadsheet", content=b"name,mail\njane,jane.doe@example.com")
    d.add("c", "logo.png", "f1", mime="image/png", content=b"\x89PNG")
    d.add("d", "Form", "f1", mime="application/vnd.google-apps.form")
    d.add("x", "Other", mime=FOLDER)
    d.add("e", "outside.txt", "x", content=b"jane.doe@example.com")
    return d


def _gscan(**cfg):
    return gdrive_scanner.execute({"credentials_json": "{}", **cfg}, FINGERPRINT, source_name="corp")


def test_gdrive_folder_scope_paths_and_google_exports(drive):
    found = {(f["pattern_name"], f["location"]) for f in _gscan(folder_name="Finance")}
    assert found == {("Social Security Number (SSN)", "Finance/2024/notes.txt"),
                     ("Email Address", "Finance/Payroll")}
    assert sorted(drive.downloads) == ["a", "b"]  # png skipped, form not downloadable, Other/ not in scope


def test_gdrive_everything_builds_paths_from_folders(drive):
    locations = {f["location"] for f in _gscan()}
    assert locations == {"Finance/2024/notes.txt", "Finance/Payroll", "Other/outside.txt"}


def test_gdrive_unchanged_files_skipped_and_failures_retried(drive):
    drive.fail.add("a")
    assert {f["location"] for f in _gscan(folder_name="Finance")} == {"Finance/Payroll"}
    drive.downloads.clear()
    drive.fail.clear()
    # Payroll unchanged (same modifiedTime): skipped; notes.txt failed last time: retried
    assert [f["location"] for f in _gscan(folder_name="Finance")] == ["Finance/2024/notes.txt"]
    assert drive.downloads == ["a"]
    drive.downloads.clear()
    drive.items["a"]["md5Checksum"] = "changed"
    _gscan(folder_name="Finance")
    assert drive.downloads == ["a"]
    drive.downloads.clear()
    _gscan(folder_name="Finance", force_scan=True)
    assert sorted(drive.downloads) == ["a", "b"]


def test_gdrive_missing_folder_or_bad_credentials(drive, monkeypatch, capsys):
    assert _gscan(folder_name="Nope") == []
    monkeypatch.setattr(gdrive_scanner, "_session", lambda c: gdrive_scanner._credentials(c))
    installed = json.dumps({"installed": {"client_id": "x", "client_secret": "y"}})
    assert gdrive_scanner.execute({"credentials_json": installed}, FINGERPRINT) == []
    assert "use a service account" in capsys.readouterr().out


def test_gdrive_credentials_service_account_and_user():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    sa = {"type": "service_account", "client_email": "poirot@proj.iam.gserviceaccount.com",
          "private_key": key, "private_key_id": "k", "token_uri": "https://oauth2.googleapis.com/token"}
    creds = gdrive_scanner._credentials({"credentials_json": json.dumps(sa), "impersonate_user": "ciso@corp.com"})
    assert creds.service_account_email == sa["client_email"] and creds._subject == "ciso@corp.com"
    assert creds._scopes == gdrive_scanner.SCOPES
    user = gdrive_scanner._credentials({"credentials_json": {"type": "authorized_user", "client_id": "c",
                                                             "client_secret": "s", "refresh_token": "r"}})
    assert user.refresh_token == "r"
    with pytest.raises(ValueError):
        gdrive_scanner._credentials({})


# ── OneDrive ────────────────────────────────────────────────────────────

class FakeGraph:
    def __init__(self):
        self.token_requests, self.gets = [], []
        self.pages = {}       # url -> list of pages (each a list of items)

    def post(self, url, data=None, timeout=None):
        self.token_requests.append((url, data))
        if data["client_secret"] == "bad":
            return Resp(401, {"error_description": "invalid client secret"}, b"x")
        return Resp(data={"access_token": "tok"})

    def get(self, url, timeout=None, headers=None, auth_header=None):
        self.gets.append((url, auth_header))
        if url.startswith("https://dl.example/"):
            return Resp(content={"https://dl.example/a": SSN.encode()}[url])
        if url.endswith("/content"):
            return Resp(content=b"jane.doe@example.com")
        base, _, page = url.partition("#page=")
        pages = self.pages[base]
        i = int(page or 0)
        data = {"value": pages[i]}
        if i + 1 < len(pages):
            data["@odata.nextLink"] = f"{base}#page={i + 1}"
        return Resp(data=data)

    def Session(self):
        graph = self

        class S:
            headers = {}

            def get(self, url, timeout=None):
                return graph.get(url, timeout, auth_header=self.headers.get("Authorization"))
        return S()


@pytest.fixture
def graph(monkeypatch):
    g = FakeGraph()
    monkeypatch.setattr(onedrive_scanner, "requests", types.SimpleNamespace(post=g.post, get=g.get, Session=g.Session))
    return g


GRAPH = onedrive_scanner.GRAPH


def _tree(g, base):
    g.pages[f"{base}/root:/Finance:/children"] = [
        [{"id": "d1", "name": "2024", "folder": {}}],
        [{"id": "a", "name": "ids.txt", "file": {}, "size": 20, "cTag": "c1",
          "@microsoft.graph.downloadUrl": "https://dl.example/a"}],
    ]
    g.pages[f"{base}/items/d1/children"] = [[{"id": "b", "name": "mail.csv", "file": {}, "size": 20, "cTag": "c2"},
                                             {"id": "z", "name": "movie.mp4", "file": {}, "size": 9}]]


def test_onedrive_delegated_recursion_paging_and_downloads(graph):
    _tree(graph, f"{GRAPH}/me/drive")
    findings = onedrive_scanner.execute({"client_id": "c", "client_secret": "s", "tenant_id": "t",
                                         "refresh_token": "r", "folder_path": "/Finance/"}, FINGERPRINT, source_name="corp")
    assert {(f["pattern_name"], f["location"]) for f in findings} == {
        ("Social Security Number (SSN)", "Finance/ids.txt"), ("Email Address", "Finance/2024/mail.csv")}
    assert graph.token_requests[0][1]["grant_type"] == "refresh_token"
    downloads = {u: auth for u, auth in graph.gets if u.startswith("https://dl.") or u.endswith("/content")}
    assert downloads == {"https://dl.example/a": None,                       # pre-signed: no token sent
                         f"{GRAPH}/me/drive/items/b/content": "Bearer tok"}  # API download: token


def test_onedrive_app_only_needs_user_or_drive(graph, capsys):
    cfg = {"client_id": "c", "client_secret": "s", "tenant_id": "t", "folder_path": "Finance"}
    assert onedrive_scanner.execute(cfg, FINGERPRINT) == []
    assert "needs user_id or drive_id" in capsys.readouterr().out
    _tree(graph, f"{GRAPH}/users/ana%40corp.com/drive")
    assert onedrive_scanner.execute({**cfg, "user_id": "ana@corp.com"}, FINGERPRINT)
    assert graph.token_requests[-1][1]["grant_type"] == "client_credentials"
    _tree(graph, f"{GRAPH}/drives/b%21xyz")
    assert onedrive_scanner.execute({**cfg, "drive_id": "b!xyz", "force_scan": True}, FINGERPRINT)


def test_onedrive_auth_failure_and_missing_config(graph, capsys):
    assert onedrive_scanner.execute({"client_id": "c"}, FINGERPRINT) == []
    assert onedrive_scanner.execute({"client_id": "c", "client_secret": "bad", "refresh_token": "r"},
                                    FINGERPRINT) == []
    assert "invalid client secret" in capsys.readouterr().out
