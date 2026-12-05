# Database Backup & Restore Runbook (V33)

**Audit Reference:** [SECURITY_AUDIT_2026-12-05.md](SECURITY_AUDIT_2026-12-05.md) — Phase 7, Item 1 (V33)

---

## 1. Architecture Overview

- **Source role:** `gas_readonly` (SELECT-only on `public` and `audit`; created by [prisma/sql/db-roles.sql](../prisma/sql/db-roles.sql)).
- **Dump & Encryption:** [scripts/backup-db.sh](../scripts/backup-db.sh) runs `pg_dump -Fc --no-owner --no-acl`, encrypts locally with `age` (`AGE_RECIPIENT_PUBLIC_KEY`) or AES-256-CBC PBKDF2 (`BACKUP_ENCRYPTION_PASSPHRASE`), deletes the plaintext dump immediately, and uploads to S3 with KMS SSE.
- **Immutability:** Dedicated S3 bucket with **Bucket Versioning** and **S3 Object Lock** (30-day Governance/Compliance retention) so neither compromised app credentials nor ransomware can delete or overwrite backups.
- **IAM Separation:** Dedicated IAM user (`gasagency-db-backup-writer`) with **only** `s3:PutObject` on `arn:aws:s3:::<BACKUP_S3_BUCKET>/pg/*` (no `s3:DeleteObject`, no `s3:ListBucket`, no read access to production S3 photo bucket).
- **Retention Layout:**
  - `pg/daily/` — retained via S3 Lifecycle rule for **7 days** (after 30d Object Lock or bucket policy if Governance mode allows lifecycle)
  - `pg/weekly/` (Sundays) — retained **4 weeks**
  - `pg/monthly/` (1st of month) — retained **12 months**

---

## 2. One-Time AWS & Key Setup

1. **Create the S3 backup bucket with Object Lock enabled at creation time:**
   - Enable **Object Lock** (cannot be enabled after bucket creation).
   - Set default retention: **Compliance** or **Governance** mode for **30 days**.
   - Block all public access.

2. **Create least-privilege write-only IAM policy for backups:**
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject"],
         "Resource": "arn:aws:s3:::YOUR-DB-BACKUP-BUCKET/pg/*"
       }
     ]
   }
   ```

3. **Generate encryption key pair (store private key OFFLINE in a password manager, never on the VPS):**
   ```bash
   age-keygen -o gasagency-backup-age-key.txt
   # Put the "# public key: age1..." line into .env.production as AGE_RECIPIENT_PUBLIC_KEY
   ```

---

## 3. Schedule Nightly Backups & 26h Freshness Monitoring

The `db-backup` service in `docker-compose.yml` (under profile `ops` or always-on with crond) or host cron runs nightly at 02:15 UTC:

```cron
15 2 * * * docker compose --env-file /home/deploy/gasagency/.env.production -f /home/deploy/gasagency/docker-compose.yml --profile ops run --rm db-backup >> /var/log/gasagency-backup.log 2>&1
0 * * * * docker compose --env-file /home/deploy/gasagency/.env.production -f /home/deploy/gasagency/docker-compose.yml --profile ops run --rm --no-deps --entrypoint /usr/local/bin/check-backup-freshness.sh db-backup >> /var/log/gasagency-backup-check.log 2>&1
```

`deploy.sh` installs both entries (plus the 5-minute health/TLS monitor) automatically and idempotently; each is tagged with a `# gasagency-…` comment. The freshness check runs **inside** the backup image so it reads the same `db_backup_status` volume the backup writes its `last_success_epoch` marker to. A host-side script would look at `/var/lib/gasagency-backup` on the host, which is a different directory. Set `BACKUP_ALERT_WEBHOOK_URL` in `.env.production`.

If any backup is older than **26 hours**, `scripts/check-backup-freshness.sh` triggers `BACKUP_ALERT_WEBHOOK_URL` and exits non-zero.

---

## 4. Monthly Test Restore Procedure (Mandatory)

Using an **auditor/restore read-only IAM credential** on a non-production or staging Postgres instance (never overwrite production during verification):

```bash
export AGE_IDENTITY_FILE=/secure/offline/gasagency-backup-age-key.txt
export RESTORE_ADMIN_URL="postgresql://postgres:<pw>@localhost:5432/postgres"
export S3_OBJECT="s3://YOUR-DB-BACKUP-BUCKET/pg/daily/gasagency_20261205T021500Z.dump.age"

bash scripts/restore-db.sh --verify-only
```

Record the test restore date and row counts in the compliance log (target: `< 31 days` since last tested restore).

---

## 5. Emergency Production Restore

1. Put the app into maintenance mode (`MAINTENANCE_MODE=1` or stop `app` container).
2. Download and decrypt the target backup with `scripts/restore-db.sh --force`.
3. Re-apply least-privilege DB roles (`prisma/sql/db-roles.sql`) using the superuser URL:
   ```bash
   psql "$SUPERUSER_URL" -v migrator_pw=... -v app_pw=... -v readonly_pw=... -v db=gasagency -f prisma/sql/db-roles.sql
   ```
4. Re-run `deploy.sh` / start `app`, then verify `/api/health`.

