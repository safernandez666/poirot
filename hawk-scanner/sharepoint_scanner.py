"""
Native SharePoint Online scanner.

Scans document libraries in SharePoint Online sites for sensitive data using
Microsoft Graph API with app-only (client credentials) authentication.

Completely independent of the OneDrive scanner — uses different endpoints
(/sites/{id}/drive/... vs /me/drive/...) and app-only auth (no refresh token).

Required Azure AD app registration permissions (Application, not Delegated):
  - Sites.Read.All

Config keys:
  client_id, client_secret, tenant_id, site_url  — required
  folder_path                                     — optional (empty = entire library)
  drive_name                                      — optional (empty = default document library)
"""

import re
import json
import tempfile
import os
import yaml
import requests


# Text extensions we can scan; skip binaries
_SCANNABLE_EXTENSIONS = {
    '.txt', '.log', '.csv', '.json', '.xml', '.yaml', '.yml',
    '.conf', '.cfg', '.ini', '.env', '.md', '.sql', '.py',
    '.js', '.ts', '.html', '.htm', '.sh', '.bash', '.tf',
    '.docx', '.xlsx', '.pptx',
}

_MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB

_GRAPH_BASE = 'https://graph.microsoft.com/v1.0'


def _load_patterns(fingerprint_path):
    """Load patterns from fingerprint.yml — supports both flat and structured formats."""
    with open(fingerprint_path, 'r') as f:
        data = yaml.safe_load(f)

    patterns = {}
    for name, val in data.items():
        if isinstance(val, dict) and 'regex' in val:
            patterns[name] = {
                'regex': val['regex'],
                'severity': val.get('severity', 'MEDIUM'),
            }
        elif isinstance(val, str):
            patterns[name] = {'regex': val, 'severity': 'MEDIUM'}
    return patterns


def _scan_text(text, patterns):
    """Return list of {pattern_name, severity, matches, sample_text} for all hits."""
    hits = []
    for name, info in patterns.items():
        try:
            found = re.findall(info['regex'], text)
        except re.error:
            continue
        if found:
            hits.append({
                'pattern_name': name,
                'severity': info['severity'],
                'matches': list(dict.fromkeys(str(m) for m in found[:5])),
                'sample_text': text[:200],
            })
    return hits


def _acquire_token(tenant_id, client_id, client_secret):
    """Acquire an OAuth2 access token using client credentials flow."""
    url = f'https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token'
    resp = requests.post(url, data={
        'grant_type': 'client_credentials',
        'client_id': client_id,
        'client_secret': client_secret,
        'scope': 'https://graph.microsoft.com/.default',
    }, timeout=30)
    resp.raise_for_status()
    return resp.json()['access_token']


def _resolve_site_id(headers, site_url):
    """Resolve a SharePoint site URL to a Graph site ID.

    site_url format: https://company.sharepoint.com/sites/ProjectName
    """
    from urllib.parse import urlparse
    parsed = urlparse(site_url.rstrip('/'))
    hostname = parsed.hostname  # e.g. company.sharepoint.com
    site_path = parsed.path     # e.g. /sites/ProjectName

    url = f'{_GRAPH_BASE}/sites/{hostname}:{site_path}'
    resp = requests.get(url, headers=headers, timeout=30)
    resp.raise_for_status()
    return resp.json()['id']


def _get_drive(headers, site_id, drive_name=None):
    """Get the drive ID for a site. If drive_name is specified, find that library."""
    if drive_name:
        url = f'{_GRAPH_BASE}/sites/{site_id}/drives'
        resp = requests.get(url, headers=headers, timeout=30)
        resp.raise_for_status()
        for drive in resp.json().get('value', []):
            if drive.get('name', '').lower() == drive_name.lower():
                return drive['id']
        raise ValueError(f'Drive "{drive_name}" not found in site')

    # Default document library
    url = f'{_GRAPH_BASE}/sites/{site_id}/drive'
    resp = requests.get(url, headers=headers, timeout=30)
    resp.raise_for_status()
    return resp.json()['id']


def _list_files_recursive(headers, drive_id, folder_path=None):
    """List all files in a drive (or subfolder) recursively. Yields (name, path, size, download_url)."""
    if folder_path:
        # Resolve folder then list children
        folder_path = folder_path.strip('/')
        url = f'{_GRAPH_BASE}/drives/{drive_id}/root:/{folder_path}:/children'
    else:
        url = f'{_GRAPH_BASE}/drives/{drive_id}/root/children'

    _visited_folders = []
    _visited_folders.append(url)

    while _visited_folders:
        current_url = _visited_folders.pop(0)
        page_url = current_url

        while page_url:
            resp = requests.get(page_url, headers=headers, timeout=30)
            resp.raise_for_status()
            data = resp.json()

            for item in data.get('value', []):
                if 'folder' in item:
                    # Queue subfolder for recursive traversal
                    child_url = f'{_GRAPH_BASE}/drives/{drive_id}/items/{item["id"]}/children'
                    _visited_folders.append(child_url)
                elif 'file' in item:
                    parent_path = item.get('parentReference', {}).get('path', '')
                    # parentReference.path looks like /drives/{id}/root:/folder/subfolder
                    # Extract the path after "root:" or "root:/"
                    if ':' in parent_path:
                        rel_parent = parent_path.split(':', 1)[1].lstrip('/')
                    else:
                        rel_parent = ''
                    file_path = f'{rel_parent}/{item["name"]}' if rel_parent else item['name']

                    yield {
                        'name': item['name'],
                        'path': file_path,
                        'size': item.get('size', 0),
                        'download_url': item.get('@microsoft.graph.downloadUrl', ''),
                        'id': item['id'],
                    }

            page_url = data.get('@odata.nextLink')


def execute(config, fingerprint_path, output_file=None, source_name=None) -> list:
    """
    Scan a SharePoint Online document library for sensitive data patterns.

    config keys:
      client_id, client_secret, tenant_id, site_url  — required
      folder_path                                     — optional (empty = entire library)
      drive_name                                      — optional (empty = default document library)
    """
    client_id = config.get('client_id', '')
    client_secret = config.get('client_secret', '')
    tenant_id = config.get('tenant_id', '')
    site_url = config.get('site_url', '')
    folder_path = config.get('folder_path', '')
    drive_name = config.get('drive_name', '')

    if not all([client_id, client_secret, tenant_id, site_url]):
        print(f'  [sharepoint] Missing required config for {source_name or "unknown"}')
        return []

    # Load fingerprint patterns
    patterns = _load_patterns(fingerprint_path)

    # Authenticate
    try:
        token = _acquire_token(tenant_id, client_id, client_secret)
    except Exception as e:
        print(f'  [sharepoint] Authentication failed for {source_name or "unknown"}: {e}')
        return []

    headers = {'Authorization': f'Bearer {token}'}

    # Resolve site
    try:
        site_id = _resolve_site_id(headers, site_url)
    except Exception as e:
        print(f'  [sharepoint] Failed to resolve site "{site_url}": {e}')
        return []

    # Get drive
    try:
        drive_id = _get_drive(headers, site_id, drive_name or None)
    except Exception as e:
        print(f'  [sharepoint] Failed to get drive: {e}')
        return []

    findings = []
    scanned = 0
    skipped = 0

    try:
        for file_info in _list_files_recursive(headers, drive_id, folder_path or None):
            name = file_info['name']
            path = file_info['path']
            size = file_info['size']
            download_url = file_info['download_url']

            ext = os.path.splitext(name)[1].lower()
            if ext and ext not in _SCANNABLE_EXTENSIONS:
                skipped += 1
                continue
            if size > _MAX_FILE_SIZE:
                skipped += 1
                continue
            if not download_url:
                skipped += 1
                continue

            with tempfile.NamedTemporaryFile(delete=False, suffix=ext or '.tmp') as tmp:
                tmp_path = tmp.name

            try:
                resp = requests.get(download_url, timeout=60)
                resp.raise_for_status()
                with open(tmp_path, 'wb') as f:
                    f.write(resp.content)

                with open(tmp_path, 'r', errors='replace') as f:
                    text = f.read()

                hits = _scan_text(text, patterns)
                for hit in hits:
                    findings.append({
                        'data_source': 'sharepoint',
                        'source': source_name or 'sharepoint',
                        'site_url': site_url,
                        'file_name': name,
                        'file_path': path,
                        'location': path,
                        'pattern_name': hit['pattern_name'],
                        'severity': hit['severity'],
                        'matches': hit['matches'],
                        'sample_text': hit['sample_text'],
                    })
                scanned += 1
            except Exception as e:
                print(f'  [sharepoint] Error scanning {path}: {e}')
            finally:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    except Exception as e:
        print(f'  [sharepoint] Error listing files: {e}')
        return findings

    print(f'  [sharepoint] {site_url}: scanned {scanned} files, skipped {skipped}, found {len(findings)} matches')

    if output_file:
        with open(output_file, 'w') as f:
            json.dump(findings, f, indent=2)

    return findings
