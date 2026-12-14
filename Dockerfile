# Dockerfile corregido
FROM python:3.11-slim

ARG BUILD_COMMIT=dev
ENV BUILD_COMMIT=${BUILD_COMMIT}

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Dependencias del sistema
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
    curl \
    git \
    netcat-openbsd \
    build-essential \
    libgl1 \
    libglx-mesa0 \
    libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

# Instalar dependencias Python
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Copiar todo el directorio del scanner
COPY hawk-scanner /app/

# Demo data seeder (used by demo-setup service)
COPY scripts/demo-setup.py /app/demo_setup.py

# Install OneDrive connector into hawk_scanner package
RUN python /app/install_onedrive.py

# Crear carpetas necesarias
RUN mkdir -p /app/alerts /app/data \
 && chmod -R a+rX /app

# Long-running scan-control service; the dashboard triggers scans through it.
# One-off scan: docker compose run --rm hawk-scanner python run_hawk_scanner.py
CMD ["python", "-u", "scanner_service.py"]