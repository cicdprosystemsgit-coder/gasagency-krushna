# Database and Backup Encryption Plan

**Goal:** every piece of GasAgency data is encrypted at all times: on disk, on the network and in backups. Sensitive data gets further levels of encryption inside the database, under per-agency keys. Keys are managed in a multi-level hierarchy, so that losing a server, a disk, a backup, a database dump or any single key does not expose data.

**Status:** implemented in code on 2026-12-06 (phases A–G). Production rollout follows [KEY_MANAGEMENT_RUNBOOK.md](KEY_MANAGEMENT_RUNBOOK.md); see §11 for what is done, the decisions taken, and what still needs the server.
**Related documents:** [DB_SECURITY_ISO27001.md](DB_SECURITY_ISO27001.md) (controls DB-12, DB-16, DB-21–DB-23), [DB_BACKUP_RESTORE_RUNBOOK.md](DB_BACKUP_RESTORE_RUNBOOK.md).
**Standards:** ISO/IEC 27001:2022 A.8.24 (cryptography), A.8.13 (backup), A.8.11 (masking); India DPDP Act 2023 (reasonable security safeguards for personal data).

---

## 1. Encryption vs hashing (bcrypt)

These are two different tools, and the plan uses each where it fits.

| | Encryption (AES-256-GCM, TLS, age) | Hashing (bcrypt, HMAC-SHA256) |
|---|---|---|
| Reversible? | Yes, with the key. | No: it is one-way. |
| Used for | Data the app must read back: Aadhaar, PAN, bank details, phone numbers, backups, network traffic. | Data the app only needs to *check*: passwords, PINs, tokens, OTPs. |
| If the database leaks | The data is safe while the key is safe. | The data cannot be recovered. Weak inputs (a 6-digit PIN) can still be guessed offline. |

**bcrypt cannot be used to "encrypt the data":** a bcrypt hash can never be turned back into the original value. Passwords must be hashed. Everything the app needs to display must be encrypted.

---

## 2. Where things stand today

| Layer | Today | Gap |
|---|---|---|
| Disk (data at rest) | Postgres data sits in a plain Docker volume on the VPS disk. | **Not encrypted** unless the hosting provider encrypts the disk. Covers *all* tables, indexes, WAL and temp files. |
| Network (data in transit) | Browser → nginx: TLS 1.2/1.3. App → PgBouncer → Postgres: **plaintext** on the internal Docker network. | DB-12 is an accepted risk, so this traffic is unencrypted. |
| Sensitive fields | AES-256-GCM (`src/lib/encryption.ts`) for Aadhaar, PAN, bank account, IFSC, TOTP secret, WhatsApp key. | Problems:<br>• one key and no key ID, so the key can't be rotated<br>• no binding of ciphertext to its row, so a value can be copied to another row<br>• `encryptIfConfigured` **silently stores plaintext** when `ENCRYPTION_KEY` is missing<br>• customer phone, address and email are plaintext |
| Hashes | Passwords: bcrypt cost 12. PINs: bcrypt cost 10. Refresh tokens: bcrypt cost 10. OTPs: HMAC-SHA256. | A 4–6 digit PIN has at most 1 million values, so a leaked PIN hash is cracked offline in minutes whatever the bcrypt cost. It needs a server-side secret (pepper). |
| Backups | Nightly `pg_dump`, encrypted with age (public key), uploaded to S3 with Object Lock. | Gaps:<br>• no S3-side KMS encryption or bucket policy that enforces encryption and TLS<br>• no point-in-time recovery (up to 24 h of data loss)<br>• no written escrow for the age private key and `ENCRYPTION_KEY` |
| Keys | `ENCRYPTION_KEY` and JWT keys sit in `.env.production` on the server. | The key lives next to the data it protects. There is no KMS, no rotation, no access log. |

---

## 3. Target design: multi-level encryption

"Multi-level" here means three things:

1. **Layers.** Every byte passes through several independent encryption layers: disk, network, field, backup. Breaking one layer still leaves the data encrypted by the others.
2. **Sensitivity levels.** The more sensitive the data, the more encryption it gets. Each level adds to everything below it (§4).
3. **A key hierarchy.** Keys are encrypted by keys above them, up to a master key that never leaves the key management service (KMS). Each level can be rotated, isolated per agency, or destroyed on its own (§5).

### 3.1 The layers

```
 Browser ──TLS 1.3──▶ nginx ──▶ app ──TLS──▶ PgBouncer ──TLS──▶ Postgres ──▶ LUKS-encrypted disk
                                 │                                  │
                field-level AES-256-GCM, per agency       pg_dump / WAL ──age──▶ SSE-KMS ──▶ S3 (Object Lock)
                (keys unwrapped from KMS, in memory only)
```

| Layer | Protects against | Covers |
|---|---|---|
| E1 Disk encryption (LUKS2 AES-XTS-512) | Stolen or reused disk, provider snapshot leak, a decommissioned server | 100% of data on disk: tables, indexes, WAL, temp files, logs |
| E2 Transport encryption (TLS 1.3) | Sniffing on the host or Docker network, a future separate DB host | All traffic, browser to disk |
| E3 Field encryption (AES-256-GCM, per-agency keys) | DB dump, SQL-injection read, a rogue DB admin, a leaked backup *and* a leaked disk | Levels 3–5 (§4) |
| E4 Double encryption | Theft of a single data key or a single KMS key policy | Level 5 secrets only |
| E5 One-way hashing (bcrypt + pepper, HMAC) | Leaked hashes | Level 6 (verify-only values) |
| E6 Backup encryption (age, plus SSE-KMS, plus TLS) | Leaked bucket, backup file or WAL archive | Every dump and WAL segment. Field-encrypted values stay encrypted *inside* the backup too. |

### 3.2 Why not field-encrypt every column

Postgres can't search, sort, total, join or enforce uniqueness on field-encrypted values. Field-encrypting amounts, quantities, dates, names and foreign keys would break:
- every report, ledger total and daily closing
- tenant checks and audit diffs

E1, E2 and E6 already encrypt *every* byte at rest, in transit and in backup. Field-level encryption is added on top, level by level, for data whose exposure causes direct harm. This is the standard enterprise design used by banks and SaaS platforms.

---

## 4. Sensitivity levels (what each piece of data gets)

Every level includes all the protection of the levels above it in the table, plus its own.

| Level | Name | Fields | Encryption (cumulative) | Who sees the plaintext |
|---|---|---|---|---|
| **1** | Internal | IDs, dates, statuses, settings, product catalogue | E1 disk + E2 TLS + E6 backup | Any authorised user of the agency |
| **2** | Confidential: business | Amounts, salaries, stock, ledgers, GST numbers, customer names | Level 1 + DB access control (least-privilege roles, tenant triggers) + tamper-evident audit trail | Users with the RBAC permission for that screen |
| **3** | Confidential: personal (new) | `Customer.phone`, `address`, `email`, `contactPerson`; `User.phone`, `address` | Level 2 + **E3 field encryption with the agency's `contact` key** + a blind index for exact lookup | Users who can open the customer or employee record |
| **4** | Restricted: identity and financial | `User.aadhaarNo`, `panNo`, `bankAccountNo`, `ifscCode`; `PersonalAccount.accountNo`, `ifscCode` | Level 3 + a **separate `restricted` key per agency** + **masked by default** (`XXXX-XXXX-1234`). The full value only comes from an audited **reveal** action. | Only roles holding `pii:reveal` (default: ADMIN). Every reveal is logged with user, reason and time, and is rate-limited. |
| **5** | Secret (machine-use only) | `User.twoFactorSecret`, `Agency.whatsappApiKey`, webhook signing secrets, future payment-gateway keys | Level 4 + **E4 double encryption**: an inner layer under a key from a *separate* KMS master key (`gasagency-secrets`) with its own IAM policy, then the outer agency `secrets` key | Nobody in the UI. Only the code path that uses the secret (TOTP check, WhatsApp send) decrypts it, in memory, for that one call. |
| **6** | Verify-only | `User.password`, `loginPin`, refresh tokens, API keys, signup OTPs, 2FA backup codes | **E5 one-way hashing**: never encrypted, never decryptable.<br>• passwords: bcrypt cost 12<br>• PINs: bcrypt(HMAC-pepper)<br>• tokens and OTPs: HMAC-SHA256 | Nobody, ever. They can only be checked. |

Customer **name** stays at Level 2: staff search and sort by it in 17+ places. Name on its own is low risk once phone and address are at Level 3.

---

## 5. Key hierarchy (multi-level keys)

```
 K0  Root master keys      AWS KMS, HSM-backed (FIPS 140-3), never leave KMS
     ├─ gasagency-data      wraps every agency key
     ├─ gasagency-secrets   inner layer of Level 5 (separate IAM policy)
     ├─ gasagency-index     derives blind-index keys
     └─ gasagency-backup    pgBackRest repository passphrase
          │ wraps
 K1  Agency key             one per agency, stored wrapped in the TenantKey table
          │ wraps
 K2  Data keys (DEK)        per agency × class (contact | restricted | secrets) × version
          │ encrypts
 K3  Field values           v2:<agencyId>.<class>.<ver>:<iv>:<tag>:<ciphertext>
                            AAD = gasagency:v2|class|field|agencyId
```

What this hierarchy gives the platform:

- **Cryptographic tenant isolation.** Each agency's personal data is encrypted under its own keys. A bug or leak that exposes one agency's data key exposes nothing of any other agency. This sits on top of the existing tenant checks in the app and the database.
- **Crypto-shredding.** When an agency leaves, or a person's data must be erased (DPDP Act right to erasure), destroying the agency key (K1) makes all of its Level 3–5 data unreadable everywhere at once. That includes immutable S3 backups, which Object Lock prevents from being deleted.
- **Cheap rotation at each level:**
  - Rotating K0 re-wraps only the small K1 keys.
  - Rotating K1 re-wraps only the data keys.
  - Only a K2 rotation re-encrypts rows, and only for that agency and class.
- **Least privilege for keys:**
  - The app server's IAM role may `Decrypt` with `gasagency-data` and `gasagency-secrets`, but can't delete, disable or change keys.
  - Key administration uses a separate admin role with MFA.
  - Every use is logged in CloudTrail.
- **Ciphertext binding.** The key ID inside every value names the agency. The database checks that it matches the row's `agencyId` (§9). A value copied to another agency or another column fails to decrypt (AAD) and fails the check. A value copied between two rows of the same agency and column is not detected: row ids are not known for bulk writes (`createMany`/`updateMany`), so AAD binds to field and tenant, not row.

**Runtime:**
- The app unwraps an agency's data keys on first use and caches them in memory: LRU cache, 1-hour TTL, buffers zeroed on eviction. That is at most one KMS call per agency per hour.
- Plain keys never touch disk, logs, error messages or the database.

**`TenantKey` table** (new, holds wrapped keys only):

`id, agencyId, class, version, wrappedKey, kmsKeyArn, status (active|retired|destroyed), createdAt, retiredAt, destroyedAt`

A row marked `destroyed` has its `wrappedKey` overwritten. Destroying a key requires **two-person approval** and a **30-day delay**, because it cannot be undone.

---

## 6. Implementation phases

### Phase A: quick fixes (1–2 days, no downtime)

1. **Fail closed:**
   - In production, `encryptIfConfigured` must throw when `ENCRYPTION_KEY` is missing instead of storing plaintext.
   - Add `ENCRYPTION_KEY` to the startup config check in `src/instrumentation.ts`.
2. **PIN pepper:**
   - Store `bcrypt(HMAC-SHA256(PIN_PEPPER, pin), 12)`.
   - Existing PIN hashes are upgraded on the next successful login: verify old, re-hash new, mark with `pinHashVersion`.
   - `PIN_PEPPER` comes from KMS (Phase C) or, until then, `.env.production`.
3. **Refresh tokens:** replace bcrypt with HMAC-SHA256. A 256-bit random token does not need a slow hash, and HMAC makes lookups indexable and cheaper (no CPU DoS).
4. **Backup bucket policy:**
   - default encryption SSE-KMS
   - deny `PutObject` without `aws:SecureTransport`
   - deny unencrypted uploads
   - deny `DeleteObject` for everyone except the root break-glass account
5. **Key escrow** (written procedure): the age private key and `ENCRYPTION_KEY` are stored **offline in two places**, for example:
   - the owner's password manager
   - a sealed envelope or USB in a safe

   Neither is ever stored on the server. **Losing these keys means losing all backups permanently.**

   After Phase C, the master keys live in KMS. They cannot be exported, and they are protected by KMS durability, deletion protection and the 30-day deletion delay. Offline escrow is then needed only for:
   - the age backup key
   - the legacy v1 `ENCRYPTION_KEY`, until the backfill reports 0 v1 values
   - the break-glass KMS admin credentials

### Phase B: encryption in transit (2–3 days, ~5 min restart)

1. Create a private CA (`openssl` or `step-ca`), kept offline. Issue server certificates for `postgres` and `pgbouncer` with 1-year validity and a renewal reminder in the monitor cron.
2. **Postgres:**
   - `ssl = on`, `ssl_min_protocol_version = 'TLSv1.3'`, certificates mounted read-only
   - in `pg_hba.conf`: `hostssl … scram-sha-256`, and `hostnossl all all all reject`
3. **PgBouncer:**
   - `SERVER_TLS_SSLMODE=verify-full` with the CA file
   - `CLIENT_TLS_SSLMODE=require` with its own certificate
4. **Connection URLs:** add `sslmode=verify-full&sslrootcert=/run/secrets/db-ca.crt` to `DATABASE_URL`, `MIGRATE_DATABASE_URL` and `BACKUP_DATABASE_URL`.
5. **Posture check DB-12:**
   - `PASS` only when `ssl = on` *and* every row in `pg_stat_ssl` for client backends has `ssl = true`
   - `FAIL` on any plaintext connection
   - This removes the accepted risk.

### Phase C: key management (3–5 days)

Move keys off the server's `.env` file into a key management service.

| Option | Cost | Notes |
|---|---|---|
| **AWS KMS (recommended)** | ~$1/key/month plus requests | AWS is already used for S3 backups. It gives:<br>• access logs (CloudTrail)<br>• automatic yearly key rotation<br>• IAM limits on who can decrypt |
| HashiCorp Vault | Self-hosted | More control, but one more service to run and secure. |
| File-mounted Docker secrets | Free | Better than `.env` (not in every container's environment), but no audit log and no rotation. This is the minimum. |

**Build the multi-level key hierarchy (§5):**
1. Create the four root master keys (K0) in KMS:
   - `gasagency-data`
   - `gasagency-secrets`
   - `gasagency-index`
   - `gasagency-backup`

   Turn on automatic yearly rotation and a 30-day deletion waiting period for each.
2. Set the IAM policies:
   - The app role may only `Decrypt` and `GenerateDataKey` on `-data`, `-secrets` and `-index`.
   - The backup role may only use `-backup`.
   - A separate MFA-protected admin role manages the keys.
   - No role can do both.
3. Add the `TenantKey` table and `src/lib/server/keyring.ts`. The keyring:
   - creates an agency key (K1) on agency signup, and data keys (K2) for `contact`, `restricted` and `secrets`
   - stores all of them wrapped
   - unwraps on first use, with an in-memory LRU cache and 1-hour TTL
   - exposes `getDataKey(agencyId, class)` only to the encryption layer
4. Backfill: create keys for every existing agency.
5. Blind-index keys are derived per agency with HKDF from the `gasagency-index` key, so the same phone number gives different index values in different agencies.
6. `PIN_PEPPER`, the JWT signing keys and the cookie-signing secret move from `.env.production` into KMS-wrapped secrets as well.

### Phase D: multi-level field encryption (2–3 weeks)

1. **New ciphertext format:**

   `v2:<agencyId>.<class>.<version>:<iv>:<tag>:<ciphertext>` (base64url)

   - The key ID names the agency data key that encrypted the value. This makes rotation possible per agency and per class, and lets the database check tenant binding.
   - **AAD** (authenticated data) = `gasagency:v2|<class>|<field>|<agencyId>`. A ciphertext copied to another column or agency fails to decrypt. (Row binding was dropped: bulk writes do not know row ids.)
   - Existing v1 values (`iv:tag:ct`) still decrypt. They are re-encrypted to v2 by a backfill script.
2. **Blind index** for encrypted fields that must still be looked up, for example a customer's phone:
   - Add `phoneIdx = HMAC-SHA256(INDEX_KEY, normalisedPhone)` with an index on `(agencyId, phoneIdx)`.
   - Exact-match search ("find customer by phone") keeps working.
   - *Partial* phone search (`contains "98765"`) no longer works. Replace it with a search on name, customer code or a `phoneLast4` blind index. This affects about 8 query sites.
3. **Prisma client extension** (`$extends`): it encrypts on write and decrypts on read for the listed fields, so no feature code changes and no field can be missed. Replaces the scattered `encryptIfConfigured` / `decryptField` calls (14 sites).
4. **Backfill script:** batches of 500, idempotent, resumable, dry-run by default. It encrypts Customer and User contact fields and re-encrypts v1 to v2.
5. **Level 4 (masking and reveal):**
   - Restricted fields come back from the Prisma extension **masked** (`XXXX-XXXX-1234`, `ABCXX1234X`) unless the call is made through `revealField(recordId, field, reason)`.
   - That server action requires the `pii:reveal` permission. It writes an `AuditLog` entry (who, what, why, when) and is rate-limited, for example 20 reveals per hour per user.
   - Exports and reports always use the masked value.
6. **Level 5 (double encryption):**
   1. Encrypt the secret with a data key from the separate `gasagency-secrets` master key (inner layer).
   2. Encrypt the result with the agency's `secrets` key (outer layer).
   3. Decrypt only inside the function that uses the secret (`verifyTotp`, `sendWhatsApp`). There is no read path to the UI.
7. **Database guard:**
   - Added after the backfill: CHECK constraints that every Level 3–5 column matches `^v2:`, so plaintext can never be written again, even by a manual SQL edit.
   - A trigger checks that the agency in the value's key ID equals the row's `agencyId`.
8. **Crypto-shredding procedure:** `scripts/shred-agency-keys.ts`
   - Requires two approvals. Approvals are recorded and the 30-day delay is enforced.
   - Overwrites the agency's wrapped keys, marks them `destroyed`, and logs to `AuditLog` and CloudTrail.
   - Afterwards, a check confirms that a sample of the agency's fields no longer decrypts.
9. **Posture check DB-16:** extended to every Level 3–5 field. It `FAIL`s on any value not in v2 format, or on one whose key ID belongs to a different agency.

### Phase E: disk encryption at rest (½ day, ~30 min planned downtime)

1. Attach a new block volume. Set it up with LUKS2 (`cryptsetup luksFormat --type luks2 --cipher aes-xts-plain64 --key-size 512`).
2. Choose how the disk unlocks at boot. This is a decision for you:
   - **Manual passphrase** through the provider's console after each reboot. Most secure, but needs a person after every reboot.
   - **Clevis + TPM2** (if the VPS offers a vTPM). Automatic, and the key is bound to this machine.
   - **Keyfile fetched from KMS at boot** by a systemd unit. Automatic and logged; the server's IAM role can be revoked to "brick" a stolen disk.
3. Migrate:
   - stop the stack
   - `rsync` the Docker data directory to the encrypted volume
   - point Docker's `data-root` at it
   - start the stack, verify, then wipe the old volume
4. Also turn on the hosting provider's volume encryption where available (defence in depth).
5. **Monitor check:** `lsblk -o NAME,TYPE` must show `crypt` under Docker's data root. It alerts otherwise (added to `scripts/monitor-health-and-tls.sh`).

**Alternative (later):** true database-level TDE through *Percona Distribution for PostgreSQL 17 with `pg_tde`*. It encrypts tables and WAL inside Postgres with keys in Vault or KMS. It requires moving to PostgreSQL 17 and the Percona image. Consider it if a customer contract specifically asks for "TDE".

### Phase F: backups encrypted end to end, with point-in-time recovery (3–4 days)

1. Keep the nightly `pg_dump` → age → S3 (Object Lock) as the logical backup.
2. **Add pgBackRest** for physical backups plus continuous WAL archiving:
   - `repo1-cipher-type=aes-256-cbc` with the passphrase from KMS
   - repository on S3 with SSE-KMS
   - weekly full and daily differential backups, WAL every ≤ 60 s
   - **RPO ≈ 1 minute, RTO < 1 hour**, instead of up to 24 h of data loss today
3. **Three independent locks** on every backup:
   - age or pgBackRest encryption (we hold the key)
   - S3 SSE-KMS (AWS holds the key)
   - TLS on upload
   - Field-level-encrypted columns stay encrypted *inside* the backup as well.
4. **Monthly restore drill**, automated:
   - restore the latest backup into a throwaway container
   - run `audit.verify_chain()` and `audit.security_posture()`
   - decrypt a sample of v2 fields
   - record the result

   A backup that has never been restored is not a backup.

### Phase G: rotation and operations (ongoing)

| What | How often | How |
|---|---|---|
| K0 root master keys | Yearly, automatic | AWS KMS auto-rotation. Old versions keep decrypting. |
| K1 agency keys | Yearly | Re-wrap that agency's data keys. Fast: no row changes. |
| K2 data keys | Yearly, and immediately on suspected leak (per agency and class) | New version in the key ID. A background job re-encrypts that agency's rows, and the old key is retired once the job reports 0 rows left. |
| K3 Level 5 inner key (`gasagency-secrets`) | Yearly | Re-encrypt the inner layer; there are few rows, so it runs in seconds. |
| DB role passwords | 90 days, and when staff leave | `ALTER ROLE … PASSWORD`, update secrets, recreate containers |
| TLS certificates | Yearly; alert 30 days before expiry | Re-issue from the private CA |
| age backup key | Every 2 years | New key pair. Keep old private keys in escrow until the backups encrypted with them have expired. |
| JWT signing keys | Yearly | Publish the new key, keep verifying the old one for 7 days |

---

## 7. Order, effort and downtime

| Phase | Effort | Downtime | Depends on |
|---|---|---|---|
| A Quick fixes | 1–2 days | None | — |
| B TLS in transit | 2–3 days | ~5 min restart | — |
| C Key management and multi-level key hierarchy | 1–1½ weeks | None | Your choice of KMS |
| D Multi-level field encryption (Levels 3–5, masking, crypto-shredding) | 2–3 weeks | None (online backfill) | C |
| E Disk encryption | ½ day | ~30 min planned | Your choice of unlock method |
| F pgBackRest + PITR | 3–4 days | ~2 min restart (`archive_mode`) | E recommended first |
| G Rotation | Ongoing | None | C |

Total: about **6–8 weeks** of engineering. A, B and E can start immediately and in parallel. Levels 1–2 are fully protected once A, B and E are done (about 1 week). Levels 3–5 follow with C and D.

**Performance:** AES-256-GCM adds microseconds per field. Level 5's double encryption doubles that, on a handful of values. Per-agency keys cost one KMS call per agency per hour, thanks to the cache. LUKS on modern CPUs (AES-NI) costs under 5% I/O. TLS adds about 1 ms per new connection, and PgBouncer keeps connections open. Users will not notice.

---

## 8. Risks and how they are handled

| Risk | Mitigation |
|---|---|
| **Lost keys = permanently lost data** | Offline escrow in two places (Phase A). A restore drill proves the keys work (Phase F). KMS keys cannot be deleted without a 30-day waiting period. |
| A bug writes plaintext or double-encrypts | The v2 prefix is checked before encrypting. CHECK constraints reject plaintext. Every backfill is dry-run first. |
| **Crypto-shredding destroys data on purpose, and cannot be undone** | Two-person approval, a 30-day delay, an export offered to the agency first, and a full audit trail. Key status changes are logged in both `AuditLog` and CloudTrail. |
| More keys = more to manage | All keys are created, cached and rotated by one module (`keyring.ts`). The posture check alerts on broken or overdue keys (DB-21). The admin role is separate from the app role. |
| Ciphertext copied between agencies | AAD binding plus the key-ID-to-`agencyId` trigger. Both reject the value. |
| Phone partial search stops working | Replace it with name, code or last-4 search before Phase D ships; staff are told in advance. |
| KMS outage | Keys already cached keep working for their 1-hour TTL, and the TTL is extended while KMS is unreachable. Retry with backoff. Only an agency whose keys are not yet cached waits. |
| Disk fails to unlock after reboot | Documented unlock procedure. Test a reboot on staging first. |
| Rollback | Each phase can be rolled back on its own:<br>• v1 values keep decrypting<br>• TLS can be set back to `prefer`<br>• the old disk is kept until verified |

---

## 9. How we prove it (verification)

The posture check (`audit.security_posture()`, hourly) gains or tightens these checks:

| Check | Proves |
|---|---|
| DB-12 | TLS on, and **no** plaintext client connections (`pg_stat_ssl`) |
| DB-16 | Every Level 3–5 field is v2 ciphertext, and its key ID belongs to the row's agency. No v1 values left after the backfill. |
| DB-21 *(new)* | Every agency has active `contact`, `restricted` and `secrets` keys. Every `wrappedKey` is KMS ciphertext, never raw key bytes. No key is past its rotation date. Field-encryption CHECK constraints and the tenant-binding trigger are present. |
| DB-22 *(new)* | Level 4 reveals are audited: every `pii:reveal` holder is listed, and no user exceeds the reveal rate in the last 24 h. |
| DB-23 *(new)* | WAL archiving to pgBackRest works (point-in-time recovery) |
| Host monitor | Docker data root is on a `crypt` (LUKS) device; certificates are more than 30 days from expiry |
| Backup monitor | Latest S3 object has SSE-KMS and the `.age` suffix; last pgBackRest backup under 26 h old; last restore drill under 35 days old |

Tests are added for:
- v2 encrypt/decrypt at each level, including Level 5 double encryption
- one agency's key cannot decrypt another agency's value
- masked by default; reveal needs `pii:reveal` and writes an audit entry
- after crypto-shredding, the agency's values no longer decrypt and other agencies are unaffected
- the key cache expires, and KMS-outage behaviour
- AAD mismatch rejection (a ciphertext moved to another column or agency fails)
- the blind-index lookup
- PIN pepper upgrade on login
- refresh tokens hashed with HMAC

---

## 10. Decisions needed from you

1. **Key management:** AWS KMS (recommended), or Vault? The multi-level key hierarchy needs one of them. File-mounted Docker secrets can only hold one flat key, so they would not give per-agency keys or crypto-shredding.
2. **Disk unlock at reboot:** manual passphrase, TPM, or KMS-fetched keyfile? Does the VPS provider offer volume encryption or a vTPM?
3. **Customer phone search:** is it acceptable that partial-number search becomes exact or last-4 search, so that phone numbers can be encrypted?
4. **Point-in-time recovery:** approve pgBackRest and its S3 storage (roughly 2–3× the size of the database)?
5. **Who may reveal Level 4 data** (full Aadhaar, PAN, bank account): ADMIN only, or also MANAGER? What should the hourly reveal limit be?
6. **Crypto-shredding:** should destroying an agency's keys happen automatically 30 days after the agency is deleted, or only on an explicit, approved request?

---

## 11. Implementation status (2026-12-06)

**Decisions taken** (defaults; change any of them by asking):

| # | Decision | Chosen |
|---|---|---|
| 1 | Key management | Pluggable `KEY_PROVIDER`: `aws-kms` (recommended for production) or `local` (three hex root keys from env or `*_FILE`). Both give per-agency keys and crypto-shredding. |
| 2 | Disk unlock | Manual passphrase after reboot (`scripts/setup-luks-volume.sh unlock`) |
| 3 | Phone / address search | Phone: last 4+ digits (suffix blind index). Address: whole words of 3+ letters. |
| 4 | Point-in-time recovery | pgBackRest with an AES-256 repository, synced off-site to S3 every 15 minutes |
| 5 | Level 4 reveal | ADMIN only (and a user's own record), 20 per hour, every reveal audited |
| 6 | Crypto-shredding | Only on an explicit request approved by a second person, executable after 30 days (enforced by the database) |

| Phase | Status | Where |
|---|---|---|
| A quick fixes | Done | `src/lib/server/secret-hash.ts` (PIN pepper, HMAC refresh tokens), fail-closed keys in `src/instrumentation.ts` |
| B TLS | Done in config, not yet run on a server | `postgres/*.conf`, `docker-compose.yml`, `scripts/generate-db-certs.sh`, `src/lib/prisma.ts` |
| C key management | Done | `src/lib/server/crypto/root-keys.ts`, `keyring.ts`, `TenantKey` |
| D multi-level field encryption | Done; backfill to be run on production data | `src/lib/server/crypto/*`, `scripts/encrypt-backfill-v2.ts`, `scripts/enforce-encryption-constraints.sql` |
| E disk | Script ready; needs a new volume and a maintenance window | `scripts/setup-luks-volume.sh`, monitor check |
| F backups / PITR | Done in config, not yet run on a server | `Dockerfile.postgres`, `scripts/pgbackrest.sh`, `scripts/restore-drill.sh`, `ops/` |
| G rotation and operations | Done | `scripts/key-ops.ts`, posture checks DB-21–DB-23, [KEY_MANAGEMENT_RUNBOOK.md](KEY_MANAGEMENT_RUNBOOK.md) |

Verified locally: unit tests for every level, rotation and shredding (including the two-person and 30-day database guards), backfill idempotence, constraint enforcement, and audit redaction. Docker is not available on the development machine, so container images, TLS between containers, pgBackRest and LUKS still have to be verified on the server.
