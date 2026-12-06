#!/usr/bin/env bash
# =============================================================================
#  GasAgency — Database security posture check (ISO/IEC 27001:2022 A.8.16)
#  docs/DB_SECURITY_ISO27001.md
#
#  1. Seals new audit rows into the SHA-256 hash chain   (audit.seal_chain)
#  2. Runs every database control check                  (audit.security_posture)
#  3. Prints the chain head hash: the host log is the external anchor that a
#     rewritten chain inside the database could not match
#  4. Alerts BACKUP_ALERT_WEBHOOK_URL and exits 1 when any control FAILs
#
#  Runs hourly from cron inside the db-backup image (deploy.sh), as gas_readonly:
#    docker compose --profile ops run --rm --no-deps \
#      --entrypoint /usr/local/bin/db-security-check.sh db-backup
#
#  Env: BACKUP_DATABASE_URL (gas_readonly), optional SECURITY_CHECK_DATABASE_URL to
#  override, optional BACKUP_ALERT_WEBHOOK_URL.
# =============================================================================
set -euo pipefail

DB_URL="${SECURITY_CHECK_DATABASE_URL:-${BACKUP_DATABASE_URL:-}}"
: "${DB_URL:?Set BACKUP_DATABASE_URL (gas_readonly) or SECURITY_CHECK_DATABASE_URL}"
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

alert() {
  local msg="$1"
  echo "[DB SECURITY ALERT] ${msg}" >&2
  if [ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]; then
    # Build the JSON with jq-free escaping: strip quotes/backslashes/newlines from the message.
    local safe
    safe="$(printf '%s' "$msg" | tr -d '"\\' | tr '\n' ' ' | cut -c1-1500)"
    curl -sf --max-time 10 -X POST -H "Content-Type: application/json" \
      -d "{\"text\":\"[GasAgency DB security] ${safe} (${NOW})\"}" \
      "${BACKUP_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
  fi
}

PSQL=(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -A -t -F '|')

if ! sealed="$("${PSQL[@]}" -c "SELECT audit.seal_chain()")"; then
  alert "could not seal the audit chain (database unreachable or permissions changed)"
  exit 1
fi

if ! report="$("${PSQL[@]}" -c "SELECT check_id, status, iso_control, detail FROM audit.security_posture() ORDER BY check_id")"; then
  alert "audit.security_posture() could not run"
  exit 1
fi

echo "== DB security posture ${NOW} (sealed ${sealed} new audit rows) =="
printf '%s\n' "$report" | awk -F'|' '{ printf "%-6s %-5s %-42s %s\n", $1, $2, $3, $4 }'

fails="$(printf '%s\n' "$report" | awk -F'|' '$2 == "FAIL" { printf "%s %s; ", $1, $4 }')"

# External anchor: the head recorded last run (outside the database, in the backup status
# volume) must still be part of the chain. A chain rewritten from scratch, even a
# self-consistent one, cannot reproduce it.
ANCHOR_FILE="${BACKUP_STATUS_DIR:-/var/lib/gasagency-backup}/audit_chain_anchor"
head="$("${PSQL[@]}" -c "SELECT head_seq || ' ' || head_hash FROM audit.verify_chain()" || true)"
echo "AUDIT_CHAIN_HEAD ${NOW} ${head:-unavailable}"
if [ -f "$ANCHOR_FILE" ]; then
  read -r a_seq a_hash < "$ANCHOR_FILE" || true
  if [[ "${a_seq:-}" =~ ^[0-9]+$ ]] && [[ "${a_hash:-}" =~ ^[0-9a-f]{64}$ ]]; then
    if [ "$a_seq" = "0" ]; then
      found="$a_hash"
    else
      found="$("${PSQL[@]}" -c "SELECT row_hash FROM audit.row_change WHERE seq = ${a_seq}" || true)"
    fi
    if [ "$found" != "$a_hash" ]; then
      fails="${fails}DB-10 audit chain no longer contains the anchored head (seq ${a_seq}): the trail was rewritten or truncated; "
    fi
  fi
fi
if [ -z "$fails" ] && [[ "$head" =~ ^[0-9]+\ [0-9a-f]{64}$ ]] && [ -w "$(dirname "$ANCHOR_FILE")" ]; then
  printf '%s\n' "$head" > "$ANCHOR_FILE"
fi

if [ -n "$fails" ]; then
  alert "FAILED controls: ${fails}"
  exit 1
fi
echo "No failed controls."
