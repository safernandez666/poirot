#!/bin/sh

# Config symlinks for local scanner (Render / no-Docker environments)
if [ -d /app/scanner ]; then
    CONN="${CONNECTION_PATH:-/app/config/connection.yml}"
    FPRINT="${FINGERPRINT_PATH:-/app/config/fingerprint.yml}"
    [ -f "$CONN" ] && ln -sf "$CONN" /app/scanner/connection.yml
    [ -f "$FPRINT" ] && ln -sf "$FPRINT" /app/scanner/fingerprint.yml
    [ -d /app/data ] && ln -sf /app/data /app/scanner/data
fi

# Iniciar la API en background.
# Production: gunicorn, one worker with threads. The API keeps scan state,
# SSE events and the APScheduler in process memory, so it must stay a single
# process; threads serve concurrent requests and SSE streams. It listens on
# loopback only: nginx (same container) is the sole client.
# FLASK_DEBUG=true keeps the Flask development server for local debugging.
cd /app
if [ "$(echo "${FLASK_DEBUG:-false}" | tr 'A-Z' 'a-z')" = "true" ]; then
    python api.py &
else
    gunicorn api:app \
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

trap cleanup SIGTERM SIGINT

# Esperar a que cualquiera de los procesos termine
wait $API_PID
wait $NGINX_PID

