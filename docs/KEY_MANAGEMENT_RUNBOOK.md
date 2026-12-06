# Key Management Runbook

Operational procedures for GasAgency's encryption keys. The design is in
[DB_ENCRYPTION_PLAN.md](DB_ENCRYPTION_PLAN.md); the database controls that check it are in
[DB_SECURITY_ISO27001.md](DB_SECURITY_ISO27001.md) (DB-12, DB-16, DB-21, DB-22, DB-23).

ISO/IEC 27001:2022: A.8.24 Use of cryptography, A.8.13 Information backup,
A.5.33 Protection of records, A.8.10 Information deletion.

---

## 1. Inventory

| Secret | Protects | Where it lives | If lost | If leaked |
|---|---|---|---|---|
| `MASTER_KEY_DATA` / KMS data key | Every agency key (K1), so all Level 3–4 fields | env / `_FILE` / KMS | **All encrypted PII unreadable** | Rotate (§5), with DB access needed to exploit |
| `MASTER_KEY_SECRETS` / KMS secrets key | Inner layer of Level 5 (2FA secrets, WhatsApp keys) | env / `_FILE` / KMS | 2FA must be re-enrolled; WhatsApp keys re-entered | Rotate |
| `MASTER_KEY_INDEX` / KMS index key | Blind-index keys (phone/address search) | env / `_FILE` / KMS | Search stops matching until re-indexed (§5.3) | Index values can be brute-forced: rotate and re-index |
| `PIN_PEPPER` | PIN hashes (Level 6) | env / `_FILE` | Every user must reset their PIN | Offline PIN guessing becomes possible from a DB dump: rotate |
| `REFRESH_TOKEN_HMAC_KEY` | Stored refresh-token hashes | env / `_FILE` | Everyone is logged out once | Rotate (everyone logs out) |
| `ENCRYPTION_KEY` (legacy v1) | Values not yet migrated to v2 | env | Unmigrated v1 values unreadable | Remove once the backfill reports 0 rows |
| `PGBACKREST_REPO1_CIPHER_PASS` | pgBackRest repository (PITR backups) | env | **Backups cannot be restored** | Rotate by starting a new repo/stanza |
| `AGE_RECIPIENT_PUBLIC_KEY` + age private key | Nightly `pg_dump` backups | env (public) / offline (private) | Nightly dumps unreadable | Generate a new pair |
| LUKS passphrase + header backup | Docker data disk at rest | typed at boot / escrow | Disk unreadable (restore from backup) | `cryptsetup luksChangeKey` |
| DB TLS CA key (`/root/gasagency-db-ca/ca.key`) | Trust in the DB server cert | offline after issue | Re-issue CA + certs (§8) | Re-issue CA + certs |
| `BACKUP_S3_KMS_KEY_ID` | Off-site bucket objects (SSE-KMS) | AWS KMS | n/a (AWS-managed material) | Disable the IAM user |

## 2. Generating keys (first deploy)

On a trusted machine, not in shell history (`set +o history`):

```bash
for k in MASTER_KEY_DATA MASTER_KEY_SECRETS MASTER_KEY_INDEX PIN_PEPPER REFRESH_TOKEN_HMAC_KEY; do
  echo "$k=$(openssl rand -hex 32)"
done
echo "PGBACKREST_REPO1_CIPHER_PASS=$(openssl rand -base64 48 | tr -d '\n')"
```

Put them in `.env.production` (mode 0600, owner root) **or**, preferably, as files:

```bash
install -d -m 700 /etc/gasagency/secrets
openssl rand -hex 32 > /etc/gasagency/secrets/master_key_data   # etc.
chmod 600 /etc/gasagency/secrets/*
# .env.production:  MASTER_KEY_DATA_FILE=/run/secrets/master_key_data
# docker-compose.yml app service: mount /etc/gasagency/secrets at /run/secrets:ro
```

Every key reader accepts `NAME_FILE` (src/lib/server/secrets.ts); a file wins over the variable.

The app **refuses to start in production** if a root key, `PIN_PEPPER` or
`REFRESH_TOKEN_HMAC_KEY` is missing (src/instrumentation.ts), and `deploy.sh` stops before
touching the running site.

### 2.1 AWS KMS instead of local root keys (recommended for production)

1. Create three symmetric KMS keys (`ENCRYPT_DECRYPT`), aliases `gasagency/data`,
   `gasagency/secrets` and `gasagency/index`. Enable automatic yearly rotation on each.
2. Create an IAM user (or instance role) `gasagency-app-kms` with only:
   ```json
   { "Effect": "Allow", "Action": ["kms:Encrypt", "kms:Decrypt"],
     "Resource": ["<data key arn>", "<secrets key arn>", "<index key arn>"],
     "Condition": { "StringEquals": { "kms:EncryptionContext:purpose": "gasagency-tenant-key" } } }
   ```
3. Key policy: deny `kms:ScheduleKeyDeletion` and `kms:DisableKey` to everyone except a
   break-glass role with MFA.
4. `.env.production`: `KEY_PROVIDER=aws-kms`, `KMS_KEY_DATA_ID`, `KMS_KEY_SECRETS_ID`,
   `KMS_KEY_INDEX_ID`, `KMS_REGION`, and `KMS_AWS_ACCESS_KEY_ID`/`KMS_AWS_SECRET_ACCESS_KEY`
   (omit both to use the instance role).
5. CloudTrail logs every `Decrypt`: these are key-unwrap events (one per agency key per
   hour per app instance), not per-record reads.

Switching providers on an existing database: keys already wrapped by `local:*` keep
working only while the `MASTER_KEY_*` values remain configured. Rotating the `agency` class
of each tenant (§5.1) after the switch moves new data under KMS-wrapped keys.

## 3. Escrow (do this before any data is encrypted)

Losing a root key, the pgBackRest passphrase or the age private key destroys data as
surely as a disk failure. Keep **two** offline copies, in different places, of:

- the five hex keys of §2 (or, with KMS, the KMS key ARNs plus the break-glass procedure)
- `PGBACKREST_REPO1_CIPHER_PASS`
- the age private key for nightly dumps
- the LUKS passphrase and `cryptsetup luksHeaderBackup` file

Recommended: a password manager vault shared by two named owners, plus a sealed paper copy
in a safe. Record in the ISMS asset register who holds each copy. Test escrow yearly:
restore from it into the restore-drill environment (§7.3).

## 4. Initial migration of existing data (order matters)

1. Configure keys (§2) and deploy. New and edited rows are now written as v2.
2. Back up (`docker compose --profile ops run --rm db-backup`).
3. Dry run, then apply the backfill (plaintext and legacy v1 to v2, plus blind indexes):
   ```bash
   OPS="docker compose --profile ops run --rm --no-deps --entrypoint npx migrate tsx"
   $OPS scripts/encrypt-backfill-v2.ts            # dry run: counts per table
   $OPS scripts/encrypt-backfill-v2.ts --apply
   ```
   It is idempotent and resumable. Run it until it reports `0 row(s)` everywhere.
4. Enforce: the database now rejects any plaintext in Level 3–5 columns:
   ```bash
   psql "$MIGRATE_DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/enforce-encryption-constraints.sql
   ```
5. Check `DB-16` and `DB-21` PASS (`scripts/db-security-check.sh`).
6. Remove `ENCRYPTION_KEY` only after `DB-16` passes. Keep it in escrow until every
   backup taken before step 3 has expired.

**Residual risk:** audit rows written *before* migration `20261206130000` may contain
plaintext copies of PII fields. The audit trail is append-only by design, so they are not
rewritten. They age out with the audit retention policy; until then, access to the `audit`
schema is limited to `gas_readonly` and the DB owner.

### Running the ops tools on the server

`scripts/key-ops.ts` and `scripts/encrypt-backfill-v2.ts` ship in the `migrate` image
(internal network, TLS to the database, pinned `tsx`). Below, `npx tsx scripts/...` means:

```bash
docker compose --profile ops run --rm --no-deps --entrypoint npx migrate tsx scripts/key-ops.ts <command> ...
```

They connect with `DATABASE_URL` (`gas_app` through PgBouncer) and need the same key
configuration as the app, which comes from `.env.production`.

## 5. Rotation

| Key | Schedule | How |
|---|---|---|
| KMS root keys | yearly, automatic | AWS rotates material in place; nothing to do |
| Local `MASTER_KEY_*` | on compromise / staff change | §5.2 |
| Agency/data keys (K1/K2) | yearly, or on suspicion | §5.1 |
| Index keys | only on compromise | §5.3 |
| `PIN_PEPPER` | only on compromise | §5.4 |
| `REFRESH_TOKEN_HMAC_KEY` | yearly | replace; everyone logs in again |
| DB TLS server cert | ≤ 397 days | `scripts/generate-db-certs.sh --renew` (§8) |

### 5.1 Rotate an agency's data keys

```bash
npx tsx scripts/key-ops.ts rotate --agency <agencyId> --class agency
npx tsx scripts/key-ops.ts rotate --agency <agencyId> --class contact     # and restricted, secrets
npx tsx scripts/key-ops.ts list   --agency <agencyId>
```

New writes use the new version within 5 minutes; old ciphertext still decrypts with the
retired version. After a suspected compromise, also re-encrypt the old values by clearing
and re-saving them, or ask for a re-encryption run of the backfill.

### 5.2 Rotate a local root key

Root keys wrap agency keys, so a new root key only affects keys created after it. Until
re-wrap tooling exists: move to KMS (§2.1). That is the supported way to retire a leaked
local root. Then rotate every agency's `agency` class (§5.1) and re-save data.

### 5.3 Index keys

Blind indexes are HMACs under the index key, so a new index key makes existing indexes
stop matching. Procedure: maintenance window, clear `phoneIdx`/`addressIdx`, insert a new
index key version, then rebuild the indexes with the backfill script's indexing step
(engineering task).

### 5.4 PIN pepper

Changing `PIN_PEPPER` invalidates every PIN hash. Announce it, set the new value, and have
users reset PINs via the security-request flow. Legacy hashes are upgraded on each login
automatically (src/lib/server/secret-hash.ts).

## 6. Crypto-shredding an agency (right to erasure, contract end)

All encrypted fields of an agency become permanently unreadable; non-PII business records
(sales, stock) stay for statutory retention. The database enforces two different people
and a 30-day waiting period (`app_guard_tenant_key`).

```bash
npx tsx scripts/key-ops.ts shred-request --agency <id> --by <requesterUserId> --reason "Contract ended, erasure request #123"
npx tsx scripts/key-ops.ts shred-approve --request <requestId> --by <approverUserId>
# ...30 days later (cancel any time before with shred-cancel)
npx tsx scripts/key-ops.ts shred-execute --agency <id> --confirm <id>
docker compose restart app     # drop cached keys immediately
```

**Backups:** backups and WAL taken before execution still contain the wrapped agency key.
Erasure is complete only when they expire: nightly dumps after their retention period,
pgBackRest after `PGBACKREST_REPO1_RETENTION_FULL` full cycles (about 4 weeks), and S3
Object Lock after 35 days. State this date in the erasure confirmation. For immediate
erasure, an agency can get its own KMS key: scheduling that key's deletion erases its
data in backups too.

## 7. Backups

### 7.1 Nightly logical dumps (existing)

`scripts/backup-db.sh`: `pg_dump`, encrypted with age, uploaded to S3. The dump contains
only ciphertext for Level 3–5 fields.

### 7.2 pgBackRest: point-in-time recovery

1. Set the `PGBACKREST_*` values in `.env.production` (see `.env.production.example`).
2. `docker compose build postgres && docker compose up -d postgres`
3. `scripts/pgbackrest.sh init`
4. Set `PG_ARCHIVE_MODE=on`, then `docker compose up -d postgres` (restart).
5. `scripts/pgbackrest.sh check && scripts/pgbackrest.sh full`
6. Re-run `deploy.sh`: it installs the weekly full, daily diff, 15-minute off-site sync and
   the monthly restore-drill crons. `DB-23` checks archiving health.

The repository is AES-256 encrypted by pgBackRest, then stored on the S3 bucket with
SSE-KMS and Object Lock (`ops/s3-backup-bucket-policy.json`, `ops/README.md`).

### 7.3 Restore drill (monthly, automatic)

`scripts/restore-drill.sh` restores the latest backup into a throwaway, network-less
container and checks row counts, `audit.verify_chain()`, and that the restored PII is
still ciphertext. Failures alert `BACKUP_ALERT_WEBHOOK_URL`. Keep the log
(`/var/log/gasagency-restore-drill.log`) as ISO A.8.13 evidence.

### 7.4 Point-in-time restore (real incident)

```bash
docker compose stop app pgbouncer postgres
docker compose run --rm -u postgres postgres pgbackrest --stanza=gasagency --delta \
  --type=time --target="2026-12-24 10:15:00+05:30" --target-action=promote restore
docker compose up -d postgres && docker compose up -d
```

## 8. Database TLS certificates

`scripts/generate-db-certs.sh` (run by `deploy.sh`) creates a private CA and an ECDSA
server certificate for `postgres` and `pgbouncer`. Postgres and PgBouncer accept TLS 1.3
only; `pg_hba.conf` rejects non-TLS TCP. The app, backups and migrations verify the
certificate against `postgres/tls/ca.crt`.

- After the first run, move `/root/gasagency-db-ca/ca.key` offline (escrow, §3).
- Renew: bring `ca.key` back, run `scripts/generate-db-certs.sh --renew`, then
  `docker compose restart postgres pgbouncer`. The monitor alerts 21 days before expiry.
- `MIGRATE_DATABASE_URL` needs `?sslmode=require&sslrootcert=/run/db-tls/ca.crt&sslaccept=strict`.

## 9. Disk encryption (LUKS)

`scripts/setup-luks-volume.sh setup --device /dev/sdX` moves Docker's data root onto a
LUKS2 volume (AES-256-XTS, Argon2id). After every reboot:
`scripts/setup-luks-volume.sh unlock --device /dev/sdX`, then `docker compose up -d`. Set
`REQUIRE_LUKS=1` in the monitor cron so an unencrypted data root alerts.

## 10. Incident: suspected key compromise

1. Contain: rotate the database role passwords, revoke the leaked IAM credentials, and
   disable the KMS key grant if KMS is used.
2. Assess: did the attacker also obtain database contents? Keys without ciphertext are
   harmless, and so is ciphertext without keys.
3. Rotate the affected keys (§5) and re-encrypt the affected data.
4. Record it in the incident register (`scripts/incident-response.ts`). If personal data
   was exposed, run the DPDP Act 2023 notification assessment.
