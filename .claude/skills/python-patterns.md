---
name: python-patterns
description: Use this skill when writing Python backend code, Flask endpoints, scanner modules, or optimizing performance. Adapted for Poirot (Flask API, SQLite, scanner architecture).
---

# Python Development Patterns (Poirot)

Idiomatic Python patterns for the Poirot DSPM backend. Flask API, SQLite, scanner modules, and AI integration.

## When to Activate

- Writing new Flask API endpoints
- Implementing scanner modules
- Working with SQLite database operations
- Optimizing performance (threading, caching, batching)
- Handling configuration via .env

## Poirot-Specific Patterns

### Flask Endpoint Pattern

```python
@app.route('/api/resource', methods=['GET'])
@require_auth
def list_resources():
    """List all resources."""
    try:
        conn = _get_db()
        c = conn.cursor()
        c.execute('SELECT * FROM resources ORDER BY created_at DESC')
        rows = c.fetchall()
        return jsonify({'resources': [dict(r) for r in rows]})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        conn.close()
```

### Admin-Only Endpoint

```python
@app.route('/api/admin/config', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def update_config():
    data = request.get_json()
    if not data:
        return jsonify({'error': 'Request body required'}), 400
    # ... process admin action
```

### .env Configuration Pattern

```python
def _env_get(key, default=''):
    """Read from .env file (single source of truth)."""
    env_path = os.path.join(os.path.dirname(__file__), '..', '.env')
    if os.path.exists(env_path):
        with open(env_path) as f:
            for line in f:
                line = line.strip()
                if line.startswith(f'{key}='):
                    return line.split('=', 1)[1].strip().strip('"').strip("'")
    return os.environ.get(key, default)
```

### AI Provider Abstraction

```python
def _call_ai(prompt, system_prompt=None, temperature=0.7, max_tokens=600, timeout=120):
    """Route AI calls to configured provider (Ollama or OpenRouter)."""
    provider = _get_ai_provider()

    if provider == 'openrouter':
        api_key = _env_get('OPENROUTER_API_KEY', '').strip()
        if not api_key:
            raise RuntimeError('OpenRouter API key not configured.')
        # ... OpenRouter API call
    else:
        # ... Ollama API call

    return {'text': response_text, 'model': model_name}
```

## SQLite Patterns

### Parameterized Queries (Always)

```python
# GOOD: Parameterized
c.execute('SELECT * FROM alerts WHERE alert_hash = ?', (hash_value,))

# GOOD: Batch insert
c.executemany(
    'INSERT INTO alerts (alert_hash, pattern_name, severity) VALUES (?, ?, ?)',
    [(f['hash'], f['name'], f['severity']) for f in findings]
)

# BAD: String interpolation (SQL injection!)
c.execute(f"SELECT * FROM alerts WHERE pattern_name = '{name}'")
```

### Schema Migration Pattern

```python
def _ensure_column(conn, table, column, col_type, default=None):
    """Add column if it doesn't exist (safe migration)."""
    c = conn.cursor()
    c.execute(f"PRAGMA table_info({table})")
    columns = [row[1] for row in c.fetchall()]
    if column not in columns:
        default_clause = f" DEFAULT {default}" if default is not None else ""
        c.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_type}{default_clause}")
        conn.commit()
```

## Scanner Module Pattern

### Standard Scanner Interface

```python
def execute(config, fingerprint_path, output_file, source_name):
    """
    Scan a data source for sensitive data.

    Args:
        config: Source configuration dict (from .env JSON)
        fingerprint_path: Path to fingerprint.yml patterns
        output_file: Path to write results JSON
        source_name: Human-readable source identifier

    Returns:
        list[dict]: List of finding dicts
    """
    findings = []
    # ... scan logic
    return findings
```

### Parallel Worker Pattern

```python
from concurrent.futures import ThreadPoolExecutor, as_completed

def execute(config, fingerprint_path, output_file, source_name):
    findings = []
    tables = get_tables(config)

    with ThreadPoolExecutor(max_workers=min(4, len(tables))) as pool:
        futures = {
            pool.submit(_scan_table, config, table, patterns): table
            for table in tables
        }
        for future in as_completed(futures):
            table = futures[future]
            try:
                findings.extend(future.result())
            except Exception as e:
                emit_event({'type': 'error', 'message': f'{table}: {e}'})

    return findings

def _scan_table(config, table, patterns):
    """Each worker gets its own DB connection."""
    conn = create_connection(config)  # Own connection per thread
    try:
        # ... scan table
        return table_findings
    finally:
        conn.close()
```

### Safe Regex Usage

```python
from safe_regex import safe_findall, validate_regex, get_compiled

# For user-provided patterns: validate first
is_valid, error = validate_regex(user_pattern)
if not is_valid:
    return {'error': f'Unsafe pattern: {error}'}, 400

# For scanning: use cached compiled patterns
matches = safe_findall(pattern, text, timeout=5)

# For hot loops: pre-compile
compiled = get_compiled(pattern)
matches = compiled.findall(text)
```

## Concurrency Patterns

### ThreadPoolExecutor for I/O

```python
from concurrent.futures import ThreadPoolExecutor, as_completed

def fetch_all(urls):
    with ThreadPoolExecutor(max_workers=5) as pool:
        futures = {pool.submit(requests.get, url): url for url in urls}
        results = {}
        for future in as_completed(futures):
            url = futures[future]
            try:
                results[url] = future.result()
            except Exception as e:
                results[url] = f"Error: {e}"
    return results
```

### Queue + Worker Thread

```python
import queue
from threading import Thread

def streaming_processor(items, process_fn):
    q = queue.Queue()

    def worker():
        batch = []
        while True:
            item = q.get()
            if item is None:  # Sentinel
                break
            batch.append(item)
            if len(batch) >= BATCH_SIZE:
                process_fn(batch)
                batch = []
        if batch:
            process_fn(batch)

    thread = Thread(target=worker)
    thread.start()

    for item in items:
        q.put(item)

    q.put(None)  # Sentinel
    thread.join()
```

### Thread-Safe Shared State

```python
import threading

_lock = threading.Lock()
_shared_counter = 0

def increment():
    global _shared_counter
    with _lock:
        _shared_counter += 1
```

## Error Handling

```python
# Specific exceptions with context
try:
    resp = requests.post(url, json=payload, timeout=30)
    resp.raise_for_status()
except requests.exceptions.ConnectionError:
    return jsonify({'error': f'Cannot connect to {url}'}), 502
except requests.exceptions.Timeout:
    return jsonify({'error': 'Request timed out (30s)'}), 504
except requests.exceptions.HTTPError as e:
    return jsonify({'error': f'HTTP error: {e.response.status_code}'}), 502
except Exception as e:
    return jsonify({'error': str(e)}), 500
```

## Performance Patterns

### Caching

```python
# Simple dict cache
_cache = {}

def get_cached(key, fetcher, ttl=300):
    if key in _cache:
        value, timestamp = _cache[key]
        if time.time() - timestamp < ttl:
            return value
    value = fetcher()
    _cache[key] = (value, time.time())
    return value
```

### Batch Processing

```python
# Process items in batches instead of one-by-one
def process_in_batches(items, batch_size=10, process_fn=None):
    for i in range(0, len(items), batch_size):
        batch = items[i:i + batch_size]
        process_fn(batch)
```

## Pre-Commit Checklist

- [ ] All SQL uses parameterized queries (? placeholders)
- [ ] New endpoints have @require_auth or @require_role
- [ ] Rate limiting on expensive operations
- [ ] User input validated before processing
- [ ] Exceptions caught specifically (not bare except)
- [ ] Thread workers use own connections/resources
- [ ] No secrets hardcoded
- [ ] .env read via _env_get() helper

**Remember:** Explicit is better than implicit. Readability counts. Errors should never pass silently.
