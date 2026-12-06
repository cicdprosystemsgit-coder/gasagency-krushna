# Rollout Checklist: Database Encryption and Security Hardening

Follow in order. Tick each box only after its **Check** passes. Details and background are in
[KEY_MANAGEMENT_RUNBOOK.md](KEY_MANAGEMENT_RUNBOOK.md) and [DB_ENCRYPTION_PLAN.md](DB_ENCRYPTION_PLAN.md).

Expect about 10 minutes of downtime in Part 2 (step 2.5) and about 30 minutes for Part 3.
Do Parts 2 and 3 outside business hours.

---

## Part 1: On your computer

### 1.1 Fix local development
Your local `.env` has `NODE_ENV=production`, which now requires real encryption keys.

- [ ] Open `.env` and change `NODE_ENV=production` to `NODE_ENV=development`.

**Check:** `npm run dev` starts, and you can log in.

### 1.2 Remove the stale local key
One local key is protected by an insecure development key. Remove it from your **local** database
only (never run this on the server):

```sql
ALTER TABLE "TenantKey" DISABLE TRIGGER tenant_key_guard;
DELETE FROM "TenantKey";
ALTER TABLE "TenantKey" ENABLE TRIGGER tenant_key_guard;
```

- [ ] Done.

### 1.3 Run the tests once more
```bash


npx tsc --noEmit
npm run test:validation && npm run test:rbac && npm run test:db
npm run security:check
```
- [ ] All pass.

### 1.4 Commit and push
- [ ] Optional: add `!.env.production.example` to `.gitignore` so the env template is tracked
  (it holds placeholders only).
- [ ] Commit on `security/hardening-phase-0-1` (ask Claude to split it into commits), push, open a
  pull request, get it reviewed and merged.
- [ ] The server's deploy script pulls branch `new-full-mearge` (see `BRANCH=` in `deploy.sh`).
  Merge into that branch, or change `BRANCH`.

---

## Part 2: On the server (before encrypting any data)

SSH in and work from the app directory: `cd /home/deploy/gasagency`.

### 2.1 Take a backup first
```bash
docker compose --env-file .env.production -f docker-compose.yml --profile ops run --rm db-backup
```
**Check:** the output ends without errors, and a new `.age` file exists in the S3 bucket.
- [ ] Done.

### 2.2 Generate the keys
Run on a trusted machine, with shell history off (`set +o history`). Run it twice only if you
lost the output, because every run generates different keys.

```bash
for k in MASTER_KEY_DATA MASTER_KEY_SECRETS MASTER_KEY_INDEX PIN_PEPPER REFRESH_TOKEN_HMAC_KEY; do
  echo "$k=$(openssl rand -hex 32)"
done
echo "PGBACKREST_REPO1_CIPHER_PASS=$(openssl rand -base64 48 | tr -d '\n')"
```
- [ ] Output saved somewhere safe, not in this chat or in git.

### 2.3 Store two offline copies (escrow)
Losing `MASTER_KEY_DATA`, `MASTER_KEY_SECRETS`, `MASTER_KEY_INDEX` or the pgBackRest passphrase
destroys data for good.

- [ ] Copy 1: a password manager shared by two named owners.
- [ ] Copy 2: printed or on an encrypted USB, in a different physical place.
- [ ] Also stored: the age private key for nightly dumps and the existing `ENCRYPTION_KEY`.

**Check:** a second person can find and read the copies.

### 2.4 Edit `.env.production` on the server
Compare with `.env.production.example` (the new keys are documented there). Add:

```
KEY_PROVIDER=local
MASTER_KEY_DATA=<64 hex>
MASTER_KEY_SECRETS=<64 hex>
MASTER_KEY_INDEX=<64 hex>
PIN_PEPPER=<64 hex>
REFRESH_TOKEN_HMAC_KEY=<64 hex>
PG_ARCHIVE_MODE=off
PGBACKREST_REPO1_CIPHER_TYPE=aes-256-cbc
PGBACKREST_REPO1_CIPHER_PASS=<the base64 value>
PGBACKREST_REPO1_RETENTION_FULL=4
PGBACKREST_PG1_USER=<same value as POSTGRES_USER>
BACKUP_S3_KMS_KEY_ID=<arn of the backup KMS key>
```
Keep the existing `ENCRYPTION_KEY`. Then append to the end of `MIGRATE_DATABASE_URL`:

```
&sslmode=require&sslrootcert=/run/db-tls/ca.crt&sslaccept=strict
```
Then lock the file: `chmod 600 .env.production`.

Using AWS KMS instead of local keys is better for production; follow runbook §2.1 and set
`KEY_PROVIDER=aws-kms` with the three `KMS_KEY_*_ID` values instead of the `MASTER_KEY_*` lines.

- [ ] Done.

### 2.5 Turn on TLS for the database (short downtime)
The new Postgres and PgBouncer only accept TLS, so they must be restarted before the deploy script
runs its migration.

```bash
bash scripts/generate-db-certs.sh                  # creates postgres/tls/*; run as root (sudo)
docker compose build postgres app
docker compose up -d --force-recreate postgres pgbouncer
```
The old app container cannot reach the database until step 2.7 finishes. That is expected.

**Check:**
```bash
docker compose ps                                   # postgres: healthy, pgbouncer: running
docker compose logs --tail=20 postgres | grep -i "ssl\|error"
```
No `could not load server certificate` or permission error.
- [ ] Done.

### 2.6 Re-run the role setup
Needed once so `gas_readonly` can read TLS and archiving status. It is safe to repeat. Use your
existing three role passwords:

```bash
docker compose exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v migrator_pw=<gas_migrator password> -v app_pw=<gas_app password> -v readonly_pw=<gas_readonly password> \
  -v db="$POSTGRES_DB" -f -' < prisma/sql/db-roles.sql
```
**Check:** the command ends without `ERROR`.
- [ ] Done.

### 2.7 Deploy
```bash
bash deploy.sh
```
It checks that all keys exist, applies the new migrations, restarts everything, runs a health check
and installs the cron jobs.

**Check:**
- [ ] The script finishes with "Deployment Complete".
- [ ] `https://<your domain>/api/health` shows `"status":"ok"` and `"db":"connected"`.
- [ ] You can log in, log in with a PIN, and search for a customer.
- [ ] Staff PIN login works (existing PINs are upgraded on first login).

**If the health check fails:** `docker compose logs app`. A message starting `CONFIG ERROR` names the
missing key.

### 2.8 Read the security report
```bash
docker compose --profile ops run --rm --no-deps --entrypoint /usr/local/bin/db-security-check.sh db-backup
```
**Check:** DB-12 (TLS) passes. DB-16 fails until Part 3, which is expected.
- [ ] Done.

---

## Part 3: Encrypt the existing data

Do this only after Part 2 passes and a fresh backup exists (step 2.1).

### 3.1 Dry run
```bash
OPS="docker compose --profile ops run --rm --no-deps --entrypoint npx migrate tsx"
$OPS scripts/encrypt-backfill-v2.ts
```
It lists how many rows each table will change and writes nothing.
- [ ] The counts look plausible (about your number of customers and staff).

### 3.2 Encrypt
```bash
$OPS scripts/encrypt-backfill-v2.ts --apply
```
It works in batches and can be stopped and re-run safely.

**Check:** run the dry run again. Every table must report `0 row(s) to encrypt`. If any line starts
with `!`, a legacy value could not be decrypted: make sure the old `ENCRYPTION_KEY` is still set, then
re-run.
- [ ] Done.

### 3.3 Make the database refuse plaintext
```bash
docker compose exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v ON_ERROR_STOP=1 -f -' < scripts/enforce-encryption-constraints.sql
```
It runs as the database superuser inside the Postgres container (table owners do not change).

**Check:** no error. An error naming a column means plaintext remains: repeat step 3.2.
- [ ] Done.

### 3.4 Verify
```bash
docker compose --profile ops run --rm --no-deps --entrypoint /usr/local/bin/db-security-check.sh db-backup
```
**Check:** DB-12, DB-16 and DB-21 pass. DB-11 and DB-23 may still warn (expected).
- [ ] Done.

### 3.5 Test in the app
- [ ] Open a customer: the phone number and address show normally.
- [ ] Search by the last 4 digits of a phone number: the customer is found.
- [ ] Open staff management: Aadhaar, PAN and bank details show masked (`XXXXXXXX1234`). The Reveal
  button shows the full value and asks for a reason.
- [ ] A staff member with 2FA can still log in with their authenticator code.

**If something is wrong:** do not delete anything. Restore from the step 2.1 backup (runbook and
`DB_BACKUP_RESTORE_RUNBOOK.md`) and tell Claude what you saw.

---

## Part 4: Point-in-time recovery (pgBackRest)

### 4.1 Create the backup repository
```bash
scripts/pgbackrest.sh init
```
- [ ] "Stanza created" appears.

### 4.2 Turn on archiving
Set `PG_ARCHIVE_MODE=on` in `.env.production`, then:
```bash
docker compose up -d postgres
scripts/pgbackrest.sh check
scripts/pgbackrest.sh full
scripts/pgbackrest.sh info
```
**Check:** `info` shows one full backup with status `ok`.
- [ ] Done.

### 4.3 Set up the S3 bucket
Follow `ops/README.md` (versioning, Object Lock, KMS default encryption, policy). Then:
```bash
scripts/pgbackrest.sh offsite
```
**Check:** `pgbackrest/` appears in the bucket.
- [ ] Done.

### 4.4 Install the schedules and prove a restore works
```bash
bash deploy.sh                      # installs weekly/daily backups, 15-minute sync, monthly drill
scripts/restore-drill.sh
```
**Check:** the last line says `restore drill OK`. `DB-23` now passes in the security report.
- [ ] Done.

---

## Part 5: Disk encryption (optional, needs a maintenance window)

Only after Parts 2–4 are stable. It erases the disk you give it, so triple-check the device name.

1. Attach a new, empty block volume to the server (size at least 2× your Docker data).
2. `lsblk` and note the device (for example `/dev/sdb`). It must not be your system disk.
3. `sudo apt-get install cryptsetup`
4. `sudo scripts/setup-luks-volume.sh setup --device /dev/sdb` (you set the passphrase and type the
   device name to confirm).
5. `cd /home/deploy/gasagency && docker compose up -d`, then check the site works.
6. Back up the header: `sudo cryptsetup luksHeaderBackup /dev/sdb --header-backup-file <escrow file>`.
   Store the passphrase and header file in escrow (step 2.3).
7. Delete the old unencrypted copy: `sudo rm -rf /var/lib/docker.pre-luks`.
8. Add `REQUIRE_LUKS=1` to the monitor cron line in `crontab -e`.

After every server reboot: `sudo scripts/setup-luks-volume.sh unlock --device /dev/sdb`, then
`docker compose up -d`.

- [ ] Done (or consciously postponed).

---

## Part 6: Afterwards

- [ ] **Within a week:** confirm the cron jobs ran (`crontab -l`, then check `/var/log/gasagency-*.log`)
  and that no alert arrived on the webhook.
- [ ] **After the oldest pre-encryption backup expires:** remove `ENCRYPTION_KEY` from
  `.env.production`, restart the app, and confirm DB-16 still passes.
- [ ] **Within 12 months (first rotation):** rotate agency data keys (runbook §5.1).
- [ ] **Every 90 days:** rotate the three database role passwords.
- [ ] **Yearly:** test the escrow copies by restoring from them; renew the database certificate
  (the monitor warns 21 days before it expires).
- [ ] Record this rollout (date, who, results) as evidence for your ISO 27001 files.

## If it goes wrong

| Symptom | What to do |
|---|---|
| App shows `CONFIG ERROR: encryption keys missing` | Add the key named in the message to `.env.production`, then `docker compose up -d app` |
| Postgres will not start, certificate error | Run `sudo bash scripts/generate-db-certs.sh` again (the key file must be owned by uid 70) |
| Migration fails with `SSL` or `connection` error | Check `MIGRATE_DATABASE_URL` has the `sslmode` parameters, and Postgres is recreated (step 2.5) |
| Search or login by phone finds nothing | The data is not encrypted yet (Part 3) or the index key changed: do not change `MASTER_KEY_INDEX` |
| Encrypted values show `[erased]` | That agency's keys were shredded, or the master keys differ from the ones used to encrypt: restore the correct keys from escrow |
| Anything else | Stop, keep the logs (`docker compose logs`), and ask Claude |
