#!/usr/bin/env bash
# =============================================================================
#  GasAgency — private CA + TLS certificate for Postgres and PgBouncer
#  docs/DB_ENCRYPTION_PLAN.md, Phase B (encryption in transit)
#
#  Creates (idempotent):
#    ${CA_DIR}/ca.key                 CA private key — keep OFFLINE after first run (see below)
#    postgres/tls/ca.crt              CA certificate (clients verify the server with it)
#    postgres/tls/server.crt/.key     ECDSA P-256 server cert, SAN: postgres, pgbouncer
#
#  The server key is owned by uid 70 (the `postgres` user in the Alpine images of both
#  Postgres and PgBouncer) with mode 0600, as Postgres requires.
#
#  Usage (on the VPS, as root, from the repo directory):
#    bash scripts/generate-db-certs.sh            # create what is missing
#    bash scripts/generate-db-certs.sh --renew    # new server cert from the existing CA
#
#  The server certificate is valid for 397 days; the monitor warns 30 days before expiry.
#  After the first run, move ${CA_DIR}/ca.key to offline storage (it is only needed to
#  renew). Renewal then needs it back temporarily.
# =============================================================================
set -euo pipefail

cd "$(dirname "$0")/.."
TLS_DIR="postgres/tls"
CA_DIR="${CA_DIR:-/root/gasagency-db-ca}"
PG_UID="${PG_UID:-70}"
DAYS_CA=3650
DAYS_SERVER=397
RENEW=0
[ "${1:-}" = "--renew" ] && RENEW=1

command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
mkdir -p "$TLS_DIR" "$CA_DIR"
chmod 700 "$CA_DIR"

if [ ! -f "$TLS_DIR/ca.crt" ]; then
  [ -f "$CA_DIR/ca.key" ] || openssl ecparam -name prime256v1 -genkey -noout -out "$CA_DIR/ca.key"
  chmod 600 "$CA_DIR/ca.key"
  openssl req -x509 -new -key "$CA_DIR/ca.key" -sha256 -days "$DAYS_CA" \
    -subj "/CN=GasAgency internal DB CA" -out "$TLS_DIR/ca.crt"
  echo "[tls] CA created. Move $CA_DIR/ca.key offline once the server certificate exists."
fi

if [ "$RENEW" = "1" ] || [ ! -f "$TLS_DIR/server.crt" ] || ! openssl x509 -checkend $((30*86400)) -noout -in "$TLS_DIR/server.crt" >/dev/null 2>&1; then
  [ -f "$CA_DIR/ca.key" ] || { echo "[tls] $CA_DIR/ca.key is needed to issue the server certificate (bring it back from offline storage)" >&2; exit 1; }
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  cat > "$tmp/ext.cnf" <<'EXT'
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:postgres, DNS:pgbouncer, DNS:gasagency_db, DNS:gasagency_pgbouncer, DNS:localhost
EXT
  openssl ecparam -name prime256v1 -genkey -noout -out "$tmp/server.key"
  openssl req -new -key "$tmp/server.key" -subj "/CN=postgres" -out "$tmp/server.csr"
  openssl x509 -req -in "$tmp/server.csr" -CA "$TLS_DIR/ca.crt" -CAkey "$CA_DIR/ca.key" -CAcreateserial \
    -CAserial "$CA_DIR/ca.srl" -days "$DAYS_SERVER" -sha256 -extfile "$tmp/ext.cnf" -out "$tmp/server.crt"
  install -m 600 "$tmp/server.key" "$TLS_DIR/server.key"
  install -m 644 "$tmp/server.crt" "$TLS_DIR/server.crt"
  echo "[tls] Server certificate issued (valid ${DAYS_SERVER} days)."
fi

chmod 644 "$TLS_DIR/ca.crt" "$TLS_DIR/server.crt"
chmod 600 "$TLS_DIR/server.key"
chown "$PG_UID:$PG_UID" "$TLS_DIR/server.key" "$TLS_DIR/server.crt" 2>/dev/null \
  || echo "[tls] WARNING: could not chown the key to uid $PG_UID (run as root); Postgres will refuse it" >&2
openssl x509 -noout -subject -enddate -in "$TLS_DIR/server.crt"
