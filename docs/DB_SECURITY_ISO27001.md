# Database Security: ISO/IEC 27001:2022 Control Mapping

**Scope:** the production PostgreSQL 16 database, PgBouncer, the migration job and the backup job.
**Last reviewed:** 2026-12-06.
**Related documents:** [SECURITY_AUDIT_2026-12-05.md](SECURITY_AUDIT_2026-12-05.md), [DB_ENCRYPTION_PLAN.md](DB_ENCRYPTION_PLAN.md), [KEY_MANAGEMENT_RUNBOOK.md](KEY_MANAGEMENT_RUNBOOK.md), [DB_BACKUP_RESTORE_RUNBOOK.md](DB_BACKUP_RESTORE_RUNBOOK.md), [prisma/sql/db-roles.sql](../prisma/sql/db-roles.sql).

This document maps each database control to its ISO/IEC 27001:2022 Annex A clause, says where the control is implemented, and gives the check that proves it.

Most controls are verified by the database itself. Run this query as `gas_readonly` or as a superuser:

```sql
SELECT * FROM audit.security_posture();
```

It returns one row per control (`DB-01`…`DB-23`) with `PASS`, `WARN`, `FAIL` or `SKIP`.

The same check runs automatically:
- hourly, from cron (`scripts/db-security-check.sh`, log `/var/log/gasagency-db-security.log`)
- after every deploy

A `FAIL` sends an alert to `BACKUP_ALERT_WEBHOOK_URL`.

ISO 27001 certifies an organisation's whole management system, not a database. This document covers the technical database controls that an auditor will sample. The organisational controls also need owners and records: the risk register, access reviews, the supplier list and incident handling.

## 1. Control map

| Check | ISO 27001:2022 Annex A | Control | Implemented in |
|---|---|---|---|
| DB-01 | A.8.2 Privileged access rights | Three least-privilege roles:<br>• `gas_app` (DML only)<br>• `gas_migrator` (DDL, owns the schema)<br>• `gas_readonly` (backups, checks)<br>None has SUPERUSER, CREATEROLE, CREATEDB, BYPASSRLS or REPLICATION. Each has a connection limit. | `db-roles.sql` |
| DB-02 | A.8.2 | The app never connects as a superuser. | `.env.production` (`DATABASE_URL` → `gas_app`) |
| DB-03 | A.5.18 Access rights | Inventory of login roles. Any unexpected account, or more than one superuser login, is flagged. | posture check |
| DB-04 | A.8.3 Information access restriction | `gas_app` has no access to:<br>• object creation<br>• temp tables<br>• the audit schema<br>• `_prisma_migrations`<br>The PUBLIC role has no CREATE or TEMP. | `db-roles.sql` |
| DB-05 | A.8.3, A.8.4 Segregation of duties | Runtime roles own no objects, so they cannot drop triggers, constraints or the audit guard. | `db-roles.sql` (ownership moved to `gas_migrator`) |
| DB-06 | A.5.17 Authentication information | SCRAM-SHA-256 hashes everywhere, with no MD5 hashes stored. `pg_hba.conf` allows only `scram-sha-256` (no `trust`, `md5` or `password`). PgBouncer uses `AUTH_TYPE=scram-sha-256`. | `postgresql.conf`, `pg_hba.conf`, `docker-compose.yml` |
| (hba) | A.8.20 Network security, A.8.22 Segregation of networks | Postgres sits on an internal-only Docker network and is not published to the host. `pg_hba.conf` accepts TCP only from that network (`samenet`) and rejects everything else, including replication. | `pg_hba.conf`, `docker-compose.yml` |
| DB-07 | A.8.15 Logging | The following are logged, with user, database and client on each line (UTC):<br>• connections and disconnections<br>• all DDL and role or privilege changes (`log_statement=ddl`)<br>• every failing statement, including permission denials<br>PgBouncer logs logins. | `postgresql.conf`, `docker-compose.yml` |
| DB-08 | A.8.6 Capacity management | Timeouts:<br>• idle-in-transaction: 5 min on the server, 60 s for `gas_app`<br>• `statement_timeout` 120 s and `lock_timeout` 30 s for `gas_app`<br>• PgBouncer drops idle transactions after 120 s | `postgresql.conf`, `db-roles.sql` |
| DB-09 | A.8.15 Logging | Every UPDATE and DELETE on the 40 financial, permission, API/branch and master-data tables is copied into `audit.row_change`: old row, diff, DB user and app user. Secrets (`password`, `twoFactorSecret`, `portalToken`, `whatsappApiKey`, `verificationCodeHash`, etc.) are excluded. The table is append-only, and TRUNCATE is blocked. | migrations `20261204130000`, `20261206100000`, `20261206120000` |
| DB-10 | A.5.28 Collection of evidence, A.8.15 | The audit trail is a SHA-256 hash chain, sealed hourly. Verification detects:<br>• an edited row<br>• a deleted row<br>• a truncated tail<br>• a chain rewritten from scratch (via the external anchor; see §3) | migration `20261206100000`, `scripts/db-security-check.sh` |
| DB-11 | A.8.3 | Database triggers on 47 tables make cross-agency references impossible. Tenant scoping of *reads* is enforced in the app (see §4). | migration `20261204130000` |
| DB-12 | A.8.24 Use of cryptography | Encryption in transit: Postgres has `ssl=on` with TLS 1.3 minimum, and `pg_hba.conf` accepts only `hostssl` (plaintext TCP is rejected). PgBouncer requires TLS from clients and verifies Postgres's certificate (`verify-full`). The app, backup and migration jobs verify the server against a private CA. FAIL if TLS is off or any TCP session is unencrypted (`pg_stat_ssl`). | `postgresql.conf`, `pg_hba.conf`, `docker-compose.yml`, `scripts/generate-db-certs.sh`, `src/lib/prisma.ts` |
| DB-13 | A.8.8 Management of technical vulnerabilities | The server runs a supported PostgreSQL major version. Images are pinned by digest and updated by Dependabot. | `docker-compose.yml`, `.github/dependabot.yml` |
| DB-14 | A.8.9 Configuration management | No extension that reaches outside the database: `dblink`, `*_fdw`, untrusted PLs, `adminpack`. | posture check |
| DB-15 | A.8.9 | Every SECURITY DEFINER function pins `search_path` and cannot be executed by PUBLIC. Every role pins `search_path`. | migrations, `db-roles.sql` |
| DB-16 | A.8.24, A.8.11 Data masking | Multi-level field encryption: every Level 3–5 column (customer contact details, staff phone, Aadhaar, PAN, bank details, 2FA secrets, WhatsApp key) holds `v2:` AES-256-GCM ciphertext under per-agency keys. 13 `*_encrypted_chk` constraints make the database reject plaintext. PINs are bcrypt over a peppered HMAC; refresh tokens are HMAC-SHA256. WARN if the constraints are missing. | `src/lib/server/crypto/`, `scripts/encrypt-backfill-v2.ts`, `scripts/enforce-encryption-constraints.sql` |
| DB-17 | A.8.5 Secure authentication | Customer portal tokens are 128-bit random values generated by Postgres, with the format enforced by a CHECK constraint. | migration `20261205140000` |
| DB-18 | A.8.9 Configuration & data integrity | All `CHECK` constraints in schema `public` are validated (`NOT VALID` = 0). | migration `20261206120000`, `db-integrity-report.mjs` |
| DB-19 | A.8.15 Protection of log information | `gas_app` has append-only (`SELECT`/`INSERT`) privileges on `public."AuditLog"` (no `UPDATE`, `DELETE`, `TRUNCATE`). | `db-roles.sql`, migration `20261206120000` |
| DB-20 | A.8.6 Capacity management | All three service roles (`gas_app`, `gas_migrator`, `gas_readonly`) enforce bounded `CONNECTION LIMIT` values and `lock_timeout` is set for `gas_app`. | `db-roles.sql`, migration `20261206120000` |
| DB-21 | A.8.24 Use of cryptography (key management) | Key hierarchy is intact: agency, secrets-inner and index keys are wrapped by a KMS or local root key; data keys are wrapped by the agency key; no live key lacks key material; the tenant-binding and key-guard triggers are enabled. WARN when a key is over a year old or roots are mixed. | migration `20261206120000_multilevel_encryption`, `scripts/key-ops.ts` |
| DB-22 | A.8.11 Data masking, A.8.15 | Level 4 fields are masked by default. Every reveal is ADMIN-only, rate-limited to 20 per hour and written to `AuditLog` (`PII_REVEAL`). WARN when a user exceeds 40 reveals in 24 h. | `src/app/actions/pii.ts` |
| DB-23 | A.8.13 Information backup | Continuous WAL archiving to the encrypted pgBackRest repository works. FAIL when archiving is failing; WARN while it is off. | `Dockerfile.postgres`, `scripts/pgbackrest.sh` |
| (backup) | A.8.13 Information backup | Encrypted (age) nightly `pg_dump` by `gas_readonly` to S3 with Object Lock. Plus pgBackRest (AES-256 repository, point-in-time recovery, SSE-KMS bucket). A freshness alert fires after 26 h. A restore drill runs monthly and verifies counts, the audit chain and that PII is still ciphertext. | `scripts/backup-db.sh`, `scripts/pgbackrest.sh`, `scripts/restore-drill.sh`, `ops/s3-backup-bucket-policy.json` |
| (change) | A.8.32 Change management | Schema changes go only through reviewed Prisma migrations, run by the `migrate` job as `gas_migrator`. The app role cannot run DDL. | `docker-compose.yml` (`migrate`), `deploy.sh` |
| (delete) | A.8.10 Information deletion | Audit rows are never deleted: financial records are kept for at least 8 years (Companies Act s.128, GST Act s.36). Backups expire through the S3 lifecycle rules. | runbook |

## 2. What each component enforces

- **PostgreSQL** ([postgres/postgresql.conf](../postgres/postgresql.conf), [postgres/pg_hba.conf](../postgres/pg_hba.conf)):
  - SCRAM-only authentication from the internal network
  - DDL and error logging
  - session timeouts
  - `listen_addresses='*'`, which the custom config needs so that PgBouncer can reach the server at all. Before this change the server listened on localhost only.
- **PgBouncer:** SCRAM from the app, login logging, idle-transaction cutoff.
- **Roles** ([prisma/sql/db-roles.sql](../prisma/sql/db-roles.sql)):
  - privileges, ownership and connection limits
  - per-role timeouts and `search_path`
  - grants for the audit chain functions
- **Audit schema:**
  - `audit.row_change`: the trail
  - `audit.chain_head`: the head, which only moves forward
  - functions `audit.seal_chain()`, `audit.verify_chain()` and `audit.security_posture()`
- **Migrations:** the `migrate` compose service is built from the Dockerfile's `migrator` stage, so the Prisma CLI is pinned by the lockfile. It joins the internal network and refuses to run without `MIGRATE_DATABASE_URL`.

## 3. How the hash chain works

1. A trigger inserts each audit row *unsealed*. Unsealed rows are still immutable: the guard trigger rejects any change except filling in the three chain columns once. Rows cannot be inserted pre-sealed.
2. `audit.seal_chain()` runs hourly and on every deploy. It numbers unsealed rows in order (`seq`) and sets:

   `row_hash = sha256(prev_hash ‖ canonical JSON of the row)`

   It then moves `audit.chain_head` forward. Sealing happens off the write path, so audited writes never wait on a global lock.
3. `audit.verify_chain()` recomputes the whole chain. It reports the first broken link, a sequence gap, or a head that no longer matches the last row.
4. **External anchor:**
   - Each hourly run writes the head (`seq hash`) to `audit_chain_anchor` in the backup status volume, outside the database.
   - It also prints the head to the host log as an `AUDIT_CHAIN_HEAD` line.
   - The next run checks that the anchored row still has that hash. Even a superuser who rebuilds a self-consistent chain cannot reproduce the old anchor.

   For stronger evidence, copy the `AUDIT_CHAIN_HEAD` log lines off the server, for example to the log shipper or to email.

Tamper detection is covered by tests in `tests/db-constraints.test.ts`: an altered row, a deleted row and deleted newest rows.

## 4. Accepted risks and open items

| Item | Status | Condition / plan |
|---|---|---|
| TLS (DB-12) | Implemented | Certificates come from a private CA (`scripts/generate-db-certs.sh`, run by `deploy.sh`). Keep the CA key offline and renew the server certificate within 397 days. The monitor alerts 21 days before expiry. |
| Row-level security (DB-11, `WARN`) | Planned | Writes are tenant-checked in the database. Reads are scoped by `agencyId` in every query and enforced by the server-side guard (`src/lib/server/guard.ts`, 300 actions checked in CI). Full RLS needs the 169 files that use the global Prisma client to move to a request-scoped client. This is tracked in the audit doc. |
| pgaudit (statement-level read auditing) | Not deployed | The Alpine image has no pgaudit. Reads of PII are audited in the app (`AuditLog`). If session-level read auditing becomes a requirement, use an image with pgaudit, for example a Debian-based postgres:16 with `postgresql-16-pgaudit`. |
| Encryption at rest for the data volume | Implemented (opt-in, needs a maintenance window) | Postgres has no TDE. `scripts/setup-luks-volume.sh` moves Docker's data root onto a LUKS2 volume (AES-256-XTS). The monitor alerts when `REQUIRE_LUKS=1` and the data root is not on a crypt device. Level 3–5 columns and all backups are encrypted independently. |
| Secrets in one `.env.production` | Open | Every container receives every secret, so the app also sees the backup S3 key and the migrator password. Split into per-service env files (`app.env`, `backup.env`, `migrate.env`) when convenient. |
| Credential rotation | Procedure | Rotate the three role passwords every 90 days and whenever staff leave:<br>1. `ALTER ROLE … PASSWORD`<br>2. update `.env.production`<br>3. `docker compose up -d` |

## 5. Deploying these controls (in order)

1. Make sure the three role passwords contain no `:` or `@`, because PgBouncer's URL parser splits on them. Use 32+ random alphanumeric characters.
2. Deploy. `deploy.sh` builds and runs the `migrate` job, which applies migration `20261206100000` and seals the existing audit rows.
3. Re-run [prisma/sql/db-roles.sql](../prisma/sql/db-roles.sql) as the superuser. It is idempotent and adds:
   - the new limits and timeouts
   - `pg_read_all_settings` for `gas_readonly`
   - the chain function grants

   Command:
   ```sh
   docker compose exec -T postgres psql -U "$POSTGRES_USER" -d gasagency \
     -v migrator_pw=... -v app_pw=... -v readonly_pw=... -v db=gasagency \
     -f - < prisma/sql/db-roles.sql
   ```
4. Restart Postgres and PgBouncer to load `pg_hba.conf`, the logging settings and SCRAM in PgBouncer:

   `docker compose up -d --force-recreate postgres pgbouncer app`

   PgBouncer only writes its config on first start, so it must be **recreated**, not just restarted.
5. Re-hash any password still stored as MD5: if DB-06 reports one, run `ALTER ROLE … PASSWORD` again.
6. Encrypt all Level 3–5 data and enforce it (DB-16, DB-21). Follow [KEY_MANAGEMENT_RUNBOOK.md](KEY_MANAGEMENT_RUNBOOK.md) §2–§4: set and escrow the keys, run `scripts/encrypt-backfill-v2.ts --apply`, then `scripts/enforce-encryption-constraints.sql`.
7. Read the posture report:

   `docker compose --profile ops run --rm --no-deps --entrypoint /usr/local/bin/db-security-check.sh db-backup`

   Every row should be `PASS`, except the `WARN` accepted in §4 (DB-11), and DB-23 until pgBackRest is set up (runbook §7.2).

## 6. Evidence for an auditor

| Evidence | Where to find it |
|---|---|
| Control design | this document |
| Control operation | `/var/log/gasagency-db-security.log`: the hourly posture report and chain heads |
| DDL and role changes | Postgres logs (`docker compose logs postgres`) |
| Data changes | `audit.row_change` and `SELECT * FROM audit.verify_chain()` |
| Backups | `/var/log/gasagency-backup.log`, S3 Object Lock settings, restore-test records |
| Change history | git history of `prisma/migrations/` |
