# Phase 7 Infrastructure & Operations Execution Runbook

**Audit Reference:** [SECURITY_AUDIT_2026-12-05.md](SECURITY_AUDIT_2026-12-05.md) — Phase 7

Repo/code changes for Phase 7 are complete. The remaining actions below require access to the production VPS, Postgres server, AWS/Google Cloud/Inngest consoles, and Google Play Console.

---

## 1. Secrets Rotation & Git History Purge (V2, V38, V41, V46)

1. **Rotate all credentials previously present in `.env.production.example` and `.env.example` (V38):**
   - `POSTGRES_PASSWORD`, `JWT_PRIVATE_KEY_BASE64` / `JWT_PUBLIC_KEY_BASE64` (bump `JWT_KEY_ID` to `v2`), `CRON_SECRET`, and `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`.
   - Plan an `ENCRYPTION_KEY` rotation carefully using a re-encryption script if an old key was used in production; do not overwrite `ENCRYPTION_KEY` without decrypting/re-encrypting existing PII and 2FA secrets first.
   - Add production `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` to `.env.production` (startup now fails closed in production if missing or if `INNGEST_DEV` is set — **V41**).
2. **Restrict Google Cloud & Firebase Keys (V46):**
   - **Google Maps Key:** Restrict by HTTP referrer (`https://gasagency.cicdprosystems.com/*`) and enable only the required Maps JavaScript/Places APIs.
   - **Firebase (`google-services.json`):** Restrict Android API key in Google Cloud Console to package `com.gasagency.app` + release SHA-1.
3. **Restrict AWS S3 IAM Keys (V27, V33):**
   - App photo IAM user: allow `s3:PutObject` and `s3:GetObject` strictly on `arn:aws:s3:::<AWS_S3_BACKUP_BUCKET>/agencies/*`.
   - Backup writer IAM user: allow **only** `s3:PutObject` on `arn:aws:s3:::<BACKUP_S3_BUCKET>/pg/*` (separate bucket with S3 Object Lock enabled for 30 days).
4. **Google Play Upload Key & Git History Purge (V2, owner decision):**
   - Request upload key reset in Google Play Console and retire `release-key.jks` / `gasagency-release.keystore`.
   - Purge `release-key.jks`, `gasagency-release.keystore`, `logs/gasagency_logs_2026072*.log`, and `logs/backup-before-clean-*.json` from git history using `git filter-repo --invert-paths`, force-push, and re-clone.

---

## 2. Database Roles, Encryption Backfills & Backups (V33)

1. **Back up the database BEFORE changing roles or encrypting rows** (see [DB_BACKUP_RESTORE_RUNBOOK.md](DB_BACKUP_RESTORE_RUNBOOK.md)).
2. **Apply least-privilege DB roles:**
   ```bash
   psql "$SUPERUSER_URL" \
     -v migrator_pw="<migrator_pw>" \
     -v app_pw="<app_pw>" \
     -v readonly_pw="<readonly_pw>" \
     -v db=gasagency \
     -f prisma/sql/db-roles.sql
   ```
   Update `.env.production`:
   - `DATABASE_URL` → `gas_app` via `pgbouncer:5432`
   - `PGBOUNCER_DATABASE_URL` → `gas_app` via `postgres:5432`
   - `MIGRATE_DATABASE_URL` → `gas_migrator` via `postgres:5432` (`deploy.sh` automatically uses this for `prisma migrate deploy`)
   - `BACKUP_DATABASE_URL` → `gas_readonly` via `postgres:5432`
3. **Run encryption backfills on production (once backed up):**
   ```bash
   npx tsx scripts/encrypt-2fa-secrets.ts --apply
   npx tsx scripts/encrypt-pii-fields.ts --apply
   ```
4. **Pin Docker image `@sha256:` digests on the VPS:**
   Pull verified images and record digests into `Dockerfile` and `.env.production` (`PGBOUNCER_IMAGE`, `POSTGRES_IMAGE`, `NGINX_IMAGE`).

---

## 3. VPS Host Hardening & Off-Host Log Shipping

1. Run on the VPS after confirming SSH key login works:
   ```bash
   sudo bash scripts/harden-vps.sh
   ```
   (Set `CLOUDFLARE_ONLY=1` if origin port 80/443 should accept traffic exclusively from Cloudflare WAF/DDoS IPs, and uncomment the `set_real_ip_from` block in [nginx/nginx.conf](../nginx/nginx.conf).)
2. **Off-host Docker/app log shipping:**
   Configure Docker's daemon log driver or a lightweight collector (e.g., Grafana Alloy / Vector / syslog forwarding `/app/logs` and `/var/lib/docker/containers`) to an off-host log destination so host compromise cannot erase forensic logs.

---

## 4. Android Release Rebuild (V32)

With `allowBackup="false"`, `usesCleartextTraffic="false"`, `@xml/network_security_config`, `@xml/data_extraction_rules`, and release `minifyEnabled true` / `shrinkResources true` active in `android/`:

```bash
cd android
./gradlew clean bundleRelease
```

Sign with the newly rotated Play upload key and upload the generated `.aab` to Google Play Console.

