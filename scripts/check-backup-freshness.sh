#!/usr/bin/env bash
# =============================================================================
#  GasAgency — Backup Freshness Alert Check (>26h Threshold)
#  Audit Ref: docs/SECURITY_AUDIT_2026-12-05.md Phase 7 (V33)
#
#  Usage (cron every hour or external monitor):
#    bash scripts/check-backup-freshness.sh
# =============================================================================
set -euo pipefail

MAX_AGE_SECONDS=$((26 * 3600))
STATUS_DIR="${BACKUP_STATUS_DIR:-/var/lib/gasagency-backup}"
MARKER="${STATUS_DIR}/last_success_epoch"
NOW_EPOCH="$(date -u +%s)"

alert() {
  local msg="$1"
  echo "[BACKUP ALERT] ${msg}" >&2
  if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
    curl -sf -X POST -H "Content-Type: application/json" \
      -d "{\"text\":\"[GasAgency Backup Overdue] ${msg}\"}" \
      "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi
  exit 1
}

if [ ! -f "$MARKER" ]; then
  # Optional S3 fallback when a read-capable auditor key is configured
  if [ -n "${BACKUP_S3_BUCKET:-}" ] && command -v aws >/dev/null 2>&1; then
    LATEST_DATE="$(aws s3 ls "s3://${BACKUP_S3_BUCKET}/pg/" --recursive | sort | tail -n 1 | awk '{print $1"T"$2"Z"}' || true)"
    if [ -z "$LATEST_DATE" ]; then
      alert "No backups found in s3://${BACKUP_S3_BUCKET}/pg/ and no local marker at ${MARKER}"
    fi
    LAST_EPOCH="$(date -u -d "$LATEST_DATE" +%s)"
  else
    alert "Missing backup marker ${MARKER} — backup may have never run"
  fi
else
  LAST_EPOCH="$(cat "$MARKER")"
fi

AGE=$((NOW_EPOCH - LAST_EPOCH))
if [ "$AGE" -gt "$MAX_AGE_SECONDS" ]; then
  HOURS=$((AGE / 3600))
  alert "Last successful backup was ${HOURS}h ago (threshold: 26h)"
fi

echo "[backup-check] OK — last backup was $((AGE / 3600))h ago"

