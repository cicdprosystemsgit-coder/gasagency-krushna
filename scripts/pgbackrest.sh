#!/usr/bin/env bash
# =============================================================================
#  GasAgency — pgBackRest: encrypted base backups + WAL archive (PITR)
#  docs/DB_ENCRYPTION_PLAN.md Phase F, docs/KEY_MANAGEMENT_RUNBOOK.md
#
#  The repository lives on the pgbackrest_repo volume and is encrypted by pgBackRest
#  (AES-256-CBC, PGBACKREST_REPO1_CIPHER_PASS). Postgres has no internet access, so
#  the `offsite` step copies the (already encrypted) repository to S3 from the
#  db-backup container, where the bucket adds SSE-KMS (ops/s3-backup-bucket-policy.json).
#
#  Usage (repo directory, on the VPS):
#    scripts/pgbackrest.sh init        # once: create the stanza, then set PG_ARCHIVE_MODE=on and restart postgres
#    scripts/pgbackrest.sh full        # weekly (cron)
#    scripts/pgbackrest.sh diff        # daily  (cron)
#    scripts/pgbackrest.sh check       # archive + repo health
#    scripts/pgbackrest.sh info        # list backups
#    scripts/pgbackrest.sh offsite     # every 15 min (cron): sync repo → s3://$BACKUP_S3_BUCKET/pgbackrest/
#
#  Required in .env.production:
#    PGBACKREST_REPO1_CIPHER_TYPE=aes-256-cbc
#    PGBACKREST_REPO1_CIPHER_PASS=<openssl rand -base64 48>   (escrow it: without it the backups are useless)
#    PGBACKREST_REPO1_RETENTION_FULL=4
#    PGBACKREST_PG1_USER=<POSTGRES_USER>
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose --env-file .env.production -f docker-compose.yml)
STANZA="gasagency"
CMD="${1:-}"

alert() {
  echo "[pgbackrest] $1" >&2
  local hook
  hook="$(grep -E '^BACKUP_ALERT_WEBHOOK_URL=' .env.production 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)"
  [ -n "$hook" ] && curl -sf --max-time 10 -X POST -H "Content-Type: application/json" \
    -d "{\"text\":\"[GasAgency pgBackRest] $(printf '%s' "$1" | tr -d '"\\')\"}" "$hook" >/dev/null 2>&1 || true
}

require_cipher() {
  grep -qE '^PGBACKREST_REPO1_CIPHER_TYPE=aes-256-cbc' .env.production \
    && grep -qE '^PGBACKREST_REPO1_CIPHER_PASS=.{32,}' .env.production \
    || { alert "PGBACKREST_REPO1_CIPHER_TYPE=aes-256-cbc and a CIPHER_PASS of 32+ chars are required; refusing to write an unencrypted repository"; exit 1; }
}

# Inside the postgres container as the postgres OS user; the DB password comes from the
# container's own environment (env_file), never from this host's command line.
pgbr() {
  "${COMPOSE[@]}" exec -T -u postgres postgres sh -c \
    'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pgbackrest --stanza='"$STANZA"' \
       --pg1-path=/var/lib/postgresql/data --repo1-path=/var/lib/pgbackrest \
       --log-path=/var/log/pgbackrest --lock-path=/tmp/pgbackrest --log-level-console=info "$@"' pgbackrest "$@"
}

case "$CMD" in
  init)
    require_cipher
    pgbr stanza-create
    echo "Stanza created. Now set PG_ARCHIVE_MODE=on in .env.production, run"
    echo "  docker compose up -d postgres"
    echo "then: scripts/pgbackrest.sh check && scripts/pgbackrest.sh full"
    ;;
  full|diff|incr)
    require_cipher
    pgbr backup --type="$CMD" || { alert "$CMD backup FAILED"; exit 1; }
    pgbr expire || true
    ;;
  check)
    pgbr check || { alert "pgbackrest check FAILED (WAL archiving broken?)"; exit 1; }
    ;;
  info)
    pgbr info
    ;;
  offsite)
    # Read-only repo mount; runs as uid 70 so it can read pgBackRest's 0640 files.
    "${COMPOSE[@]}" --profile ops run --rm --no-deps --user 70 -e HOME=/tmp \
      --entrypoint sh db-backup -c \
      ': "${BACKUP_S3_BUCKET:?}"; export AWS_ACCESS_KEY_ID="$BACKUP_AWS_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$BACKUP_AWS_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION="${AWS_REGION:-ap-south-1}"; exec aws s3 sync /var/lib/pgbackrest "s3://${BACKUP_S3_BUCKET}/pgbackrest/" \
         --only-show-errors --sse aws:kms ${BACKUP_S3_KMS_KEY_ID:+--sse-kms-key-id "$BACKUP_S3_KMS_KEY_ID"} ${AWS_ENDPOINT_URL:+--endpoint-url "$AWS_ENDPOINT_URL"}' \
      || { alert "offsite sync of the pgBackRest repository FAILED"; exit 1; }
    ;;
  *)
    sed -n '2,25p' "$0"; exit 2 ;;
esac
