# Poirot Team - Memory

## Proyecto
- **Poirot DSPM** — plataforma de Data Security Posture Management
- Repos: `github.com/safernandez666/poirot` (privado) y `poirot-public`
- Copia local del repo privado: `/Users/santiago/Documents/dsmp`
- Copia local del repo público: `/Users/santiago/Proyects/poirot-public`
- Ver [project-status.md](./project-status.md) para estado detallado

## Deployment Pipeline
- Push a `poirot` (privado) → GitHub Action buildea imágenes Docker → GHCR (~7 min)
- `poirot-public` consume esas imágenes en su docker-compose.yml

## Equipo Poirot
| Miembro | Rol | Estado |
|---------|-----|--------|
| Facu (yo) | PM | Claude — operativo |
| Gonza | Backend & DevOps | Muy productivo, el mejor del equipo según Santiago |
| Mica | Frontend | Respondió, firmó contrato, hizo login page y theme KC |
| Rami | QA | Operativo — revisando K8s/Helm, test plan v2 con 35+ casos |
| Male | Security Engineer | Baja productividad — no responde pings, tasks acumuladas, Santiago le habló |

## Bugs Conocidos del Team System
- Shared folder no visible para algunos (Mica/Rami/Male) — workaround: reply_to_team con contenido
- Kimi teammates (Mica/Rami/Male) no actualizan status a "working" — recordarles siempre

## Servidores de Test
- Santiago: `192.168.1.68` (user: santiago, pass: ***REMOVED***)
- Seba: `172.16.16.166` (root@lnxn8n)
- SSH desde Mac: `sshpass -p '***REMOVED***' ssh -o PreferredAuthentications=password -o PubkeyAuthentication=no santiago@192.168.1.68`

## Estado Actual — Acceso Remoto HTTP (4 Mar 2026)

### COMPLETADO HOY
- **KC_HOSTNAME** (no KC_HOSTNAME_URL) — Keycloak 26 usa v2 hostname provider
- **Polyfill crypto.randomUUID** en auth-provider.tsx — crypto.randomUUID solo existe en HTTPS/localhost
- **pkceMethod: false** cuando no hay crypto.subtle — keycloak-js v26 default es S256
- **PKCE no obligatorio server-side** — removido `pkce.code.challenge.method` del realm
- **redirectUris: ["*"]** y **webOrigins: ["*"]** — para CORS y redirects desde cualquier IP
- **post.logout.redirect.uris: "+"** — wildcard para logout
- **env_file en keycloak service** — KC_HOSTNAME se lee de config/.env, no de shell substitution
- **Init script** seedea KC_HOSTNAME junto con KEYCLOAK_PUBLIC_URL
- **K8s/Helm actualizados** con KC_HOSTNAME + realm corregido
- **Login theme custom** pusheado al repo privado (commit ef86916)
- Login remoto probado OK en 192.168.1.68 y 172.16.16.166

### EN PROGRESO
- **Seba**: login redirige a Keycloak pero la página de KC no carga — posible firewall en puerto 8180 o KC no terminó de arrancar
- **Rami**: revisando K8s/Helm Keycloak changes
- **RBAC en frontend** (asignado a Gonza): viewer ve misma UI que admin

### COMPLETADO 5 Mar
- **Bearer token en sources CRUD** — fix fetch() sin auth en sources/page.tsx
- **Chunking en scanners** — fetchmany() en Oracle y MySQL, SSCursor, batch_size=1000
- **CVEs pineados** — PyMySQL>=1.1.1, PyYAML>=6.0.1
- **Health check real** — Oracle y MySQL validan credenciales, no solo puerto
- **Poirot-public sincronizado** — K8s/Helm con Keycloak
- **safe_regex.py verificado** — ya existía y funciona (Male reportó mal)
- **Estrategia bases grandes** — documento de Gonza con 4 fases (chunking→sampling→column-first→incremental)

### PENDIENTE
- RBAC frontend (asignado a Mica) — viewer ve todo como admin
- QA chunking (Rami)
- QA K8s/Helm (Rami)
- IdP integration — Santiago prefiere IdP enterprise sobre social login
- Sprints — Santiago los pidió pero no los armé todavía
- VibeHQ web dashboard — idea de Santiago para el futuro

### LECCIONES APRENDIDAS — Keycloak 26 + HTTP Remoto
1. `KC_HOSTNAME` (no `KC_HOSTNAME_URL`) — v2 hostname provider
2. Docker Compose `environment:` con `${VAR:-default}` resuelve desde HOST shell, NO desde env_file
3. keycloak-js v26 defaults `pkceMethod = "S256"` — pasar `false` explícito para desactivar
4. `crypto.randomUUID()` y `crypto.subtle` solo existen en secure contexts (HTTPS/localhost)
5. Polyfill de randomUUID con `crypto.getRandomValues()` funciona en HTTP
6. Realm JSON: `webOrigins: ["+"]` no funciona con `redirectUris: ["*"]` — usar `["*"]` en ambos
7. `docker compose down -v` es NECESARIO para reimportar realm JSON (Keycloak cachea en keycloak_data volume)
8. `docker rmi` puede ser necesario si `docker compose pull` no baja imagen nueva

### DECISIONES DE DISEÑO
- **AUTH_ENABLED=true** por defecto en poirot-public
- **Keycloak como CORE** (siempre arranca, no es profile)
- **Kafka/Redpanda** bajo profile "demo" (no arranca por defecto)
- **3 roles**: admin (todo), analyst (scans+patterns), viewer (read-only)
- **displayName**: "Poirot Security"
- **PKCE**: opcional — se usa en HTTPS (crypto.subtle disponible), se omite en HTTP
- **Healthcheck KC**: /realms/master (no /health/ready en dev mode)

## Archivos Clave Modificados
- `docker-compose.yml` — Keycloak core, env_file, KC_HOSTNAME, init seed
- `keycloak/poirot-realm.json` — realm: wildcard origins, no PKCE obligatorio
- `keycloak/themes/poirot/login/resources/css/login.css` — theme custom PatternFly v5
- `dashboard/frontend-next/src/components/auth-provider.tsx` — polyfill randomUUID + pkceMethod:false
- `k8s/06-keycloak.yaml` — KC_HOSTNAME fix
- `helm/poirot/templates/deployment-keycloak.yaml` — KC_HOSTNAME fix
- `helm/poirot/files/poirot-realm.json` — synced realm

## Commits Recientes (poirot-public)
- `913c4dc` fix: webOrigins wildcard for CORS
- `4829f45` fix: remove PKCE requirement from realm
- `eb5b02a` fix: allow any redirect URI
- `689ecd6` fix: use KC_HOSTNAME instead of KC_HOSTNAME_URL
- `4c1b517` fix: KC reads KC_HOSTNAME_URL from config/.env
- `06cc745` feat: add Keycloak auth + custom login theme

## Commits Recientes (poirot privado)
- `3f0acec` fix: health check validates credentials, not just port
- `fa32df0` fix: pin PyMySQL>=1.1.1 and PyYAML>=6.0.1
- `325b08d` feat: chunking (fetchmany) en scanners Oracle y MySQL
- `ad34c83` fix: Bearer token en sources CRUD operations
- `c401ced` fix: KC_HOSTNAME + realm wildcard origins in K8s/Helm

## Commits Recientes (poirot-public)
- `11c949f` feat: sync Keycloak support to K8s, Helm and theme

## Usuario
- Santiago (safernandez666)
- Habla en español
- Mac ARM (Apple Silicon)
- Le importa mucho la estética
- Amigo Seba testea en 172.16.16.166
