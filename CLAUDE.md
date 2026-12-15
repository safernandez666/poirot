# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Poirot is a Data Security Posture Management (DSPM) platform. It scans data sources (MySQL, S3, Kafka, Google Drive, OneDrive, Oracle) for sensitive data using configurable regex patterns, classifies findings by severity, deduplicates by location hash, and integrates with TheHive for case management.

## Architecture

```
Data Sources → Scanner (regex match) → Severity Classification → Dedup (SQLite) → Alerts + Notifications
                                                                                      ↓
                                                                            Dashboard (Next.js + Flask)
```

**Three main components:**

1. **Scanner engine** (`hawk-scanner/`) — Python. Entry point: `run_hawk_scanner.py`. Each source type has its own native module (`mysql_scanner.py`, `mssql_scanner.py`, `oracle_scanner.py`, `s3_scanner.py`, `kafka_scanner.py`, `gdrive_scanner.py`, `onedrive_scanner.py`); the file-based cloud sources share `cloud_files.py` (listing cache, downloads) and `file_text.py` (text from PDF/Office/ZIP). No hawk_scanner package. Patterns defined in `fingerprint.yml`. Deduplication via `alert_manager.py` (SQLite). Notifications via `notification_manager.py` (SMTP, Slack, Teams, Webhook, TheHive).

2. **Flask API** (`dashboard/api/`) — `api.py` creates the app (gunicorn `api:app`) and registers one blueprint per area: `routes_system` (health, system info, overview, stats), `routes_alerts`, `routes_patterns`, `routes_sources`, `routes_notifications`, `routes_thehive`, `routes_ai`, `routes_scheduler`, `routes_reports` and `routes_scanner` (scan state, run/stop, SSE stream, history, snapshots). Shared config, `.env` helpers, DB helpers, the limiter and the scheduler live in `core.py`; `shared_path.py` makes the modules shared with the scanner importable. Reads/writes `.env` as single source of truth for configuration (in place, see `env_file.py`). Runs scans through the scanner container's internal service (`hawk-scanner/scanner_service.py`, `SCANNER_MODE=service`, token shared via the data volume) or, in Kubernetes, as a local subprocess (`SCANNER_MODE=local`). The dashboard has no Docker socket. Served by gunicorn (1 worker, threads: scan state lives in process memory). `tests/api/route_contract.json` pins every route's access level.

3. **Next.js frontend** (`dashboard/frontend-next/`) — App Router, shadcn/ui, Tailwind CSS, Recharts. All data fetching through `src/hooks/use-api.ts` hook. Static export for Docker (nginx serves files), dev mode with rewrites to Flask at `:5001`.

**Deployment:** Docker Compose with profiles. Nginx reverse proxy (`dashboard/nginx.conf`) serves frontend at `/` and proxies `/api/*` to Flask (`:5000`). SSE support for real-time scan progress.

## Common Commands

### Docker (primary workflow)

```bash
# Full demo with sample data
docker compose --profile demo up -d

# With TheHive + Ollama AI
docker compose --profile demo --profile thehive --profile ollama up -d

# Rebuild after code changes
docker compose build --no-cache

# View logs
docker compose logs -f dashboard
docker compose logs -f hawk-scanner

# Soft reset (clear alerts, scan history, TheHive cases)
sh scripts/docker-reset.sh

# Hard reset
docker compose --profile demo --profile thehive down -v --remove-orphans
```

### Local development

```bash
# Terminal 1: Flask API (runs on :5001)
cd dashboard/api && pip install -r requirements.txt && python api.py

# Terminal 2: Next.js frontend (runs on :3000, proxies /api to :5001)
cd dashboard/frontend-next && npm install && npm run dev
```

### Frontend

```bash
cd dashboard/frontend-next
npm run dev       # Development server
npm run build     # Production build
npm run lint      # ESLint via next lint
```

### No automated tests

Testing is manual: start demo, trigger scan via UI or `curl -X POST http://localhost:8080/api/scanner/run`, verify alerts appear.

## Key Patterns

- **Configuration:** `.env` is the single source of truth. Data sources use `SOURCE_{TYPE}_{NAME}` env vars with JSON values. The API reads/writes `.env` directly.
- **Scanner modes:** Docker exec (default) or local subprocess (auto-detected via `KUBERNETES_SERVICE_HOST` env var).
- **Alert deduplication:** SHA256 hash of `source_type + pattern + location`. Duplicates increment `count` and `reopen_count` instead of creating new rows.
- **Adding a scanner:** Create `hawk-scanner/{type}_scanner.py` with `execute(config, fingerprint_path, output_file, source_name) -> list[dict]`, register in `run_hawk_scanner.py` via `importlib.import_module`.
- **Frontend data fetching:** Use the `useApi<T>(url)` hook from `src/hooks/use-api.ts`. API base is `/api`.
- **Next.js config:** `NEXT_OUTPUT=export` for Docker static build; dev mode uses rewrites to proxy API calls.

## CI/CD

GitHub Actions (`.github/workflows/docker-publish.yml`) builds and pushes scanner + dashboard images to GHCR on push to `theme-cyber` branch.

## Compose Profiles

| Profile | Adds |
|---------|------|
| (none) | scanner + dashboard |
| `demo` | MySQL, LocalStack S3, Redpanda (Kafka), demo data seeder |
| `thehive` | TheHive 5, Cassandra, Elasticsearch |
| `ollama` | Ollama AI for report generation |
