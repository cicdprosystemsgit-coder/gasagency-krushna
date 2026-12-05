#!/usr/bin/env bash
# =============================================================================
#  GasAgency — Uptime, TLS Expiry & Overdue Backup Monitor
#  Audit Ref: docs/SECURITY_AUDIT_2026-12-05.md Phase 8, Item 2
#
#  Run from an external monitoring box (or VPS cron every 5 minutes):
#    DOMAIN=gasagency.cicdprosystems.com bash scripts/monitor-health-and-tls.sh
# =============================================================================
set -euo pipefail

DOMAIN="${DOMAIN:-gasagency.cicdprosystems.com}"
MIN_TLS_DAYS="${MIN_TLS_DAYS:-21}"
HEALTH_URL="https://${DOMAIN}/api/health"

send_alert() {
  local subject="$1"
  local body="$2"
  echo "[MONITOR ALERT] ${subject}: ${body}" >&2

  if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
    curl -sf -X POST -H "Content-Type: application/json" \
      -d "{\"text\":\"[${subject}] ${body}\"}" \
      "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi

  if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
    curl -sf -X POST -H "Content-Type: application/json" \
      -d "{\"chat_id\":\"${TELEGRAM_CHAT_ID}\",\"text\":\"[${subject}] ${body}\"}" \
      "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" >/dev/null 2>&1 || true
  fi
}

# ── 1. Uptime & DB / Backup Status Check (/api/health) ───────────────────────
HTTP_BODY="$(mktemp)"
trap 'rm -f "$HTTP_BODY"' EXIT

HTTP_CODE="$(curl -sS --max-time 10 -o "$HTTP_BODY" -w "%{http_code}" "$HEALTH_URL" || echo "000")"
if [ "$HTTP_CODE" != "200" ]; then
  send_alert "UPTIME DOWN" "${HEALTH_URL} returned HTTP ${HTTP_CODE}"
  exit 1
fi

if ! grep -q '"status":"ok"' "$HTTP_BODY" || ! grep -q '"db":"connected"' "$HTTP_BODY"; then
  send_alert "HEALTH DEGRADED" "${HEALTH_URL} reported unhealthy payload: $(cat "$HTTP_BODY")"
  exit 1
fi

if grep -q '"status":"overdue"' "$HTTP_BODY"; then
  send_alert "BACKUP OVERDUE" "${HEALTH_URL} reports overdue DB backup: $(cat "$HTTP_BODY")"
  exit 1
fi

# ── 2. TLS Certificate Expiry Check ──────────────────────────────────────────
CERT_END_RAW="$(
  echo | openssl s_client -servername "$DOMAIN" -connect "${DOMAIN}:443" 2>/dev/null \
    | openssl x509 -noout -enddate 2>/dev/null \
    | sed 's/^notAfter=//'
)"

if [ -z "$CERT_END_RAW" ]; then
  send_alert "TLS CHECK FAILED" "Could not read TLS certificate from ${DOMAIN}:443"
  exit 1
fi

EXPIRY_EPOCH="$(date -u -d "$CERT_END_RAW" +%s)"
NOW_EPOCH="$(date -u +%s)"
DAYS_LEFT=$(( (EXPIRY_EPOCH - NOW_EPOCH) / 86400 ))

if [ "$DAYS_LEFT" -lt "$MIN_TLS_DAYS" ]; then
  send_alert "TLS EXPIRING SOON" "${DOMAIN} certificate expires in ${DAYS_LEFT} day(s) (on ${CERT_END_RAW})"
  exit 1
fi

echo "[monitor] OK — ${DOMAIN} healthy (TLS expires in ${DAYS_LEFT} days)"

