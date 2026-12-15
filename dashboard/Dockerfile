# ============================================
# Stage 1: Build Next.js frontend
# ============================================
FROM node:24-alpine AS frontend-builder

WORKDIR /app

# Install dependencies (paths relative to repo root context)
COPY dashboard/frontend-next/package*.json ./
RUN npm ci --no-audit --no-fund

# Build static export
COPY dashboard/frontend-next/ ./
ENV NEXT_OUTPUT=export
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
# Output: /app/out/

# ============================================
# Stage 2: nginx + Flask API + local scanner
# ============================================
FROM nginx:alpine

ARG BUILD_COMMIT=dev
ENV BUILD_COMMIT=${BUILD_COMMIT}

# Install Python (no docker-cli: scans go through the scanner service)
RUN apk add --no-cache python3 py3-pip su-exec

# Create virtualenv
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Copy frontend build from Stage 1
COPY --from=frontend-builder /app/out/ /usr/share/nginx/html/

# Configure nginx
COPY dashboard/nginx.conf /etc/nginx/conf.d/default.conf

# Setup Flask API
WORKDIR /app
COPY dashboard/api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Install scanner dependencies (only what the scripts actually import;
# skip hawk_scanner pip package — it drags in opencv-python which won't
# build on Alpine)
RUN apk add --no-cache --virtual .build-deps gcc musl-dev python3-dev \
    && pip install --no-cache-dir \
    boto3 botocore "pyyaml>=6.0.1" requests kafka-python>=2.0.0 \
    aws-msk-iam-sasl-signer-python "pymysql>=1.1.1" oracledb \
    "pymssql>=2.2.0" \
    && apk del .build-deps

# numpy gets pulled as optional dep by openpyxl/reportlab but segfaults
# on Alpine (musl libc vs glibc wheel mismatch) — remove it.
RUN pip uninstall -y numpy || true

COPY dashboard/api/ .

# Scanner package: used to run scans locally (Kubernetes / no Docker) and as
# the single source of the modules shared with the API (safe_regex,
# log_sanitizer, notification_manager, thehive_integration, email templates).
# Copy every module so the API and local scans never miss an import.
COPY hawk-scanner/*.py hawk-scanner/*.yml hawk-scanner/docker-privdrop.sh /app/scanner/
RUN mkdir -p /app/scanner/alerts /app/scanner/data

# Start script
COPY dashboard/start.sh /start.sh
RUN chmod +x /start.sh

EXPOSE 80

CMD ["/start.sh"]
