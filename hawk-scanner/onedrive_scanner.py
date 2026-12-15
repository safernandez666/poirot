"""OneDrive / SharePoint document library scanner (Microsoft Graph over REST;
replaces the hawk_scanner plugin).

config keys:
  client_id, client_secret, tenant_id  — Azure app registration
  refresh_token  — delegated flow: scans the signed-in user's drive (/me)
  user_id        — app-only flow (client credentials, Files.Read.All
                   application permission): that user's OneDrive (UPN or id)
  drive_id       — app-only flow: a specific drive (e.g. a SharePoint library)
  folder_path    — scan only this folder (relative to the drive root)
  force_scan     — ignore the unchanged-file cache

The previous plugin used /me with client credentials, which Graph rejects
(app-only tokens have no signed-in user); app-only now needs user_id or
drive_id.
"""
import json
from urllib.parse import quote

import requests

from cloud_files import RemoteFile, scan_remote_files
from log_sanitizer import sanitize
from scanner_base import load_patterns

GRAPH = 'https://graph.microsoft.com/v1.0'
TOKEN_URL = 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token'


def _token(config):
    data = {'client_id': config['client_id'], 'client_secret': config['client_secret']}
    if config.get('refresh_token'):
        data.update(grant_type='refresh_token', refresh_token=config['refresh_token'],
                    scope='https://graph.microsoft.com/Files.Read.All offline_access')
    else:
        data.update(grant_type='client_credentials', scope='https://graph.microsoft.com/.default')
    r = requests.post(TOKEN_URL.format(tenant=quote(config.get('tenant_id') or 'common', safe='')),
                      data=data, timeout=30)
    if not r.ok:
        raise RuntimeError(f"token request failed ({r.status_code}): "
                           f"{r.json().get('error_description', '')[:200] if r.content else ''}")
    return r.json()['access_token']


def _drive_base(config):
    if config.get('drive_id'):
        return f"{GRAPH}/drives/{quote(config['drive_id'], safe='')}"
    if config.get('user_id'):
        return f"{GRAPH}/users/{quote(config['user_id'], safe='')}/drive"
    if config.get('refresh_token'):
        return f"{GRAPH}/me/drive"
    raise ValueError('app-only (client credentials) access needs user_id or drive_id')


class _Graph:
    def __init__(self, token):
        self.s = requests.Session()
        self.s.headers['Authorization'] = f'Bearer {token}'

    def pages(self, url):
        while url:
            r = self.s.get(url, timeout=60)
            r.raise_for_status()
            data = r.json()
            yield from data.get('value', [])
            url = data.get('@odata.nextLink')


def _walk(graph, base, folder_path):
    """Depth-first over folders: yields (item, path)."""
    if folder_path:
        start = f"{base}/root:/{quote(folder_path.strip('/'))}:/children"
        prefix = folder_path.strip('/')
    else:
        start = f"{base}/root/children"
        prefix = ''
    stack = [(start, prefix)]
    while stack:
        url, path = stack.pop()
        for item in graph.pages(url):
            item_path = f"{path}/{item['name']}" if path else item['name']
            if 'folder' in item:
                stack.append((f"{base}/items/{item['id']}/children", item_path))
            elif 'file' in item:
                yield item, item_path


def _remote(graph, base, item, path):
    pre_signed = item.get('@microsoft.graph.downloadUrl')

    def fetch():
        if pre_signed:
            # Pre-authenticated URL on a SharePoint host: never send the token there.
            r = requests.get(pre_signed, timeout=120)
        else:
            r = graph.s.get(f"{base}/items/{item['id']}/content", timeout=120)
        r.raise_for_status()
        return r.content
    return RemoteFile(item['id'], item['name'], path, int(item.get('size') or 0),
                      item.get('cTag') or item.get('eTag'), fetch)


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None) -> list:
    label = source_name or 'onedrive'
    if not config.get('client_id') or not config.get('client_secret'):
        print(f"  [onedrive] {label}: client_id and client_secret are required")
        return []
    try:
        base = _drive_base(config)
        graph = _Graph(_token(config))
        files = [_remote(graph, base, item, path) for item, path in _walk(graph, base, config.get('folder_path', ''))]
    except Exception as e:
        print(f"  [onedrive] {label}: {sanitize(str(e))}")
        return []

    print(f"  [onedrive] {label}: {len(files)} files listed")
    findings = scan_remote_files('onedrive', source_name, files, load_patterns(fingerprint_path),
                                 fingerprint_path, force_scan=bool(config.get('force_scan')),
                                 event_callback=event_callback)
    if output_file:
        with open(output_file, 'w') as f:
            json.dump(findings, f, indent=2)
    return findings
