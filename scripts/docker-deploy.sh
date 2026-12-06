#!/bin/bash
# ─── Gasagency Docker Deployment Script ──────────────────────────────────────
# Run on your Hostinger VPS: bash scripts/docker-deploy.sh
set -e

APP_DIR="/opt/gasagency"
COMPOSE_FILE="$APP_DIR/docker-compose.yml"

echo "🚀 Starting Gasagency Docker Deployment..."
echo "============================================"

# ─── 1. Pull latest code ──────────────────────────────────────────────────────
BRANCH="${1:-new-full-mearge}"
echo "📦 Pulling latest code from GitHub ($BRANCH)..."
cd "$APP_DIR"
git pull origin "$BRANCH"

# ─── 2. Build new Docker image ────────────────────────────────────────────────
echo "🐳 Building Docker image (this may take 3-5 minutes)..."
docker compose -f "$COMPOSE_FILE" build --no-cache app
docker compose -f "$COMPOSE_FILE" build postgres     # postgres + pgBackRest (Dockerfile.postgres)
bash scripts/generate-db-certs.sh                    # DB TLS: Postgres refuses plaintext TCP

# ─── 3. Start Postgres first (if not running) ────────────────────────────────
echo "🗄️  Ensuring database is running..."
docker compose -f "$COMPOSE_FILE" up -d postgres
echo "   Waiting for Postgres to be healthy..."
sleep 5

# ─── 4. Run Prisma migrations as gas_migrator (MIGRATE_DATABASE_URL) ─────────
echo "🔄 Running database migrations..."
# `migrate` service: internal DB network, lockfile-pinned Prisma CLI, refuses to run
# without MIGRATE_DATABASE_URL (M5).
docker compose -f "$COMPOSE_FILE" --profile ops build migrate
docker compose -f "$COMPOSE_FILE" --profile ops run --rm migrate

# ─── 5. Restart app container ────────────────────────────────────────────────
echo "♻️  Restarting application container..."
docker compose -f "$COMPOSE_FILE" up -d --force-recreate app

# ─── 6. Restart nginx ────────────────────────────────────────────────────────
echo "🌐 Restarting Nginx..."
docker compose -f "$COMPOSE_FILE" restart nginx

# ─── 7. Seal audit hash chain & verify DB security posture ──────────────────
echo "🛡️  Building backup image and verifying DB security posture..."
docker compose -f "$COMPOSE_FILE" --profile ops build db-backup
docker compose -f "$COMPOSE_FILE" --profile ops run --rm --no-deps --entrypoint /usr/local/bin/db-security-check.sh db-backup

# ─── 8. Cleanup old images ────────────────────────────────────────────────────
echo "🧹 Cleaning up dangling images..."
docker image prune -f

# ─── 8. Status check ─────────────────────────────────────────────────────────
echo ""
echo "✅ Deployment complete! Container status:"
echo "============================================"
docker compose -f "$COMPOSE_FILE" ps
echo ""
echo "📋 App logs (last 20 lines):"
docker compose -f "$COMPOSE_FILE" logs --tail=20 app
