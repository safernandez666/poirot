# ============================================
# Stage 1: Build Next.js frontend
# ============================================
FROM node:20-alpine AS frontend-builder

WORKDIR /app

# Install dependencies
COPY frontend-next/package*.json ./
RUN npm install

# Build static export
COPY frontend-next/ ./
ENV NEXT_OUTPUT=export
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
# Output: /app/out/

# ============================================
# Stage 2: nginx + Flask API
# ============================================
FROM nginx:alpine

# Install Python and docker-cli
RUN apk add --no-cache python3 py3-pip docker-cli

# Create virtualenv
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Copy frontend build from Stage 1
COPY --from=frontend-builder /app/out/ /usr/share/nginx/html/

# Configure nginx
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Setup Flask API
WORKDIR /app
COPY api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api/ .

# Start script
COPY start.sh /start.sh
RUN chmod +x /start.sh

EXPOSE 80 5000

CMD ["/start.sh"]
