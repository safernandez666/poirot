"""Google Drive scanner (Drive API v3 over REST; replaces hawk_scanner + PyDrive2).

config keys:
  credentials_json  — service-account or authorized-user JSON (string or object)
  credentials_file  — path to the same JSON (alternative to credentials_json)
  impersonate_user  — service account + domain-wide delegation: user to act as
  folder_name       — scan only this folder (and subfolders); empty = everything
  folder_id         — same, by id (wins over folder_name)
  force_scan        — ignore the unchanged-file cache

Service accounts see their own files plus whatever is shared with them (or,
with impersonate_user, that user's Drive). OAuth *client secrets* alone
("installed"/"web" JSON) are not enough: they need a browser login, which a
headless scanner can't do — use a service account instead.
Google Docs/Sheets/Slides are exported to text/CSV before scanning.
"""
import json
from collections import deque

from cloud_files import RemoteFile, scan_remote_files
from log_sanitizer import sanitize
from scanner_base import load_patterns

API = 'https://www.googleapis.com/drive/v3'
SCOPES = ['https://www.googleapis.com/auth/drive.readonly']
FOLDER = 'application/vnd.google-apps.folder'
# Google-native types and how to export them (mime, extension for extraction)
EXPORTS = {
    'application/vnd.google-apps.document': ('text/plain', '.txt'),
    'application/vnd.google-apps.spreadsheet': ('text/csv', '.csv'),
    'application/vnd.google-apps.presentation': ('text/plain', '.txt'),
}
FIELDS = 'nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime,parents)'
COMMON = {'supportsAllDrives': 'true', 'includeItemsFromAllDrives': 'true'}


def _credentials(config):
    raw = config.get('credentials_json')
    if raw:
        info = json.loads(raw) if isinstance(raw, str) else dict(raw)
    elif config.get('credentials_file'):
        with open(config['credentials_file']) as f:
            info = json.load(f)
    else:
        raise ValueError('credentials_json or credentials_file is required')

    kind = info.get('type')
    if kind == 'service_account':
        from google.oauth2 import service_account
        creds = service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
        if config.get('impersonate_user'):
            creds = creds.with_subject(config['impersonate_user'])
        return creds
    if kind == 'authorized_user' or 'refresh_token' in info:
        from google.oauth2.credentials import Credentials
        return Credentials.from_authorized_user_info(info, scopes=SCOPES)
    raise ValueError('OAuth client secrets need an interactive browser login; '
                     'use a service account key (type "service_account") instead')


def _session(config):
    from google.auth.transport.requests import AuthorizedSession
    return AuthorizedSession(_credentials(config))


def _list(session, q):
    params = {**COMMON, 'q': q, 'fields': FIELDS, 'pageSize': '1000', 'corpora': 'allDrives'}
    while True:
        r = session.get(f'{API}/files', params=params, timeout=60)
        r.raise_for_status()
        data = r.json()
        yield from data.get('files', [])
        if not data.get('nextPageToken'):
            return
        params['pageToken'] = data['nextPageToken']


def _quote(value):
    return "'" + value.replace('\\', '\\\\').replace("'", "\\'") + "'"


def _walk(session, root_ids):
    """BFS from the given folders: yields (file, folder path)."""
    queue = deque((fid, name) for fid, name in root_ids)
    seen = set()
    while queue:
        folder_id, path = queue.popleft()
        if folder_id in seen:
            continue
        seen.add(folder_id)
        for item in _list(session, f"{_quote(folder_id)} in parents and trashed=false"):
            if item['mimeType'] == FOLDER:
                queue.append((item['id'], f"{path}/{item['name']}"))
            else:
                yield item, path


def _everything(session):
    """All files the credentials can see, with paths built from their folders."""
    folders = {f['id']: f for f in _list(session, f"mimeType={_quote(FOLDER)} and trashed=false")}

    def path_of(parents, depth=0):
        if not parents or parents[0] not in folders or depth > 50:
            return ''
        folder = folders[parents[0]]
        parent = path_of(folder.get('parents'), depth + 1)
        return f"{parent}/{folder['name']}" if parent else folder['name']

    for item in _list(session, f"mimeType!={_quote(FOLDER)} and trashed=false"):
        yield item, path_of(item.get('parents'))


def _remote(session, item, folder_path):
    mime = item['mimeType']
    name = item['name']
    path = f"{folder_path}/{name}" if folder_path else name
    if mime in EXPORTS:
        export_mime, ext = EXPORTS[mime]

        def fetch():
            r = session.get(f"{API}/files/{item['id']}/export", params={'mimeType': export_mime}, timeout=120)
            r.raise_for_status()
            return r.content
        return RemoteFile(item['id'], name + ext, path, 0, item.get('modifiedTime'), fetch)
    if mime.startswith('application/vnd.google-apps.'):
        return None  # forms, drawings, shortcuts...: nothing to download

    def fetch():
        r = session.get(f"{API}/files/{item['id']}", params={**COMMON, 'alt': 'media'}, timeout=120)
        r.raise_for_status()
        return r.content
    return RemoteFile(item['id'], name, path, int(item.get('size') or 0),
                      item.get('md5Checksum') or item.get('modifiedTime'), fetch)


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    label = source_name or 'gdrive'
    try:
        session = _session(config)
        if config.get('folder_id'):
            listing = _walk(session, [(config['folder_id'], config.get('folder_name') or config['folder_id'])])
        elif config.get('folder_name'):
            roots = [(f['id'], f['name']) for f in _list(
                session, f"mimeType={_quote(FOLDER)} and name={_quote(config['folder_name'])} and trashed=false")]
            if not roots:
                print(f"  [gdrive] {label}: folder {config['folder_name']!r} not found")
                return []
            listing = _walk(session, roots)
        else:
            listing = _everything(session)
        files = [rf for rf in (_remote(session, item, path) for item, path in listing) if rf]
    except Exception as e:
        print(f"  [gdrive] {label}: {sanitize(str(e))}")
        return []

    print(f"  [gdrive] {label}: {len(files)} files listed")
    findings = scan_remote_files('gdrive', source_name, files, load_patterns(fingerprint_path),
                                 fingerprint_path, force_scan=bool(config.get('force_scan')),
                                 event_callback=event_callback)
    if output_file:
        with open(output_file, 'w') as f:
            json.dump(findings, f, indent=2)
    return findings
