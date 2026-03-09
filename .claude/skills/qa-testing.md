---
name: qa-testing
description: Use this skill when writing tests, validating features, performing QA, or creating test plans. Adapted for Poirot (Docker-based testing, Flask API validation, Next.js frontend QA).
---

# QA Testing Patterns (Poirot)

Comprehensive QA and testing patterns for the Poirot DSPM platform. Docker environment testing, API validation, frontend QA, and security verification.

## When to Activate

- Writing or running test plans
- Validating API endpoints (response codes, payloads, auth)
- Testing scan workflows end-to-end
- Verifying UI components and pages
- Regression testing after changes
- Performance benchmarking scans
- Security validation (auth enforcement, unauthorized access)

## Poirot Test Environment Setup

### Start Demo Environment

```bash
# Full demo with all sources
docker compose --profile demo up -d

# With AI + TheHive
docker compose --profile demo --profile ollama --profile thehive up -d

# Verify all containers are running
docker compose ps

# Check logs for errors
docker compose logs -f dashboard
docker compose logs -f hawk-scanner
```

### Reset Between Tests

```bash
# Soft reset (clear alerts, scan history, TheHive cases)
sh scripts/docker-reset.sh

# Hard reset (remove volumes)
docker compose --profile demo down -v --remove-orphans
```

## API Testing Patterns

### Authentication Testing

```bash
# Get JWT token from Keycloak
TOKEN=$(curl -s -X POST \
  "http://localhost:8080/auth/realms/poirot/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=password&client_id=poirot-api&username=poirot-admin&password=admin" \
  | jq -r '.access_token')

# Test authenticated endpoint
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/alerts | jq .

# Test unauthenticated access (should return 401)
curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/api/alerts
# Expected: 401

# Test wrong role (analyst trying admin endpoint)
ANALYST_TOKEN=$(curl -s -X POST \
  "http://localhost:8080/auth/realms/poirot/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=password&client_id=poirot-api&username=analyst-user&password=Test1234!" \
  | jq -r '.access_token')
curl -s -o /dev/null -w "%{http_code}" \
  -H "Authorization: Bearer $ANALYST_TOKEN" \
  -X POST http://localhost:8080/api/ai/config \
  -H "Content-Type: application/json" \
  -d '{"provider":"ollama"}'
# Expected: 403
```

### Scan Workflow Testing

```bash
# Trigger a scan
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/scanner/run | jq .

# Monitor scan progress via SSE
curl -s -N -H "Authorization: Bearer $TOKEN" \
  "http://localhost:8080/api/scanner/stream?scan_id=SCAN_ID"

# Verify alerts were created
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/alerts | jq '.total_alerts'

# Verify scan snapshots
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/scans | jq '.scans | length'

# Compare two scans
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:8080/api/scans/compare?before=SCAN1&after=SCAN2" | jq .
```

### Endpoint Validation Checklist

```bash
# For each endpoint, verify:
# 1. Success case (200)
# 2. Auth required (401 without token)
# 3. Role enforcement (403 for wrong role)
# 4. Input validation (400 for bad input)
# 5. Response schema matches contract
```

## Frontend QA Patterns

### Visual Checklist

- [ ] Dashboard loads without console errors
- [ ] Alerts table shows correct data
- [ ] Severity badges have correct colors (CRITICAL=red, HIGH=orange, MEDIUM=yellow, LOW=blue)
- [ ] Charts render without flicker (Skeleton → Data transition)
- [ ] Dark theme consistent across all pages
- [ ] Responsive layout works on mobile widths
- [ ] Loading states show Skeleton components
- [ ] Error states show user-friendly messages

### Page-by-Page QA

#### Dashboard (/)
- [ ] Stats cards show correct counts
- [ ] Alerts by Source chart renders
- [ ] Severity distribution chart renders
- [ ] Recent alerts list populated
- [ ] No duplicate API calls in Network tab

#### Alerts (/alerts)
- [ ] Table loads with all alerts
- [ ] Sorting works (by severity, date, count)
- [ ] Search/filter works
- [ ] Alert detail modal shows full info
- [ ] Status changes persist (acknowledge, resolve)

#### Scans (/scans)
- [ ] Scan history table shows past scans
- [ ] Source names show actual sources (not "all")
- [ ] Trigger scan button works
- [ ] Progress bar updates via SSE
- [ ] Timestamps visible in progress events

#### Compare (/compare)
- [ ] Scan selector shows full details (source:name — date — N findings)
- [ ] New findings highlighted in green
- [ ] Resolved findings highlighted with strikethrough
- [ ] Unchanged findings in collapsed section
- [ ] Stats summary accurate

#### Settings (/settings)
- [ ] Integration cards toggle correctly
- [ ] AI provider selector works (Ollama/OpenRouter)
- [ ] Test connection buttons work
- [ ] Settings persist after page reload
- [ ] Ollama status shows connected/warning correctly

#### Patterns (/patterns)
- [ ] Pattern list loads
- [ ] Add/edit pattern works
- [ ] AI regex generator modal opens
- [ ] Generated regex can be tested
- [ ] Test results show matches

## Scan Performance Benchmarking

### Measure Scan Duration

```bash
# Time a full scan
START=$(date +%s)
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/scanner/run
# Wait for completion...
END=$(date +%s)
echo "Duration: $((END - START)) seconds"

# Check duration from scan snapshot
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/scans | jq '.scans[0].duration_seconds'
```

### Performance Baselines (as of 2026-03-08)

| Source | Target | Actual |
|--------|--------|--------|
| MySQL | < 2 min | ~1:55 |
| S3 | < 1 min | ~0:45 |
| Kafka | < 3 min | ~2:30 |

## Regression Testing

### After Backend Changes
1. Run full scan — verify no errors in logs
2. Check alert count matches expected
3. Verify notifications sent (check SMTP, Slack, etc.)
4. Confirm scan snapshots created with correct metadata
5. Test AI classification still works

### After Frontend Changes
1. Hard refresh (Ctrl+Shift+R) to clear cache
2. Check browser console for errors
3. Navigate all pages — verify no broken routes
4. Check Network tab — no failed API calls
5. Verify dark theme consistency

### After Auth Changes
1. Test all 4 user roles (admin, analyst, viewer, unauthenticated)
2. Verify admin-only endpoints blocked for non-admins
3. Confirm JWT token refresh works
4. Test API key fallback if configured

## QA Report Template

```markdown
# QA Report — [Feature/Sprint Name]
Date: YYYY-MM-DD
Tester: Rami

## Environment
- Docker Compose profiles: demo, ollama
- Browser: Chrome/Firefox
- Images: ghcr.io/safernandez666/poirot-{scanner,dashboard}:latest

## Test Results

### API Tests
| Endpoint | Method | Auth | Expected | Actual | Status |
|----------|--------|------|----------|--------|--------|
| /api/alerts | GET | Bearer | 200 | 200 | PASS |
| /api/alerts | GET | None | 401 | 401 | PASS |

### UI Tests
| Page | Test | Expected | Actual | Status |
|------|------|----------|--------|--------|
| Dashboard | Charts render | No flicker | OK | PASS |

### Performance
| Metric | Baseline | Current | Status |
|--------|----------|---------|--------|
| MySQL scan | 2:58 | 1:55 | IMPROVED |

### Issues Found
1. [BUG] Description — Severity: HIGH/MEDIUM/LOW
   - Steps to reproduce: ...
   - Expected: ...
   - Actual: ...

## Summary
- Total tests: N
- Passed: N
- Failed: N
- Blocked: N
```

## Pre-Report Checklist

- [ ] All critical paths tested (scan, alerts, notifications)
- [ ] Auth tested for all roles
- [ ] No console errors in browser
- [ ] No unhandled exceptions in API logs
- [ ] Performance within acceptable baselines
- [ ] Screenshots attached for UI issues

**Remember:** Test the happy path AND the edge cases. Break things before users do.
