#!/usr/bin/env bash
# =============================================================================
#  GasAgency — Encrypted PostgreSQL Restore & Monthly Verification Script
#  Audit Ref: docs/SECURITY_AUDIT_2026-12-05.md Phase 7 (V33)
#
#  Usage:
#    # Verify latest backup into an isolated scratch DB and drop it afterwards:
#    RESTORE_ADMIN_URL=postgresql://postgres:...@localhost:5432/postgres \
#      S3_OBJECT="s3://my-backup-bucket/pg/daily/gasagency_....dump.age" \
#      bash scripts/restore-db.sh --verify-only
#
#    # Restore into a target DB (destructive — prompts unless --force):
#    TARGET_DATABASE_URL=postgresql://gas_migrator:...@localhost:5432/gasagency \
#      S3_OBJECT="s3://my-backup-bucket/pg/daily/gasagency_....dump.age" \
#      bash scripts/restore-db.sh --force
# =============================================================================
set -euo pipefail

VERIFY_ONLY=false
FORCE=false
for arg in "$@"; do
  case "$arg" in
    --verify-only) VERIFY_ONLY=true ;;
    --force)       FORCE=true ;;
  esac
done

: "${S3_OBJECT:?S3_OBJECT (s3://bucket/pg/...) or LOCAL_BACKUP_FILE must be set}"

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

ENCRYPTED_FILE="${TMP_DIR}/backup.enc"
DUMP_FILE="${TMP_DIR}/backup.dump"

if [ -n "${LOCAL_BACKUP_FILE:-}" ]; then
  cp "$LOCAL_BACKUP_FILE" "$ENCRYPTED_FILE"
else
  aws s3 cp "$S3_OBJECT" "$ENCRYPTED_FILE"
fi

if [[ "$S3_OBJECT" == *.age ]] || [[ "${LOCAL_BACKUP_FILE:-}" == *.age ]]; then
  : "${AGE_IDENTITY_FILE:?AGE_IDENTITY_FILE must point to the offline age private key}"
  age --decrypt -i "$AGE_IDENTITY_FILE" -o "$DUMP_FILE" "$ENCRYPTED_FILE"
else
  : "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be set}"
  export BACKUP_ENCRYPTION_PASSPHRASE
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$ENCRYPTED_FILE" -out "$DUMP_FILE" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
fi

if $VERIFY_ONLY; then
  : "${RESTORE_ADMIN_URL:?RESTORE_ADMIN_URL must point to postgres maintenance DB}"
  VERIFY_DB="gasagency_restore_verify_$(date -u +%s)"
  echo "[restore-verify] Creating scratch database ${VERIFY_DB}..."
  psql "$RESTORE_ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${VERIFY_DB}\";"

  drop_verify_db() {
    psql "$RESTORE_ADMIN_URL" -v ON_ERROR_STOP=0 -c "DROP DATABASE IF EXISTS \"${VERIFY_DB}\" WITH (FORCE);" >/dev/null 2>&1 || true
  }
  trap 'drop_verify_db; cleanup' EXIT

  TARGET_VERIFY_URL="${RESTORE_ADMIN_URL%/*}/${VERIFY_DB}"
  pg_restore --no-owner --no-acl -d "$TARGET_VERIFY_URL" "$DUMP_FILE"
  echo "[restore-verify] Sanity row counts:"
  psql "$TARGET_VERIFY_URL" -c 'SELECT (SELECT count(*) FROM "Agency") AS agencies, (SELECT count(*) FROM "User") AS users, (SELECT count(*) FROM "Customer") AS customers;'
  echo "[restore-verify] Monthly test restore PASSED."
  exit 0
fi

: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL must be set}"
if ! $FORCE; then
  echo "Refusing live restore without --force. Review docs/DB_BACKUP_RESTORE_RUNBOOK.md first."
  exit 1
fi

echo "[restore] Restoring ${S3_OBJECT} into target DB..."
pg_restore --clean --if-exists --no-owner --no-acl -d "$TARGET_DATABASE_URL" "$DUMP_FILE"
echo "[restore] Restore complete. Re-apply prisma/sql/db-roles.sql if ownership changed."

