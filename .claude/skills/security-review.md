---
name: security-review
description: Use this skill when reviewing code for security vulnerabilities, handling user input, working with secrets, creating API endpoints, or implementing authentication. Provides comprehensive security checklist adapted for Poirot (Python/Flask + Next.js).
---

# Security Review Skill

This skill ensures all code follows security best practices and identifies potential vulnerabilities. Adapted for the Poirot DSPM platform (Python/Flask backend, Next.js frontend, Docker deployment).

## When to Activate

- Implementing authentication or authorization
- Handling user input or file uploads
- Creating new API endpoints
- Working with secrets or credentials
- Storing or transmitting sensitive data
- Integrating third-party APIs (Ollama, OpenRouter, TheHive)
- Modifying scanner modules or notification channels
- Reviewing Docker configurations

## Security Checklist

### 1. Secrets Management

#### NEVER Do This
```python
# Hardcoded secret
api_key = "sk-or-xxxxx"
db_password = "password123"
```

#### ALWAYS Do This
```python
# Read from .env
api_key = os.environ.get('OPENROUTER_API_KEY', '')
if not api_key:
    raise RuntimeError('OPENROUTER_API_KEY not configured')
```

#### Verification Steps
- [ ] No hardcoded API keys, tokens, or passwords
- [ ] All secrets in .env or environment variables
- [ ] .env in .gitignore
- [ ] No secrets in git history
- [ ] API keys not exposed in API responses or logs

### 2. Input Validation

#### Always Validate User Input (Flask)
```python
from flask import request, jsonify

@app.route('/api/patterns/test-regex', methods=['POST'])
def test_regex():
    data = request.get_json()
    if not data or not data.get('regex'):
        return jsonify({'error': 'regex is required'}), 400

    # Validate regex is safe (ReDoS prevention)
    from safe_regex import validate_regex, safe_findall
    is_valid, msg = validate_regex(data['regex'])
    if not is_valid:
        return jsonify({'error': f'Unsafe regex: {msg}'}), 400

    # Use safe execution with timeout
    matches = safe_findall(data['regex'], data.get('text', ''), timeout=5)
```

#### URL Validation (SSRF Prevention)
```python
from urllib.parse import urlparse

def validate_url(url):
    parsed = urlparse(url)
    if parsed.scheme not in ('http', 'https'):
        return False, 'Only http/https allowed'
    if not parsed.hostname:
        return False, 'Invalid hostname'
    # Block internal networks
    if parsed.hostname in ('localhost', '127.0.0.1', '0.0.0.0'):
        return False, 'Internal URLs not allowed'
    return True, None
```

#### Verification Steps
- [ ] All user inputs validated before processing
- [ ] Regex patterns validated for ReDoS (safe_regex module)
- [ ] URLs validated against SSRF (urlparse, scheme check)
- [ ] File paths validated against path traversal
- [ ] No direct use of user input in shell commands or SQL
- [ ] Error messages don't leak sensitive info

### 3. SQL Injection Prevention

#### NEVER Concatenate SQL
```python
# DANGEROUS - SQL Injection
query = f"SELECT * FROM alerts WHERE pattern_name = '{user_input}'"
cursor.execute(query)
```

#### ALWAYS Use Parameterized Queries
```python
# Safe - parameterized query
cursor.execute(
    'SELECT * FROM alerts WHERE pattern_name = ?',
    (user_input,)
)

# Batch insert
cursor.executemany(
    'INSERT INTO alerts (alert_hash, pattern_name) VALUES (?, ?)',
    [(h, n) for h, n in findings]
)
```

#### Verification Steps
- [ ] All database queries use parameterized queries (? placeholders)
- [ ] No string concatenation or f-strings in SQL
- [ ] executemany() uses parameter tuples, not formatted strings
- [ ] SQLite connections use appropriate isolation levels

### 4. Authentication & Authorization

#### Keycloak JWT Validation (Poirot-specific)
```python
from auth_middleware import require_auth, require_role

# Public endpoint - no auth needed
@app.route('/api/health')
def health():
    return jsonify({'status': 'ok'})

# Authenticated endpoint
@app.route('/api/alerts')
@require_auth
def list_alerts():
    return jsonify(get_alerts())

# Admin-only endpoint
@app.route('/api/ai/config', methods=['POST'])
@require_role('admin')
def update_ai_config():
    # Only admins can change AI provider settings
    ...
```

#### JWT Verification Checklist
- [ ] JWT signature verified (RS256 + JWKS)
- [ ] Token audience validated (aud: "poirot-api")
- [ ] Token issuer validated (iss: Keycloak URL)
- [ ] Token expiration checked
- [ ] Role claims extracted and verified
- [ ] API key fallback properly validated

#### Verification Steps
- [ ] All sensitive endpoints have @require_auth or @require_role
- [ ] Admin operations restricted to admin role
- [ ] No auth bypass in error handlers
- [ ] Generic exception handlers don't mask auth errors

### 5. XSS Prevention

#### Frontend (React/Next.js)
```typescript
// React auto-escapes by default - SAFE
<p>{userInput}</p>

// DANGEROUS - avoid dangerouslySetInnerHTML with user data
<div dangerouslySetInnerHTML={{ __html: userInput }} />

// If needed, sanitize first
import DOMPurify from 'isomorphic-dompurify'
<div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(userInput) }} />
```

#### Verification Steps
- [ ] No dangerouslySetInnerHTML with unsanitized user data
- [ ] Pattern names and finding data escaped in UI
- [ ] API responses don't include executable content
- [ ] CSP headers configured

### 6. SSRF Prevention (Poirot-specific)

#### Ollama/OpenRouter URL Validation
```python
def _resolve_ollama_url():
    from urllib.parse import urlparse
    url = (data.get('url') or '').strip()
    if url:
        parsed = urlparse(url)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname:
            return None, 'Invalid URL: only http/https allowed'
    return url.rstrip('/'), None
```

#### Verification Steps
- [ ] User-supplied URLs validated (scheme, hostname)
- [ ] No SSRF via Ollama URL configuration
- [ ] OpenRouter calls hardcoded to openrouter.ai domain
- [ ] Webhook URLs validated before sending notifications
- [ ] TheHive URL validated

### 7. ReDoS Prevention (Poirot-specific)

#### Safe Regex Execution
```python
from safe_regex import validate_regex, safe_findall

# Validate pattern before use
is_valid, error_msg = validate_regex(user_pattern)
if not is_valid:
    return jsonify({'error': f'Unsafe pattern: {error_msg}'}), 400

# Execute with timeout
results = safe_findall(user_pattern, text, timeout=5)
```

#### Verification Steps
- [ ] All user-provided regex goes through validate_regex()
- [ ] Regex execution uses safe_findall() with timeout
- [ ] Scanner patterns from fingerprint.yml are trusted but cached
- [ ] TimeoutError properly handled

### 8. Rate Limiting

#### Flask Rate Limiting
```python
from flask_limiter import Limiter

limiter = Limiter(app, key_func=get_remote_address)

@app.route('/api/patterns/generate-regex', methods=['POST'])
@limiter.limit("10 per minute")
@require_role('admin')
def generate_regex():
    ...
```

#### Verification Steps
- [ ] Rate limiting on AI endpoints (generate-regex, analyze)
- [ ] Rate limiting on scan trigger endpoint
- [ ] Rate limiting on auth endpoints
- [ ] Appropriate limits (not too high, not too low)

### 9. Thread Safety (Poirot-specific)

#### Parallel Scanner Workers
```python
# Safe - each worker gets its own connection
with ThreadPoolExecutor(max_workers=4) as pool:
    futures = [pool.submit(_scan_table, table) for table in tables]

def _scan_table(table):
    conn = create_new_connection()  # Own connection per thread
    try:
        # scan logic
    finally:
        conn.close()
```

#### Verification Steps
- [ ] No shared mutable state between parallel workers
- [ ] Each thread has its own DB connection/cursor
- [ ] Locks used for shared counters (ai_lock, _scan_lock)
- [ ] Queue used for producer-consumer patterns
- [ ] Thread-safe cache implementations

### 10. Docker Security

#### Verification Steps
- [ ] No secrets in Dockerfiles or docker-compose.yml
- [ ] Images use specific tags (not :latest in production)
- [ ] Containers run as non-root where possible
- [ ] Internal services not exposed to host unnecessarily
- [ ] Network segmentation (hawk-network)
- [ ] Volume mounts don't expose sensitive host paths

## Pre-Deployment Security Checklist

Before ANY production deployment:

- [ ] **Secrets**: No hardcoded secrets, all in env vars/.env
- [ ] **Input Validation**: All user inputs validated
- [ ] **SQL Injection**: All queries parameterized
- [ ] **XSS**: User content escaped/sanitized
- [ ] **SSRF**: URL validation on all user-supplied URLs
- [ ] **ReDoS**: User regex validated and executed with timeout
- [ ] **Authentication**: @require_auth on all sensitive endpoints
- [ ] **Authorization**: @require_role for admin operations
- [ ] **Rate Limiting**: Enabled on expensive/AI endpoints
- [ ] **Thread Safety**: No shared state in parallel workers
- [ ] **Error Handling**: No sensitive data in error responses
- [ ] **Logging**: No secrets in logs
- [ ] **Docker**: No secrets in images or compose files
- [ ] **Dependencies**: No known vulnerabilities

**Remember**: Security is not optional. One vulnerability can compromise the entire platform. When in doubt, err on the side of caution.
