#!/usr/bin/env bash
# =============================================================================
#  GasAgency — monthly restore drill (ISO/IEC 27001:2022 A.8.13, plan Phase F)
#
#  Restores the latest pgBackRest backup (plus archived WAL) into a THROWAWAY container
#  with no network, then proves the copy is usable:
#    - Postgres reaches consistency and accepts queries
#    - row counts of core tables
#    - audit.verify_chain() — the restored audit trail is intact
#    - Level 3–5 values are still ciphertext (v2:) — backups never hold plaintext PII
#  Nothing touches the live database. Exit 1 + webhook alert on any failure.
#
#  Usage:  scripts/restore-drill.sh          (cron: monthly, deploy.sh)
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

NAME="gasagency_restore_drill_$$"
VOL="gasagency_restore_drill_$$"
IMAGE="gasagency-postgres:16"
REPO_VOL="$(docker volume ls -q | grep -E '(^|_)pgbackrest_repo$' | head -1 || true)"
LOG="/var/log/gasagency-restore-drill.log"

alert() {
  echo "[restore-drill] FAIL: $1" | tee -a "$LOG" >&2
  local hook
  hook="$(grep -E '^BACKUP_ALERT_WEBHOOK_URL=' .env.production 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)"
  [ -n "$hook" ] && curl -sf --max-time 10 -X POST -H "Content-Type: application/json" \
    -d "{\"text\":\"[GasAgency restore drill] FAILED: $(printf '%s' "$1" | tr -d '"\\')\"}" "$hook" >/dev/null 2>&1 || true
  exit 1
}
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker volume rm "$VOL" >/dev/null 2>&1 || true; }
trap cleanup EXIT

[ -n "$REPO_VOL" ] || alert "pgbackrest_repo volume not found"
docker volume create "$VOL" >/dev/null

# pgBackRest settings for both the restore and the restore_command it writes
PGBR_ENV=(-e PGBACKREST_STANZA=gasagency -e PGBACKREST_PG1_PATH=/var/lib/postgresql/data
          -e PGBACKREST_REPO1_PATH=/var/lib/pgbackrest -e PGBACKREST_LOG_PATH=/tmp
          -e PGBACKREST_LOCK_PATH=/tmp)
MOUNTS=(-v "$VOL":/var/lib/postgresql/data -v "$REPO_VOL":/var/lib/pgbackrest:ro)

# 1. Restore (cipher pass from .env.production). Root only hands the new volume to postgres.
docker run --rm --network none --env-file .env.production "${PGBR_ENV[@]}" "${MOUNTS[@]}" "$IMAGE" \
  sh -c 'chown postgres:postgres /var/lib/postgresql/data && chmod 700 /var/lib/postgresql/data &&
         exec su-exec postgres pgbackrest --archive-mode=off restore' \
  || alert "pgbackrest restore failed"

# 2. Start it isolated: no network, Unix socket only, no archiving, no TLS files needed
docker run -d --name "$NAME" --network none --env-file .env.production "${PGBR_ENV[@]}" "${MOUNTS[@]}" \
  -u postgres "$IMAGE" postgres -c listen_addresses= -c archive_mode=off -c ssl=off >/dev/null \
  || alert "restored cluster did not start"

for _ in $(seq 1 120); do
  docker exec "$NAME" pg_isready -q 2>/dev/null && break
  sleep 2
done
docker exec "$NAME" pg_isready -q || alert "restored cluster not ready after 4 minutes"

# 3. Prove the copy
q() {
  docker exec "$NAME" sh -c \
    'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -q -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' \
    sh "$1"
}

COUNTS_SQL='SELECT format($f$%s agencies, %s customers, %s users$f$,
  (SELECT count(*) FROM "Agency"), (SELECT count(*) FROM "Customer"), (SELECT count(*) FROM "User"))'
counts="$(q "$COUNTS_SQL")" || alert "core tables unreadable"

chain="$(q 'SELECT ok FROM audit.verify_chain()')" || alert "audit.verify_chain() errored"
[ "$chain" = "t" ] || alert "restored audit hash chain does not verify"

PLAIN_SQL='SELECT (SELECT count(*) FROM "Customer" WHERE phone IS NOT NULL AND phone !~ $r$^v2:$r$)
  + (SELECT count(*) FROM "User" WHERE "aadhaarNo" IS NOT NULL AND "aadhaarNo" !~ $r$^v2:$r$)
  + (SELECT count(*) FROM "PersonalAccount" WHERE "accountNo" IS NOT NULL AND "accountNo" !~ $r$^v2:$r$)'
plain="$(q "$PLAIN_SQL")" || alert "encryption check errored"
[ "$plain" = "0" ] || alert "restored copy contains $plain plaintext PII value(s)"

echo "$(date -u +%FT%TZ) restore drill OK: $counts; audit chain verified; PII encrypted" | tee -a "$LOG"
