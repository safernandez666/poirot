#!/bin/sh

# Config symlinks for local scanner (Render / no-Docker environments)
if [ -d /app/scanner ]; then
    CONN="${CONNECTION_PATH:-/app/config/connection.yml}"
    FPRINT="${FINGERPRINT_PATH:-/app/config/fingerprint.yml}"
    [ -f "$CONN" ] && ln -sf "$CONN" /app/scanner/connection.yml
    [ -f "$FPRINT" ] && ln -sf "$FPRINT" /app/scanner/fingerprint.yml
    [ -d /app/data ] && ln -sf /app/data /app/scanner/data
fi

# Render.com: dynamic nginx port
if [ -n "$PORT" ] && [ "$PORT" != "80" ]; then
    sed -i "s/listen 80;/listen $PORT;/" /etc/nginx/conf.d/default.conf
fi

# Iniciar la API en background
cd /app
python api.py &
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
