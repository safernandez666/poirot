# Poirot DSPM - Estado del Proyecto (2026-03-02)

## Repos
| Repo | Path Local | Propósito |
|------|-----------|-----------|
| **poirot (privado)** | `/Users/santiago/Documents/dsmp/` | Código fuente. CI genera imágenes Docker → GHCR |
| **poirot-public** | `/Users/santiago/Proyects/poirot-public/` | Infra: Docker Compose, K8s, Helm. Consume imágenes |

## Arquitectura
- Scanner: Python, Flask API (hawk-scanner/api.py 1,588 LOC + dashboard/api/api.py 3,218 LOC)
- Frontend: Next.js 14, shadcn/ui, Recharts, Tailwind
- DB: SQLite WAL, CI: GitHub Actions → GHCR multi-arch

## Security Sprint 1
| Item | Estado |
|------|--------|
| S1 Auth API | PENDIENTE — UI signin/signup existe, backend sin auth |
| S2 Creds | PARCIAL — movido a .env pero .env tiene creds reales |
| S3 Docker socket | PENDIENTE |
| S4 Anti-ReDoS | HECHO — safe_regex.py |
| S5 Rate limiting | PENDIENTE |
| S6 Sanitizar logs | PENDIENTE |

## API: ~40 endpoints, TODOS públicos sin auth. CORS abierto.
## Tests: NINGUNO. Rate Limiting: NINGUNO.
