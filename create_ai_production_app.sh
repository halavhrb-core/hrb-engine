
#!/bin/bash
set -e APP_NAME="ai_production_app" echo "🚀 
Starting HRB Application Environment Setup..." 
mkdir -p 
${APP_NAME}/{backend,frontend/pwa,config/caddy,scripts,backups} 
cd ${APP_NAME} cat << 'EOF' > .gitignore .env 
logs/ backups/ node_modules/ dist/ EOF cat << 
'EOF' > .env APP_NAME=HRB_Sovereignty_Engine 
APP_ENV=production DOMAIN=your-domain.com 
APP_PUBLIC_URL=https://your-domain.com 
ADMIN_EMAIL=admin@your-domain.com 
ADMIN_PASSWORD=SuperSecurePassword2026! 
POSTGRES_USER=hrbadmin 
POSTGRES_PASSWORD=DB_SuperSecretPass_2026 
POSTGRES_DB=hrb_production_db 
REDIS_PASSWORD=RedisSecretPass_2026 
OPENAI_API_KEY=sk-proj-YOUR_ACTUAL_OPENAI_KEY_HERE 
STRIPE_SECRET_KEY=sk_live_YOUR_STRIPE_KEY EOF 
cat << 'EOF' > config/caddy/Caddyfile {$DOMAIN} 
{
    reverse_proxy /api/* backend:8000 
    reverse_proxy /* frontend:3000 encode gzip 
    zstd
}
EOF cat << 'EOF' > docker-compose.yml version: 
'3.8' services:
  hrb-postgres: image: postgres:16-alpine 
    container_name: hrb-postgres restart: always 
    environment:
      POSTGRES_USER: ${POSTGRES_USER} 
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD} 
      POSTGRES_DB: ${POSTGRES_DB}
    volumes: - 
      postgres_data:/var/lib/postgresql/data
    ports: - "5432:5432" hrb-redis: image: 
    redis:7-alpine container_name: hrb-redis 
    restart: always command: redis-server 
    --requirepass ${REDIS_PASSWORD} volumes:
      - redis_data:/data ports: - "6379:6379" 
  caddy:
    image: caddy:2-alpine container_name: 
    hrb-caddy-proxy restart: always ports:
      - "80:80" - "443:443" environment: - 
      DOMAIN=${DOMAIN}
    volumes: - 
      ./config/caddy/Caddyfile:/etc/caddy/Caddyfile 
      - caddy_data:/data - caddy_config:/config
volumes: postgres_data: redis_data: caddy_data: 
  caddy_config:
EOF echo "✅ HRB Script setup completed 
successfully!"



