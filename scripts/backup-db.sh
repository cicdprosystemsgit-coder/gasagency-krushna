#!/usr/bin/env bash
# =============================================================================
#  GasAgency — Encrypted PostgreSQL Backup to S3 (with Object Lock)
#  Audit Ref: docs/SECURITY_AUDIT_2026-12-05.md Phase 7 (V33)
#
#  Required env vars:
#    BACKUP_DATABASE_URL       postgresql://gas_readonly:<pw>@postgres:5432/gasagency
#    BACKUP_S3_BUCKET          Dedicated S3 bucket (versioning + 30d Object Lock)
#    BACKUP_AWS_ACCESS_KEY_ID  Dedicated write-only IAM user (s3:PutObject only)
#    BACKUP_AWS_SECRET_ACCESS_KEY
#    AWS_REGION                e.g. ap-south-1
#  Encryption (at least one):
#    AGE_RECIPIENT_PUBLIC_KEY  age public key (preferred: asymmetric encryption)
#    BACKUP_ENCRYPTION_PASSPHRASE  fallback AES-256-CBC PBKDF2 passphrase
#  Optional alerting:
#    BACKUP_ALERT_WEBHOOK_URL  Slack/Discord/Telegram webhook on failure
# =============================================================================
set -euo pipefail

TMP_DIR="$(mktemp -d)"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DAY_OF_WEEK="$(date -u +%u)"   # 7 = Sunday
DAY_OF_MONTH="$(date -u +%d)"  # 01 = 1st of month
TIER="daily"
if [ "$DAY_OF_MONTH" = "01" ]; then
  TIER="monthly"
elif [ "$DAY_OF_WEEK" = "7" ]; then
  TIER="weekly"
fi

DUMP_FILE="${TMP_DIR}/gasagency_${TIMESTAMP}.dump"
STATUS_DIR="${BACKUP_STATUS_DIR:-/var/lib/gasagency-backup}"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

notify_failure() {
  local msg="$1"
  echo "[BACKUP ERROR] ${msg}" >&2
  if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
    curl -sf -X POST -H "Content-Type: application/json" \
      -d "{\"text\":\"[GasAgency DB Backup FAILED] ${msg} (${TIMESTAMP})\"}" \
      "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi
}

: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL must be set (gas_readonly role)}"
: "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET must be set}"
: "${BACKUP_AWS_ACCESS_KEY_ID:?BACKUP_AWS_ACCESS_KEY_ID must be set}"
: "${BACKUP_AWS_SECRET_ACCESS_KEY:?BACKUP_AWS_SECRET_ACCESS_KEY must be set}"

AWS_REGION="${AWS_REGION:-ap-south-1}"
export AWS_ACCESS_KEY_ID="$BACKUP_AWS_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$BACKUP_AWS_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION="$AWS_REGION"

echo "[backup] Starting pg_dump (${TIER}) at ${TIMESTAMP}..."
if ! pg_dump -Fc --no-owner --no-acl -f "$DUMP_FILE" "$BACKUP_DATABASE_URL"; then
  notify_failure "pg_dump failed"
  exit 1
fi

UPLOAD_FILE=""
S3_EXT=""
if [ -n "${AGE_RECIPIENT_PUBLIC_KEY:-}" ] && command -v age >/dev/null 2>&1; then
  UPLOAD_FILE="${DUMP_FILE}.age"
  S3_EXT="dump.age"
  if ! age -r "$AGE_RECIPIENT_PUBLIC_KEY" -o "$UPLOAD_FILE" "$DUMP_FILE"; then
    notify_failure "age encryption failed"
    exit 1
  fi
elif [ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]; then
  UPLOAD_FILE="${DUMP_FILE}.enc"
  S3_EXT="dump.enc"
  export BACKUP_ENCRYPTION_PASSPHRASE
  if ! openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in "$DUMP_FILE" -out "$UPLOAD_FILE" -pass env:BACKUP_ENCRYPTION_PASSPHRASE; then
    notify_failure "openssl encryption failed"
    exit 1
  fi
else
  notify_failure "Neither AGE_RECIPIENT_PUBLIC_KEY (with age installed) nor BACKUP_ENCRYPTION_PASSPHRASE is set — refusing unencrypted upload"
  exit 1
fi

# Delete plaintext dump immediately after encryption
rm -f "$DUMP_FILE"

S3_KEY="pg/${TIER}/gasagency_${TIMESTAMP}.${S3_EXT}"
SHA256="$(sha256sum "$UPLOAD_FILE" | awk '{print $1}')"

echo "[backup] Uploading s3://${BACKUP_S3_BUCKET}/${S3_KEY}..."
if ! aws s3 cp "$UPLOAD_FILE" "s3://${BACKUP_S3_BUCKET}/${S3_KEY}" \
  --sse aws:kms \
  --metadata "sha256=${SHA256},tier=${TIER},timestamp=${TIMESTAMP}"; then
  notify_failure "aws s3 cp upload failed"
  exit 1
fi

# Mirror daily backup metadata locally so freshness checks do not need S3 ListBucket permission
mkdir -p "$STATUS_DIR" 2>/dev/null || true
if [ -w "$STATUS_DIR" ]; then
  date -u +%s > "${STATUS_DIR}/last_success_epoch"
  echo "${S3_KEY} sha256=${SHA256} ${TIMESTAMP}" > "${STATUS_DIR}/last_success_meta"
fi

echo "[backup] Completed successfully: s3://${BACKUP_S3_BUCKET}/${S3_KEY} (sha256=${SHA256})"

