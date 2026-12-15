<p align="center">
  <img src="screenshots/logo.png" alt="Poirot DSPM" width="380">
</p>
<p align="center">
  <strong>Data Security Posture Management</strong><br>
  Detect, classify and manage sensitive data across your data sources.
</p>
<p align="center">
  <a href="https://www.loom.com/share/410cab64f9084212aff7911729f8896b">
    <img src="https://cdn.loom.com/sessions/thumbnails/410cab64f9084212aff7911729f8896b-0d94a39cb9200ceb-full-play.gif#t=0.1" alt="Demo" width="400">
  </a>
</p>

<p align="center">
  <a href="https://www.python.org/"><img src="https://img.shields.io/badge/python-3.11-blue.svg" alt="Python"></a>
  <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/docker-compose-blue.svg" alt="Docker"></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-15-black.svg" alt="Next.js"></a>
  <a href="https://thehive-project.org/"><img src="https://img.shields.io/badge/TheHive-5.0-orange.svg" alt="TheHive"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License"></a>
</p>

> Blog: [La Batalla Perdida de la Clasificacion de la Informacion](https://blog.santiagoagustinfernandez.com/la-batalla-perdida-de-la-clasificacion-de-la-informacion)

---

## What is Poirot?

Poirot scans data sources looking for **sensitive information** (credit cards, credentials, PII) using configurable regex patterns. It classifies findings by severity, deduplicates by location, and can automatically create cases in **TheHive** for case management.

### Pipeline

```
Data Sources → Hawk-Eye Scanner (regex) → Severity Classification → Deduplication (SQLite) → Alerts + Notifications
```

### Features

- Scan **MySQL, S3, Apache Kafka, Google Drive, OneDrive** for sensitive data
- Configurable regex patterns (credit cards, SSNs, AWS keys, passwords, JWTs…)
- Severity classification: CRITICAL / HIGH / MEDIUM / LOW
- Deduplication by location hash — same finding reopens instead of duplicating
- Web dashboard: KPIs, timeline, alerts table, source management, pattern CRUD
- Notifications: SMTP, Slack, Microsoft Teams, Webhook
- Case management integration with **TheHive 5**
- AI-powered email reports via **Ollama** (optional)
- Scheduled scans

---

## Screenshots

### Dashboard
<img src="screenshots/Dashboard.jpg" alt="Dashboard" width="800">

### Scans
<img src="screenshots/Scans.jpg" alt="Scans" width="800">

### Alerts
<img src="screenshots/Alerts.jpg" alt="Alerts" width="800">

### Reports
<img src="screenshots/Reports.jpg" alt="Reports" width="800">

### Sources
<img src="screenshots/Sources.jpg" alt="Sources" width="800">

### Patterns
<img src="screenshots/Patterns.jpg" alt="Patterns" width="800">

### Cases (TheHive Integration)
<img src="screenshots/Cases.jpg" alt="Cases" width="800">

### Settings
<img src="screenshots/Settings_1.jpg" alt="Settings" width="800">
<img src="screenshots/Settings_2.jpg" alt="Settings" width="800">

### Notifications
**Slack:**
<img src="screenshots/Slack.jpg" alt="Slack" width="600">

**Email:**
<img src="screenshots/Correo.jpg" alt="Email" width="600">

---

## Quick Start

### Prerequisites

- Docker Engine 20.10+
- Docker Compose v2+

### Mode 1 — App only (no demo data)

Starts just the scanner and dashboard. Connect your own data sources via the UI.

```bash
git clone https://github.com/safernandez666/poirot.git
cd poirot

cp .env.example .env          # optional: configure notifications

docker compose up -d
```

Dashboard: **http://localhost:8080**

Add your data sources at **Sources** and run your first scan.

### Authentication

Poirot uses **Keycloak** as identity provider. It starts automatically with `docker compose up`.

| Service | URL | Credentials |
|---------|-----|-------------|
| Dashboard | http://localhost:8080 | Redirects to Keycloak login |
| Keycloak Admin Console | http://localhost:8180 | `admin` / generated on first start |

**Credentials are generated on the first start** (there are no default
passwords). Read them once with:

```bash
docker compose logs poirot-init
```

It shows the Keycloak admin password and the initial password of the
pre-configured users. They are stored in the `poirot_secrets` volume; to
choose your own, set `KC_ADMIN_PASSWORD`, `POIROT_INITIAL_PASSWORD`,
`KC_API_CLIENT_SECRET` and/or `API_KEY_SECRET` in `.env` before the first start.

#### Pre-configured Users

| User | Role | Permissions |
|------|------|-------------|
| `admin-user` | **admin** | Full access — settings, sources, patterns, scans, delete |
| `analyst-user` | **analyst** | Run scans, add sources/patterns — no settings or delete |
| `viewer-user` | **viewer** | Read-only — dashboard, alerts, timeline, reports |

> All of them start with the initial password and must set a new one at first login.

> **Upgrading** an install that already had Keycloak: existing users and
> passwords are kept, and `poirot-init` warns that the old public defaults
> (`admin`/`admin`, the `poirot-api` client secret, the API key salt) are still
> in use and explains how to rotate them.

#### API Keys

Admins can create API keys at **Settings → Security** (or via API) for programmatic access. Each key is scoped to a role (admin, analyst, viewer).

```bash
# Use an API key instead of JWT
curl -H "X-API-Key: poirot_abc123..." http://localhost:8080/api/stats
```

#### SSL Mode

Configure Keycloak SSL requirements at **Settings → Security** without editing files or rebuilding:

| Mode | Description |
|------|-------------|
| `none` | No SSL required (development) |
| `external` | SSL for external requests only (recommended for production) |
| `all` | SSL for all requests |

Changes apply immediately to Keycloak and are persisted in `.env` (`KC_SSL_REQUIRED`) for restart survival.

#### Keycloak Details

| Setting | Value |
|---------|-------|
| Realm | `poirot` |
| Dashboard client | `poirot-dashboard` (public, PKCE S256) |
| API client | `poirot-api` (confidential, service account) |
| Roles | `admin`, `analyst`, `viewer` |
| Brute force protection | Enabled (5 failures → 5 min lockout) |

#### Remote Access (non-localhost)

If you access Poirot from a remote machine (e.g. `http://192.168.1.100:8080` instead of `localhost`), you **must** update `KEYCLOAK_PUBLIC_URL` in your `.env` to match the server's IP:

```bash
# .env — set to your server's IP/hostname, NOT localhost
KEYCLOAK_PUBLIC_URL=http://192.168.1.100:8180
```

Without this, JWT tokens will fail validation with a 401 error because the token issuer (`http://192.168.1.100:8180/...`) won't match the backend's expected issuer (`http://localhost:8180/...`).

You also need to ensure the `poirot-api` client in Keycloak has an **audience mapper** configured so tokens include `aud: "poirot-api"`. This is pre-configured in the default realm export, but if you recreated the realm manually, add it at: **Keycloak Admin → Clients → poirot-api → Client scopes → poirot-api-dedicated → Add mapper → Audience**.

#### Disabling Authentication

Set `AUTH_ENABLED=false` in `.env` to bypass authentication (default for backwards compatibility).

---

### Mode 2 — Full demo (with sample data)

Starts everything: scanner, dashboard + MySQL, S3 (LocalStack) and Apache Kafka pre-loaded with synthetic PII/credential data. The `demo-setup` service seeds all three automatically on first run.

```bash
git clone https://github.com/safernandez666/poirot.git
cd poirot

cp .env.example .env          # includes demo SOURCE_* vars

docker compose --profile demo up -d
```

Wait ~30 seconds for `demo-setup` to finish seeding data (check with `docker logs demo-setup -f`), then open **http://localhost:8080** and run a scan — findings will appear immediately.

**What gets created automatically:**

| Source | Contents |
|---|---|
| MySQL `pocdb` | 4 tables (customers, payments, users, servers) × 20 rows each with credit cards, SSNs, AWS keys, private keys |
| S3 `poc-bucket` | 5 files: customers.json, config/secrets.json, logs/app.json, finance/transactions.json, crypto/wallets.json |
| Kafka | 3 topics (transactions, employee_data, app_logs) × 50 messages with credit cards, SSNs, credentials |

### Mode 3 — Oracle demo

Starts Oracle XE 21c with synthetic sensitive data for testing the Oracle scanner.

```bash
docker compose --profile oracle up -d
```

Wait ~2 minutes for Oracle XE to initialize, then the `oracle-setup` container seeds 4 tables:

| Table | Contents |
|---|---|
| `CUSTOMERS` | 20 rows: credit cards, SSNs, AWS keys, emails, Bitcoin addresses |
| `PAYMENTS` | 20 rows: credit cards, IBANs, amounts |
| `EMPLOYEES` | 20 rows: SSNs, passwords, AWS access/secret keys |
| `SERVERS` | 20 rows: SSH private keys, JWT tokens, internal IPs |

The Oracle source is pre-configured: go to **Sources** in the dashboard and you'll see it, or run a scan directly.

> **Note**: Oracle XE requires ~2GB RAM. On Apple Silicon, Docker will emulate x86_64 which may be slower.

---

## Compose Profiles

| Command | What starts |
|---|---|
| `docker compose up -d` | scanner + dashboard + Keycloak |
| `docker compose --profile demo up -d` | + MySQL + LocalStack S3 + Redpanda (Kafka) + auto data seeding |
| `docker compose --profile oracle up -d` | + Oracle XE 21c + auto data seeding (4 tables, 80 rows) |
| `docker compose --profile thehive up -d` | + TheHive + Cassandra + Elasticsearch |
| `docker compose --profile ollama up -d` | + Ollama AI |

Profiles can be combined:

```bash
# Full demo + TheHive + Ollama
docker compose --profile demo --profile thehive --profile ollama up -d
```

---

## Stack

| Component | Technology | Profile | Port |
|---|---|---|---|
| Scanner | Python 3.11 + hawk-eye | core | — |
| Dashboard | Next.js + Flask | core | `:8080` |
| Keycloak | Keycloak 26.1 | core | `:8180` |
| Demo DB | MySQL 8.0 | demo | `:3306` |
| Demo Oracle | Oracle XE 21c | oracle | `:1521` |
| Demo Object Storage | LocalStack S3 | demo | `:4566` |
| Demo Event Streaming | Redpanda (Kafka) | demo | `:19092` |
| Case Management | TheHive 5.0 | thehive | `:9000` |
| AI Reports | Ollama | ollama | `:11434` |

---

## TheHive Setup

After starting with `--profile thehive`:

1. Go to **http://localhost:9000** (user: `admin@thehive.local` / pass: `secret`)
2. Create organisation `poirot`
3. Create user `poirot@thehive.local` with **org-admin** profile
4. Generate an API Key for that user
5. In Poirot dashboard go to **Settings → TheHive**, enable it, paste the API Key and click **Connect**

---

## Notifications

Configure in the dashboard at **Settings → Notifications**.

### SMTP (Email)

| Field | Example |
|---|---|
| Host | `smtp.gmail.com` |
| Port | `587` |
| Username | `your-email@gmail.com` |
| Password | Gmail [App Password](https://support.google.com/accounts/answer/185833) |
| To Addresses | `security@yourcompany.com` |

#### Email Theme

When Ollama is enabled, scan reports are sent as rich HTML emails. Two themes are available:

| Theme | Background | Style |
|---|---|---|
| `light` | White | Professional, clean (default) |
| `dark_cyber` | Black `#0a0a0f` | Neon cyan, matches the dashboard |

Configure in `hawk-scanner/connection.yml` under the SMTP block:

```yaml
notifications:
  smtp:
    email_theme: "dark_cyber"   # or "light" (default)
```

### Slack

1. [api.slack.com/apps](https://api.slack.com/apps) → Create App → Incoming Webhooks → Add Webhook
2. Paste the Webhook URL in **Settings → Notifications → Slack**

### Microsoft Teams

1. Channel → **...** → Connectors → Incoming Webhook → Configure
2. Paste the Webhook URL in **Settings → Notifications → Teams**

### Webhook (Generic)

Any HTTP endpoint — configure URL, method and custom headers.

---

## AI-Powered Reports (Ollama)

When enabled, scan notifications include a professional HTML email with severity cards, source breakdown and an AI-generated analysis paragraph.

**Option A — Host Ollama (recommended)**
```bash
ollama pull llama3.1
# In Settings → AI (Ollama): URL = http://host.docker.internal:11434
```

**Option B — Docker**
```bash
docker compose --profile ollama up -d
# In Settings → AI (Ollama): URL = http://ollama:11434
```

---

## Cloud Storage Sources

Both scan text/config files, CSV, PDF, Word, Excel, PowerPoint and ZIP
archives (Google Docs/Sheets/Slides are exported to text); unchanged files
are skipped on later scans. Full field reference under `/docs` in the dashboard.

### Google Drive

1. [Google Cloud Console](https://console.cloud.google.com/) → enable the **Google Drive API**
2. IAM & Admin → Service Accounts → create one → Keys → add a **JSON** key
3. Share the folders to scan with the service account's email, or (Google
   Workspace) grant it domain-wide delegation for
   `https://www.googleapis.com/auth/drive.readonly` and set `impersonate_user`
4. Add the source in **Sources** and paste the JSON key (or set `credentials_file`)

### OneDrive

1. [Azure Portal](https://portal.azure.com/) → App Registrations → New registration
2. API Permissions → Microsoft Graph → **Application** → `Files.Read.All`
   (+ `Sites.Read.All` for SharePoint) → grant admin consent
3. Copy Client ID, Tenant ID, generate a Client Secret
4. Add the source in **Sources** with `user_id` (a user's OneDrive) or
   `drive_id` (a SharePoint library). Delegated access with a `refresh_token`
   is also supported.

---

## Patterns

Defined in `hawk-scanner/fingerprint.yml` or via the UI (Patterns page).

| Category | Examples | Severity |
|---|---|---|
| Payment Cards | Visa, Mastercard, Amex | CRITICAL |
| Credentials | AWS Secret Key, Private Keys | CRITICAL |
| PII/Access | SSN, AWS Access Key, JWT, Passwords | HIGH |
| Contact | Email, Phone, IBAN | MEDIUM |
| Crypto | Bitcoin Address | LOW |

---

## Configuration

Settings are stored in **`.env`** (single source of truth):

```bash
# Data sources
SOURCE_MYSQL_POC_MYSQL={"host":"hawk-mysql","port":3306,"user":"root","password":"rootpassword","database":"pocdb"}
SOURCE_S3_POC_BUCKET={"access_key":"test","secret_key":"test","bucket_name":"poc-bucket","endpoint_url":"http://localstack:4566"}
SOURCE_KAFKA_DEMO={"bootstrap_servers":"redpanda:9092","topics":"transactions,employee_data,app_logs","max_messages":"500"}

# Notifications (all disabled by default)
SLACK_ENABLED=false
SMTP_ENABLED=false
```

After changing settings in the UI, restart containers: `docker compose restart`

---

## Reset

### Soft reset — clear scan data only (containers keep running)

Clears alerts, scan history, TheHive cases and temp files. Does **not** touch containers or volumes.

```bash
sh scripts/docker-reset.sh
```

### Hard reset — tear down everything

```bash
# Stop all containers and remove volumes (demo data will be re-seeded on next up)
docker compose --profile demo --profile thehive down -v --remove-orphans

# Optionally clean local files too
rm -f hawk-scanner/data/alerts.db
rm -rf localstack_data/*
```

---

## API Reference

| Endpoint | Method | Description |
|---|---|---|
| `/api/health` | GET | Health check |
| `/api/stats` | GET | Dashboard KPIs |
| `/api/auth/config` | GET | Auth configuration (public) |
| `/api/auth/me` | GET | Current user info |
| `/api/auth/api-keys` | GET/POST | List/create API keys (admin) |
| `/api/auth/api-keys/<id>` | DELETE | Revoke API key (admin) |
| `/api/auth/users` | GET | List Keycloak users (admin) |
| `/api/auth/keycloak/realm` | GET/PUT | Get/update realm settings — SSL mode (admin) |
| `/api/alerts` | GET | Alerts with filters |
| `/api/alerts/export` | GET | Export CSV/JSON |
| `/api/config/patterns` | GET/POST | List/add patterns |
| `/api/config/patterns/<name>` | PUT/DELETE | Edit/delete pattern |
| `/api/config/sources` | GET/POST | List/add sources |
| `/api/config/sources/<type>/<name>` | DELETE | Delete source |
| `/api/config/sources/health` | GET | Connectivity check |
| `/api/config/notifications` | GET | All channels |
| `/api/config/notifications/<ch>` | PUT | Update channel |
| `/api/config/notifications/<ch>/test` | POST | Send test alert |
| `/api/scanner/run` | POST | Trigger scan |
| `/api/scanner/status` | GET | Scan status |
| `/api/scanner/history` | GET | Scan history |
| `/api/reports/generate` | POST | Generate PDF/Excel/JSON report |
| `/api/reports` | GET | Report history |
| `/api/reports/<id>/download` | GET | Download report |
| `/api/reports/analyze` | POST | AI analysis (Ollama) |
| `/api/thehive/status` | GET | TheHive connection |
| `/api/thehive/cases` | GET | List cases |
| `/api/thehive/sync` | POST | Sync pending alerts |

---

## Local Development

```bash
# Terminal 1 — Flask API (dev server on :5001, uses hawk-scanner/ config files)
pip install -r dashboard/api/requirements.txt
python dashboard/dev.py

# Terminal 2 — Next.js Frontend
cd dashboard/frontend-next
npm install
npm run dev
```

API: `http://localhost:5001` | Frontend: `http://localhost:3000`

---

## Project Structure

```
.
├── docker-compose.yml          # Orchestration (profiles: demo, thehive, ollama)
├── Dockerfile                  # Scanner + demo-setup image
├── .env.example                # Environment template
│
├── hawk-scanner/
│   ├── run_hawk_scanner.py     # Main scan entrypoint
│   ├── kafka_scanner.py        # Kafka tail-mode scanner
│   ├── alert_manager.py        # Deduplication + SQLite storage
│   ├── notification_manager.py # SMTP, Slack, Teams, Webhook, TheHive
│   ├── severity_classifier.py  # Severity from fingerprint.yml
│   ├── fingerprint.yml         # Regex patterns
│   └── connection.yml          # Source config template
│
├── dashboard/
│   ├── Dockerfile              # Multi-stage: Next.js + Nginx + Flask
│   ├── api/api.py              # Flask REST API
│   └── frontend-next/          # Next.js 15 + shadcn/ui
│
├── scripts/
│   ├── docker-reset.sh         # Soft reset (clears alerts + TheHive cases)
│   ├── docker-cleanup.sh       # Full Docker teardown (containers + volumes)
│   ├── docker-diagnostics.sh   # Collect diagnostics for troubleshooting
│   ├── k8s-reset.sh            # Reset for Kubernetes deployments
│   ├── thehive-setup.sh        # TheHive org/user/API key setup
│   ├── demo-setup.py           # Demo data seeder (MySQL + S3 + Kafka)
│   ├── mariadb-seed.py         # Seed standalone MariaDB with synthetic data
│   └── mariadb-reseed.py       # Reset & reseed MariaDB data
├── tests/                      # pytest: unit + in-process API tests
└── thehive-config/
```

Deployment manifests (Docker Compose with pre-built images, Kubernetes, Helm)
live in [poirot-public](https://github.com/safernandez666/poirot-public).

Run the tests with:

```bash
pip install -r dashboard/api/requirements.txt pytest
pytest tests -m "unit or api"
```

---

## Disclaimer

This project is for **educational and security research purposes**. All demo data is entirely synthetic and exists only to demonstrate scanner functionality.

---

## License

[MIT License](LICENSE)

## Credits

The scan engine is powered by [Hawk Eye](https://github.com/rohitcoder/hawk-eye) by **[Rohit Kumar](https://www.linkedin.com/in/rohitcoder/)**. Thank you Rohit for always sharing with great energy and for building such a valuable tool for the community.

---

**Santiago Fernandez** — [Blog](https://blog.santiagoagustinfernandez.com) | [GitHub](https://github.com/safernandez666) | [LinkedIn](https://linkedin.com/in/safernandez666)
