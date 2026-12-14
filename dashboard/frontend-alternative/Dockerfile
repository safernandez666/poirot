# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci

# Copy source
COPY . .

# Build static export
RUN npm run build

# Production stage - nginx
FROM nginx:alpine

# Copy static build
COPY --from=builder /app/dist /usr/share/nginx/html/alt

# Copy custom nginx config for SPA routing
RUN echo 'server { \
    listen 80; \
    location /alt { \
        alias /usr/share/nginx/html/alt; \
        try_files $uri $uri/ /alt/index.html; \
    } \
}' > /etc/nginx/conf.d/default.conf

EXPOSE 80
