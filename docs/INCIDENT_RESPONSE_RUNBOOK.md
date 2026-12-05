# Incident Response Runbook (One-Page Playbook)

**Audit Reference:** [SECURITY_AUDIT_2026-12-05.md](SECURITY_AUDIT_2026-12-05.md) — Phase 8, Item 3

When a real-time alert fires (`TOKEN_REUSE`, `CROSS_TENANT_ACCESS`, `LOGIN_FAILED_SPIKE`, `BACKUP_OVERDUE`) or a compromise is suspected, follow these steps in order.

---

## 1. Revoke All Active Sessions (`tokensValidAfter` + Refresh Tokens)

`src/lib/auth.ts` rejects every access token issued before `User.tokensValidAfter` and marks refresh tokens revoked.

- **Single user / single agency (System Admin UI or action):** call `emergencyRevokeAgencySessions(agencyId)`.
- **Platform-wide emergency revocation (CLI):**
  ```bash
  npx tsx scripts/incident-response.ts --revoke-all --apply
  ```
- **Single agency (CLI):**
  ```bash
  npx tsx scripts/incident-response.ts --revoke-agency=<AGENCY_ID> --apply
  ```

---

## 2. Rotate JWT RS256 Keys (`JWT_KEY_ID` Bump)

Rotating the RSA key pair immediately invalidates all signed JWTs across every node:

```bash
openssl genrsa -out private.pem 2048
openssl rsa -in private.pem -pubout -out public.pem
# Encode base64 -w 0 and update .env.production:
#   JWT_PRIVATE_KEY_BASE64=...
#   JWT_PUBLIC_KEY_BASE64=...
#   JWT_KEY_ID=v<NEXT_VERSION>   (e.g. v2 -> v3)
docker compose up -d --force-recreate app
```

---

## 3. Put Agencies Into Maintenance Mode

- **Single agency:** open `/system-admin/agencies/<id>` and set status to `SUSPENDED` (or run CLI):
  ```bash
  npx tsx scripts/incident-response.ts --suspend-agency=<AGENCY_ID> --apply
  ```
- **Platform-wide suspension (blocks all tenant login/dashboard access with `/maintenance`):**
  ```bash
  npx tsx scripts/incident-response.ts --suspend-all-active --apply
  ```
- **Full HTTP maintenance cutoff (stop `app`, keep Nginx serving 503):**
  ```bash
  docker compose stop app
  ```

---

## 4. Restore Database From Immutable Encrypted S3 Backup

1. Identify the last known-good backup in S3 (`pg/daily/`, `pg/weekly/`, or `pg/monthly/`).
2. Retrieve the offline `age` private key (`AGE_IDENTITY_FILE`).
3. Verify the snapshot in a scratch DB first, then restore:
   ```bash
   export AGE_IDENTITY_FILE=/secure/offline/gasagency-backup-age-key.txt
   export S3_OBJECT="s3://<BACKUP_S3_BUCKET>/pg/daily/gasagency_<TS>.dump.age"
   export RESTORE_ADMIN_URL="postgresql://postgres:<pw>@localhost:5432/postgres"
   bash scripts/restore-db.sh --verify-only

   export TARGET_DATABASE_URL="$MIGRATE_DATABASE_URL"
   bash scripts/restore-db.sh --force
   ```
4. Re-apply `prisma/sql/db-roles.sql` and run health check (`/api/health`).

---

## 5. Notify Affected Agencies

After containment and verification:

```bash
npx tsx scripts/incident-response.ts --notify-agencies \
  --subject="GasAgency Security & Session Reset Notice" \
  --message="We detected unusual activity and reset active sessions as a precaution. Please sign in again and review your active devices." \
  --apply
```

Preserve all `AuditLog` entries (`audit.row_change` + `/app/logs` + off-host syslog) for root-cause review.

