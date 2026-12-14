# ============================================
# Stage 1: Build Next.js frontend
# ============================================
FROM node:20-alpine AS frontend-builder

WORKDIR /app

# Install dependencies (paths relative to repo root context)
COPY dashboard/frontend-next/package*.json ./
RUN npm install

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

# Install Python and docker-cli
RUN apk add --no-cache python3 py3-pip docker-cli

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
    aws-msk-iam-sasl-signer-python "pymysql>=1.1.1" pandas oracledb \
    "pymssql>=2.2.0" \
    && apk del .build-deps

# numpy gets pulled as optional dep by openpyxl/reportlab but segfaults
# on Alpine (musl libc vs glibc wheel mismatch) — remove it.
RUN pip uninstall -y numpy || true

COPY dashboard/api/ .

# Scanner files (for local fallback when Docker is not available)
COPY hawk-scanner/run_hawk_scanner.py /app/scanner/
COPY hawk-scanner/alert_manager.py /app/scanner/
COPY hawk-scanner/severity_classifier.py /app/scanner/
COPY hawk-scanner/notification_manager.py /app/scanner/
COPY hawk-scanner/scanner_state.py /app/scanner/
COPY hawk-scanner/s3_scanner.py /app/scanner/
COPY hawk-scanner/kafka_scanner.py /app/scanner/
COPY hawk-scanner/oracle_scanner.py /app/scanner/
COPY hawk-scanner/mysql_scanner.py /app/scanner/
COPY hawk-scanner/mssql_scanner.py /app/scanner/
COPY hawk-scanner/checkpoint_manager.py /app/scanner/
COPY hawk-scanner/safe_regex.py /app/scanner/
COPY hawk-scanner/safe_regex.py /app/
COPY hawk-scanner/log_sanitizer.py /app/scanner/
COPY hawk-scanner/log_sanitizer.py /app/
COPY hawk-scanner/email_template_*.py /app/scanner/
COPY hawk-scanner/connection.yml /app/scanner/
COPY hawk-scanner/fingerprint.yml /app/scanner/
RUN mkdir -p /app/scanner/alerts /app/scanner/data

# Start script
COPY dashboard/start.sh /start.sh
RUN chmod +x /start.sh

EXPOSE 80 5000

CMD ["/start.sh"]
