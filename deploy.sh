#!/bin/bash
# =============================================================================
#  Gasagency — Docker VPS Deployment Script
#  Domain: https://dev.agency.cicdprosystems.com
#  Place at: /home/deploy/gasagency-krushna/deploy.sh
#  Usage:    bash /home/deploy/gasagency-krushna/deploy.sh
# =============================================================================
set -euo pipefail

APP_DIR="/home/deploy/gasagency/"
BRANCH="new-full-mearge"
DOMAIN="gasagency.cicdprosystems.com"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${GREEN}[✔] $1${NC}"; }
warn() { echo -e "${YELLOW}[!] $1${NC}"; }
fail() { echo -e "${RED}[✘] $1${NC}"; exit 1; }

echo ""
echo "=================================================="
echo "  🚀  Gasagency Docker Deployment"
echo "  🌐  ${DOMAIN}"
echo "  📅  $(date '+%Y-%m-%d %H:%M:%S')"
echo "=================================================="
echo ""

# ── Pre-flight checks ──────────────────────────────────────────────────────
cd "$APP_DIR" || fail "Cannot cd to $APP_DIR"

[ -f ".env.production" ]         || fail ".env.production missing — create it on the VPS first (never commit it)."
[ -f "nginx/dhparam.pem" ]       || fail "nginx/dhparam.pem missing — run: openssl dhparam -out nginx/dhparam.pem 2048"
[ -d "/etc/letsencrypt/live/${DOMAIN}" ] || fail "SSL certs missing — run certbot first (see deployment plan)."

log "Pre-flight checks passed"

# ── Install logrotate config (idempotent) ─────────────────────────────────
if [ ! -f "/etc/logrotate.d/gasagency-nginx" ]; then
    warn "Installing logrotate config for Nginx logs..."
    sudo cp "$APP_DIR/nginx/logrotate-nginx.conf" /etc/logrotate.d/gasagency-nginx
    log "Logrotate config installed"
fi

# ── Pull latest code ──────────────────────────────────────────────────────
warn "Pulling latest code from branch: $BRANCH..."
git fetch origin
git checkout "$BRANCH"
git pull origin "$BRANCH"
log "Code updated"

# ── Build Docker image ────────────────────────────────────────────────────
warn "Building Docker image (no-cache)..."
docker compose build --no-cache app
log "Image built"

# ── Run DB migrations as gas_migrator (MIGRATE_DATABASE_URL) ───────────────
warn "Running DB migrations..."
docker compose run --rm --env-file .env.production app \
    sh -c 'if [ -n "${MIGRATE_DATABASE_URL:-}" ]; then export DATABASE_URL="$MIGRATE_DATABASE_URL"; elif [ "${ALLOW_OWNER_MIGRATIONS:-}" = "1" ]; then echo "[!] ALLOW_OWNER_MIGRATIONS=1: migrating with DATABASE_URL (one-time bootstrap before prisma/sql/db-roles.sql only)"; else echo "[x] MIGRATE_DATABASE_URL is not set. Migrations must run as gas_migrator, not the app user (M5). Run prisma/sql/db-roles.sql and set MIGRATE_DATABASE_URL in .env.production, or set ALLOW_OWNER_MIGRATIONS=1 for a one-time bootstrap." >&2; exit 1; fi; npx prisma migrate deploy'
log "DB migrations applied"

# ── Start / restart containers ────────────────────────────────────────────
warn "Starting containers..."
docker compose up -d --remove-orphans
docker compose restart nginx
log "Containers started and Nginx reloaded"

# ── Health check ──────────────────────────────────────────────────────────
warn "Waiting 15s for app to initialise..."
sleep 15

if curl -sf --max-time 10 "https://${DOMAIN}/api/health" > /dev/null; then
    log "Health check passed ✅"
else
    warn "HTTPS health check failed — trying internal..."
    docker compose exec app curl -sf http://localhost:3000/api/health \
        && log "Internal health check passed (SSL may still be starting)" \
        || fail "Health check failed — check: docker compose logs app"
fi

# ── Cleanup ───────────────────────────────────────────────────────────────
docker image prune -f > /dev/null
log "Old images pruned"

# ── Certbot auto-renew cron (installs once) ───────────────────────────────
CRON_ENTRY="0 3 1 */2 * certbot renew --quiet && docker compose -f ${APP_DIR}/docker-compose.yml restart nginx"
if ! crontab -l 2>/dev/null | grep -qF "certbot renew"; then
    (crontab -l 2>/dev/null; echo "$CRON_ENTRY") | crontab -
    log "Certbot auto-renew cron installed"
fi

# ── Encrypted DB backups + freshness + uptime/TLS monitoring (M4 / V33) ───
# Backups are useless unless they run on a schedule; install the crons idempotently.
# The freshness check runs inside the backup image so it reads the same
# db_backup_status volume the backup job writes its last_success marker to.
warn "Building DB backup image..."
docker compose --profile ops build db-backup
log "Backup image built"

COMPOSE_OPS="docker compose --env-file ${APP_DIR}/.env.production -f ${APP_DIR}/docker-compose.yml --profile ops"
BACKUP_CRON="15 2 * * * ${COMPOSE_OPS} run --rm db-backup >> /var/log/gasagency-backup.log 2>&1 # gasagency-db-backup"
FRESHNESS_CRON="0 * * * * ${COMPOSE_OPS} run --rm --no-deps --entrypoint /usr/local/bin/check-backup-freshness.sh db-backup >> /var/log/gasagency-backup-check.log 2>&1 # gasagency-backup-freshness"
MONITOR_CRON="*/5 * * * * DOMAIN=${DOMAIN} bash ${APP_DIR}/scripts/monitor-health-and-tls.sh >> /var/log/gasagency-monitor.log 2>&1 # gasagency-monitor"

install_cron() {
    local tag="$1" entry="$2"
    if ! crontab -l 2>/dev/null | grep -qF "# ${tag}"; then
        (crontab -l 2>/dev/null; echo "$entry") | crontab -
        log "Cron installed: ${tag}"
    fi
}
install_cron "gasagency-db-backup"         "$BACKUP_CRON"
install_cron "gasagency-backup-freshness"  "$FRESHNESS_CRON"
install_cron "gasagency-monitor"           "$MONITOR_CRON"

if ! grep -q "^BACKUP_DATABASE_URL=" .env.production || ! grep -q "^BACKUP_S3_BUCKET=" .env.production || ! grep -qE "^(AGE_RECIPIENT_PUBLIC_KEY|BACKUP_ENCRYPTION_PASSPHRASE)=" .env.production; then
    warn "BACKUP_DATABASE_URL / BACKUP_S3_BUCKET / backup encryption key not set in .env.production — nightly backups will FAIL until configured (see docs/DB_BACKUP_RESTORE_RUNBOOK.md)"
fi

echo ""
echo "=================================================="
echo "  ✅  Deployment Complete!"
echo "  🌐  https://${DOMAIN}"
echo ""
docker compose ps
echo "=================================================="
echo ""

