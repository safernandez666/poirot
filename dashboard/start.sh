#!/bin/sh

# Config symlinks for local scanner (Render / no-Docker environments)
if [ -d /app/scanner ]; then
    CONN="${CONNECTION_PATH:-/app/config/connection.yml}"
    FPRINT="${FINGERPRINT_PATH:-/app/config/fingerprint.yml}"
    [ -f "$CONN" ] && ln -sf "$CONN" /app/scanner/connection.yml
    [ -f "$FPRINT" ] && ln -sf "$FPRINT" /app/scanner/fingerprint.yml
    [ -d /app/data ] && ln -sf /app/data /app/scanner/data
fi

# Run the API as an unprivileged user (nginx keeps its usual root master +
# unprivileged workers). Root is used here only to hand the writable paths
# to that user; see /app/scanner/docker-privdrop.sh. The uid must match the
# scanner container's (same rule, same /app/data), which owns the shared
# scanner-service token. If the container already runs as non-root
# (Kubernetes runAsUser), nothing is changed.
RUN_AS=""
if [ "$(id -u)" = 0 ]; then
    . /app/scanner/docker-privdrop.sh
    poirot_pick_ids /app/data /app/.env /app/config/connection.yml
    poirot_own_dirs /app/data /app/sources /app/scanner/alerts /tmp/poirot_reports /tmp/poirot-home
    poirot_own_files_if_root /app/.env /app/config/connection.yml /app/config/fingerprint.yml
    # python-dotenv rewrites .env through a temp file in its directory
    chown "$RUN_UID:$RUN_GID" /app 2>/dev/null || true
    export HOME=/tmp/poirot-home
    RUN_AS="su-exec $RUN_UID:$RUN_GID"
fi

# Iniciar la API en background.
# Production: gunicorn, one worker with threads. The API keeps scan state,
# SSE events and the APScheduler in process memory, so it must stay a single
# process; threads serve concurrent requests and SSE streams. It listens on
# loopback only: nginx (same container) is the sole client.
# FLASK_DEBUG=true keeps the Flask development server for local debugging.
cd /app || exit 1
if [ "$(echo "${FLASK_DEBUG:-false}" | tr '[:upper:]' '[:lower:]')" = "true" ]; then
    $RUN_AS python api.py &
else
    $RUN_AS gunicorn api:app \
        --bind 127.0.0.1:5000 \
        --worker-class gthread --workers 1 --threads "${API_THREADS:-16}" \
        --timeout 120 --graceful-timeout 30 \
        --access-logfile - --error-logfile - &
fi
API_PID=$!

# Iniciar nginx en foreground
nginx -g 'daemon off;' &
NGINX_PID=$!

# Función para manejar señales de terminación
cleanup() {
    echo "Shutting down..."
    kill $API_PID 2>/dev/null
    kill $NGINX_PID 2>/dev/null
    exit 0
}

trap cleanup TERM INT

# Esperar a que cualquiera de los procesos termine
wait $API_PID
wait $NGINX_PID

