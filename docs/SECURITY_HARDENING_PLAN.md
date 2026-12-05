# Security Hardening Plan — Server, API & Database Enforcement

**Goal:** every rule the UI enforces (required fields, number ranges, role/tab visibility, workflow order, ownership) must also be enforced on the server, and the most important invariants must also be enforced by PostgreSQL itself. The frontend becomes a convenience layer only.

**Scope analysed (2026-12-04, branch `new-full-mearge`):** 57 server-action files (`src/app/actions`), 36 API routes (`src/app/api`), `src/proxy.ts`, `src/lib/{auth,rbac,prisma-tenant,rateLimiter,encryption}.ts`, `prisma/schema.prisma` (~100 models/enums), 9 migrations, Docker/Nginx config, 151 client components.

> Per Next.js 16 docs (`node_modules/next/dist/docs/01-app/02-guides/data-security.md`): *"treat Server Actions as reachable via direct POST requests and verify authentication and authorization inside each one."* Every `export async function` in a `"use server"` file is a public endpoint.

---

## 1. Current state — findings

### 1.1 What is already good
- RS256 JWT access/refresh tokens, refresh rotation, token blacklist, httpOnly cookies (`src/lib/auth.ts`).
- Login, PIN login and 2FA login are rate-limited (`src/app/actions/auth.ts`).
- Strong password policy via Zod (`src/lib/passwordPolicy.ts`), bcrypt hashing for passwords/PINs, SHA-256 API keys.
- Security headers + CSP (`next.config.ts`), Nginx rate-limit zones, app container not exposed.
- Cashfree webhook verifies HMAC signature; export download uses signed tokens with strict regex.
- Many actions already use the safe **find-with-agencyId → then mutate** pattern (documents, expenses, leave, salaries, staff).
- Some workflow rules are correctly duplicated server-side (e.g. cashier verification requires manager approval — `cashier-verification.ts:465`).

### 1.2 Gaps (measured)

| Area | Measurement |
|---|---|
| Fine-grained permission checks | `checkPermission()` is called in **1 of 57** action files (`customers.ts`). All others use ad-hoc `session.role` checks, so admin-configured role/tab/user overrides in Access Management are **UI-only**. |
| Input validation | Zod used in ~15 action files; **0** client forms use `zodResolver`. 432 client-side error branches + 338 HTML `required/min/max/pattern` attributes have no shared server schema. 38 action files contain no numeric guard (`<= 0`, `isNaN`, `isFinite`). |
| Tenant isolation | `createTenantPrisma()` exists but is **never used**. Every query relies on the developer remembering `agencyId`. |
| Mutating actions without auth | 203 mutating exported actions: **14 have no session check**, **39 check session but not role/permission**. |
| Database | 125 money/quantity columns are `Float`, **0** `Decimal`. **No** CHECK constraints, **no** Row-Level Security, **no** triggers. App connects as the DB owner. |
| Secrets at rest | `encrypt()` in `src/lib/encryption.ts` is never called. `User.twoFactorSecret` stored in plaintext. |

### 1.3 Concrete vulnerabilities (fix first)

| # | Severity | Location | Issue |
|---|---|---|---|
| V1 | **Critical** | `src/app/actions/cashfree.ts:14` `activateSubscriptionFromPayment` | Exported from `"use server"` with **no auth**. A caller who obtains the action ID can activate any plan for any agency without paying. Must be a non-exported/`server-only` helper called only from the verified webhook and `verifyCashfreePayment`. |
| V2 | **Critical** | `release-key.jks`, `logs/*.log`, `logs/backup-before-clean-*.json` (225 KB of business data) | Tracked in git despite `.gitignore` (committed before the ignore rule). Signing key and customer/financial data are in repository history. |
| V3 | **High** | `src/app/actions/delivery-vehicles.ts:142` `deleteDeliveryVehicle` | Cross-tenant IDOR: any agency's ADMIN can delete another agency's vehicle by id (`where: { id }` only, no ownership lookup). |
| V4 | **High** | `src/app/actions/notifications.ts` — `createNotification`, `notifyAdmins`, `notifyLeaveSubmitted`, `notifyLeaveReviewed`, `notifyRolesWithLink`, `notifyUserWithRoleLink` | Exported with no session. Allows spoofed notifications + push messages (with arbitrary links → phishing) to any user of any agency. |
| V5 | **High** | `src/app/actions/commercial-sales.ts:7` `createCommercialSale` (same pattern in `credit-ledger`, `office-transactions`, `payment-receipts`, `gst-invoicing`, `deliveries`, `godown`, `expenses.createExpense`, `agency-account-sync.*`) | Any logged-in role (incl. DELIVERY_BOY) can create financial records; `amount`/`balance` trusted from client (not recomputed as `qty × rate`); `customerId`/`productId` not verified to belong to the caller's agency; `new Date(invalid)` accepted. |
| V6 | **High** | `src/app/api/v1/_middleware.ts:33` | Any user JWT (any role) is granted all six read/write scopes on the public v1 API — bypasses role restrictions. |
| V7 | Medium | `src/app/actions/personal-accounts.ts:158` `recalculateAccountBalance` | Exported, no session, `findUnique` by id — any caller can mutate any agency's account balance. |
| V8 | Medium | `src/app/api/cron/cleanup-tokens/route.ts:11` | Fails open if `CRON_SECRET` is unset (`"Bearer undefined"` matches). |
| V9 | Medium | `src/app/api/webhook/cashfree/route.ts:14` | Non-constant-time signature compare; no timestamp freshness window (replay). |
| V10 | Medium | `src/lib/rateLimiter.ts` | In-memory only; `/api/auth/mobile-login` has no app-level limit; resets on restart / not shared across instances. |
| V11 | Medium | `src/app/api/upload-*` | MIME type trusted from client (`file.type.startsWith("image/")`); no magic-byte check; 50 MB/100 MB limits. |
| V12 | Low | `src/app/actions/api-gateway.ts:91` `validateApiKey` | Exported server action → unauthenticated, un-rate-limited API-key oracle. Move to `server-only` lib. |
| V13 | Low | `next.config.ts` CSP | `'unsafe-inline' 'unsafe-eval'` in `script-src`; `serverActions.bodySizeLimit: "100mb"`; no `allowedOrigins`. |

### 1.4 Additional vulnerabilities found during implementation

| # | Severity | Location | Issue | Status |
|---|---|---|---|---|
| V14 | **Critical** | `src/app/actions/staff.ts` `createStaffUser` / `updateStaffUser` | `role` cast straight from FormData — an agency ADMIN could create/promote a user to `SYSTEM_ADMIN` (platform-wide, bypasses all tenant filters). Only the UI dropdown prevented it. `customRoleId` from another agency also accepted. | ✅ Fixed |
| V15 | **High** | `src/app/actions/auth.ts` `pending_2fa` cookie | Cookie held the raw userId, unsigned → an attacker could set it to any user id and go straight to the TOTP step, skipping the password. 2FA rate-limit key included a client-spoofable `X-Forwarded-For`. | ✅ Fixed (HMAC-signed, per-user limit) |
| V16 | **High** | `src/app/api/auth/mobile-login/route.ts` | Bypassed 2FA entirely, no rate limit, ignored suspended agencies. | ✅ Fixed |
| V17 | **High** | `src/lib/auth.ts` `verifyAccessToken` | `passwordChangedAt` ("invalidates old sessions") and `isActive` were never checked → old sessions survived password resets; deactivated users kept access until token expiry. | ✅ Fixed |
| V18 | High | Login / PIN login rate limits | Keyed on first `X-Forwarded-For` entry (client-controlled) → unlimited guesses by rotating the header; 4-digit PIN brute-forceable. | ✅ Fixed (X-Real-IP + per-account limit) |
| V19 | Medium | `src/app/actions/security-requests.ts` | Self-service password change accepted any ≥6-char password (UI-only policy); no TOTP guess limit; other sessions not revoked. | ✅ Fixed |
| V20 | Medium | `src/app/actions/twofa.ts` `verifyBackupCode(userId, code)` | Unused but exported, unauthenticated backup-code oracle. | ✅ Removed |
| V21 | Medium | `src/app/api/exports/file/route.ts` | Client-chosen MIME type served from our origin (stored-XSS vector). | ✅ Fixed (allow-list) |
| V22 | Medium | `src/app/api/v1/deliveries` `PATCH` | No input validation; any user could edit any delivery of the agency. | ✅ Fixed (Zod + DELIVERY_BOY owns-only) |
| V23 | Medium | `src/app/actions/customer-portal.ts` | Public lookup by customer code (across all agencies) returns name, phone, address, balance → enumeration/PII exposure. | ⚠️ Rate-limited + validated; **needs product decision** (unguessable portal tokens or OTP) |
| V24 | Medium | `User.aadhaarNo`, `panNo`, `bankAccountNo`, `ifscCode` | Government ID / bank PII stored in plaintext. | ✅ Fixed (AES-256-GCM via `encryptIfConfigured` / `decryptUserPii` + `scripts/encrypt-pii-fields.ts`) |
| V25 | Low | `src/lib/rateLimiter.ts` | Unbounded in-memory map (memory DoS). | ✅ Fixed (sweep + cap) |
| V26 | Low | `src/lib/prisma-tenant.ts` | 5 child models without `agencyId` missing from GLOBAL_MODELS (would crash); `findUnique` not scoped. | ✅ Fixed |

---

## Implementation progress

Branch: `security/hardening-phase-0-1`

**Phase 0 — done** (except history purge / key rotation, which need the owner):
- V1 billing activation → `src/lib/server/billing.ts` (server-only, takes only `orderId`, atomic idempotent claim, amount check); `createCashfreeOrder` / `verifyCashfreePayment` now ADMIN-only.
- V3 vehicle delete tenant-scoped. V4/V7/V12 helpers moved to `src/lib/server/{notifications,account-balance,agency-account-sync,api-keys}.ts`.
- V6 v1 API: scopes derived from the user's RBAC permissions; user re-checked active; 120 req/min/IP.
- V8 cron + V9 webhook: constant-time compare, fail-closed, 5-min replay window.
- V2: keystore and log/backup files untracked (`git rm --cached`), `.gitignore` extended. CI already signs from the `KEYSTORE_BASE64` secret.

**Phase 1 — done:**
- `src/lib/server/guard.ts`: `authorize()` / `requireAuth()` (fresh DB role + agency status + RBAC permission/tab + denial audit log), `getAuthorizedSession(resource, action)` (drop-in for `getSession()` in actions), `requirePageAccess(resource)` (pages), `toSession()`, `assertOwned()`.
- `verifyAccessToken` (used by every `getSession()`): role / customRole / agency now come from the DB, token rejected if the user changed agency, the agency is not ACTIVE, the user is inactive, or the token predates `passwordChangedAt`. Cached per request.
- **Server actions:** 226 actions enforce an RBAC `[resource, action]` (211 migrated automatically + 15 from Phase 0). Mapping = action file → resource, function verb → action, with reviewed overrides for self-service flows (own expenses / leave / daily closing / count requests). Before applying, an import-graph analysis found which role dashboards reach each action; all 28 matrix conflicts were resolved — either by remapping or by aligning `DEFAULT_PERMISSIONS` with roles the code already allowed (MANAGER: salaries, commercial-sale/transaction delete, expense review, godown day-end submit, count-request review; GODOWN_KEEPER: godown delete, count-request review; DELIVERY_BOY: own daily closing). No role loses access it has today; Access Management overrides are now enforced server-side.
- Unguarded actions fixed: `fireWebhookEvent` → `src/lib/server/webhooks.ts` (+ SSRF protection: https, public IPs only, re-checked at delivery, no redirects); `verify2FAToken` removed (unauthenticated TOTP oracle); `getPendingReturnClosingsForGodown` and `checkSubscriptionStatus` reject a caller-supplied `agencyId` that differs from the session.
- **Pages:** 67 non-admin role pages call `requirePageAccess(resource)` → URL access no longer bypasses revoked permissions (ADMIN pages unaffected; profile/security self-service pages and the delivery-boy credit ledger, which has its own opt-in check, excluded).
- **API routes:** `/api/approvals` GET requires `approvals:read` (any role could list all pending leave/salary requests); `/api/search` only searches types the caller may read (customers / staff / GST invoices / transactions); `/api/delivery-boy/search-customer` requires `deliveries:read` or `customers:read`. Remaining routes verified: explicit role checks or own-data only.
- **Regression gate:** `npm run security:check` (`scripts/check-action-auth.mjs`) fails if any exported server action lacks a server-side guard or accepts an `agencyId` argument. Added to CI (`.github/workflows/security.yml`).
- **Additional Phase 1 completions:** `defineAction()` and `withRouteAuth()` added to `src/lib/server/guard.ts`; `/api/approvals` (now uses atomic `salary-request-ops.ts`), `/api/leave`, `/api/attendance`, `/api/daily-closing`, `/api/complaints/update`, `/api/backup/delivery-photos`, `/api/admin/customers/template`, and `/api/delivery-photos/view` (fixed open redirect) migrated to `withRouteAuth` + Zod validation; server-side `{ tab: [...] }` guards enforced on tab-exclusive actions (`rbac`, `godown-day-end`, `expense-categories`, `salaries` advances/bonuses/profiles); `docs/permission-matrix.md` generated (295 actions); `tests/rbac-guard.test.ts` (`npm run test:rbac`) tests `evaluatePermission` precedence.
- Not done (deferred): migrating all remaining 54 action files + 27 API routes from global `prisma` to `ctx.db` + ESLint `@/lib/prisma` import restriction (coupled to RLS rollout).

**Phase 2 — high-risk forms done** (remaining forms listed below):
- **Shared schemas** in `src/lib/validation/`: `common`, `sales`, `transactions` (office txn, payment receipt, company payment), `gst`, `salaries`, `expenses`, `accounts`, `godown`, `deliveries`. Table-driven tests: `npm run test:validation` (68 cases: negative/NaN/huge numbers, bad enums, future dates, foreign URLs, oversized text).
- **Server recomputes, never trusts:** office transaction `amount = qty × rate`; GST line amounts / CGST / SGST / subtotal / total (same formula as the client) and product names from the catalog; commercial sale totals; stock check summed per product across invoice lines.
- **Reference ownership** (`assertOwned`): customer + product on office transactions, payment receipts, GST invoices, company payments; employee on salary drawings / advances / bonuses; account on personal transactions (**was a cross-tenant write** — an admin could post into, and recalculate, another agency's account); expense category; document owner (employee / vehicle); godown products.
- **Workflow state machines** (`src/lib/server/workflows.ts`): salary requests and employee expenses move status with a conditional `updateMany` on the allowed source statuses, inside a transaction with their payouts / ledger entries → a double-click or two approvers can no longer **pay a salary request twice** or **post an expense to the ledger twice**. Managers can no longer review their own expense claim, or re-review an already approved/rejected one. Godown approvals claim + post stock movements atomically.
- **Salary fixes:** advance recoveries use a conditional update on the balance (no double recovery under concurrency) and record only what was actually recovered; an advance-recovery request must reference an open advance of the *same* employee; `requestData` (replayed on approval) holds only validated fields; `deleteAdvance` no longer deletes **every** advance drawing of the employee.
- **Payment receipts:** receipt numbers were `count + 1` per agency but unique across all agencies → the second agency's first receipt failed; now max-based with collision retry.
- **Uploads (V11)** — `src/lib/server/uploads.ts`: type from magic bytes (client MIME ignored), images re-encoded with sharp (metadata/payload stripped, decompression-bomb limit), size caps. Applied to receipts, delivery proofs, avatars, agency logo, documents. **Documents stored the client MIME** and were opened as `data:`/`blob:` URLs → stored XSS; now PDF/JPEG/PNG only, and legacy rows are served with a safe MIME. Delivery proofs: random public id (every "pending" upload of the month shared one Cloudinary id and overwrote each other), photo type whitelisted, watermark name from the session (was client-supplied). Bulk import: 50 MB cap across chunks, chunk index validation. `serverActions.bodySizeLimit` 100 MB → 25 MB.
- **Output filtering:** spot-checked; user lists already use explicit `select`; system-admin user list narrowed.
- **Remaining for Phase 2:** done. See "Phase 2 — remaining forms done" below. What's left is client forms importing the shared schemas (UX parity).
- **Stock races (item 7) done for stock-out paths:** `lockStock` (Postgres `pg_advisory_xact_lock` per agency+product, taken in sorted order) wraps check-and-write in one transaction for godown dispatch, godown movement edits, GST invoice creation and office transactions. Office transactions also lock per regulator serial and now write transaction, regulator records and credit entry atomically. Stock reads inside the lock use the transaction client (`getUnifiedProductStockMap(agencyId, tx)`); these transactions use a 30 s timeout (`STOCK_TX_OPTIONS`). Godown movement deletes, vehicle trip departures / edits / restores and delivery-count fulfilment now take the lock too. Delivery records do not need it: they draw from the loaded vehicle, not godown or office stock.
- **Phase 2 — remaining forms done:**
  - **Products:** `ProductSchema`, `StartingStockSchema` and `SortOrderSchema`. Raw DB error messages no longer reach the client.
  - **Vehicles and trips:** `VehicleSchema`, `TripItemsSchema` and `FuelSchema`. Totals are computed on the server. Product names come from the catalog. Vehicle, delivery-boy and trip IDs are checked against the agency.
    - Fixed cross-agency writes: `updateDeliveryVehicle`, `updateTripStatus` and `updateTripLog` updated by `id` only.
  - **Customers:** `CustomerSchema`. Phone and GSTIN checks are deliberately lenient so legacy records stay editable.
  - **Leave:** `LeaveApplicationSchema`; `totalDays` is recomputed by the shared `computeLeaveDays`, which the form also uses.
    - Reviews are PENDING-only and conditional, and nobody reviews their own leave (ADMIN excepted).
    - Bulk review now requires `leaves:update`.
  - **Delivery-count requests:** schemas for request, fulfil and review.
    - Fulfilment claims the request first, so a double submit can't load twice.
    - Approve only from PENDING, reject from PENDING or APPROVED, no self-review.
  - **Staff:** bounds on text lengths, salary and effective date. The avatar must be a raster data URL of at most about 1.5 MB.
  - **Assets:** `updateAsset` accepts only whitelisted fields. It used to pass the client object straight to Prisma, so `agencyId` could be rewritten.
  - **Daily closing:**
    - `approveDailyClosing` now takes the role from the session. The client-sent role let a MANAGER perform the final ADMIN approval.
    - Admin approval is conditional, so shortage → udhari payouts can't run twice.
    - Employee IDs are checked against the agency.
    - Amounts must be non-negative and the date valid.
  - **Cashier verification:** payload bounds; an `ADMIN_APPROVED` report is locked for non-admins on both submit and review.
  - **Cylinder closing:** one validator (`cylinderPayloadError`) for all five entry points. It enforces whole non-negative quantities and known flow types, and checks product, trip, vehicle and delivery-boy IDs against the agency.
  - **Godown day-end:** an approved report is locked for everyone except ADMIN (previously only the keeper was blocked). Review actions are validated.
  - **Stock register and daily sheet:** only ADMIN or MANAGER can verify or lock a day, edit a verified day, or set stock limits. `status` is checked against its allowed values.
  - **Shared helpers in `common.ts`:** `payloadBoundsError`, `parseBoundedJson` and `nonNegativeFieldError` act as a structural safety net for large JSON payloads that the actions already re-derive.
  - **Monthly records:** `saveMonthlyMasterSheet` writes nothing (it only revalidates); no change needed.
  - **Tests:** `tests/validation.test.ts` has 112 cases, all passing.
- **Still open (Phase 2):** high-risk client forms (`CommercialSalesClient`, `CreditLedgerClient`, `PaymentReceiptsClient`, `OfficeTransactionsClient`, `ExpensesClient`, `CustomerManagementClient`, `GstInvoicingClient`, plus `EmployeeLeaveClient`) now import the shared Zod schemas; remaining secondary client forms still rely on server validation. `ExpenseCategorySchema` + `PersonalAccountSchema` added; `branches.transferBranchStock` now checks product ownership + `lockStock` + godown stock availability; `deliveries.ts` bounds GPS coordinates with `parseCoord`.

**Phase 3 — database enforcement: done except RLS, Decimal and period locking** (see "Deferred" below):
- **Migration drift found and fixed** — `20261204110000_catch_up_db_push_drift`. Five tables used by the code (`CylinderClosing`, `CylinderClosingItem`, `CashierVerificationReport`, `GodownDayEndReport`, `UserPermission`), two enums, about 20 columns and their indexes/FKs existed only in `schema.prisma`. They had been added to databases with `db push`, while `deploy.sh` runs `prisma migrate deploy`. The new migration is additive and idempotent: a no-op where the objects exist, and it creates them where they don't. Verified: an empty database migrated from scratch now matches `schema.prisma` exactly (`prisma migrate diff` is empty).
- **CHECK constraints (item 1)** — `20261204120000_db_integrity_checks`, 204 constraints:
  - Amounts and quantities must be ≥ 0, except signed columns: balances, variances, product margin, derived stock snapshots.
  - Range checks: lat/lng; months 1–12; GST/interest rates ≤ 100; EMI day 1–31.
  - Must be > 0: qty on sales and office transactions; amounts on receipts, company payments and expenses.
  - Commercial sales: `amount = qty × rate`. Leave: `endDate ≥ startDate` and `totalDays > 0`. Advances and udhari: recovered ≤ total.
  - Each constraint is added `NOT VALID` and then validated. If old rows violate one, it stays enforced for new writes and the deploy prints a warning instead of failing. `npm run db:integrity` lists unvalidated constraints with violation counts (exit 1 if any).
- **Tenant-consistent references (item 3)** — `20261204130000_tenant_consistency_and_audit`:
  - Trigger `app_enforce_same_agency` on 47 tables covers all 89 foreign keys between agency-scoped tables. A customer, product, user, vehicle, account, closing and so on must belong to the row's own agency, so a server-side bug can no longer write across tenants.
  - A trigger was used instead of composite FKs, so the Prisma client and schema are unchanged and there is no drift.
  - SYSTEM_ADMIN users (no agency) are exempt. On UPDATE only changed references are checked, so legacy rows stay editable.
- **Uniqueness (item 2):**
  - Added `DeliveryVehicle (agencyId, vehicleNo)`; the migration fails with a clear list if duplicates exist.
  - GST invoice numbers are unique across all agencies but used 4 random digits, which collide often; now 8 CSPRNG hex characters.
  - Not added: `customerCode` per agency. The customer portal looks customers up by code alone and archived copies reuse codes; this needs the customer-portal decision first.
  - `onDelete: Cascade` reviewed: the cascades are agency-level or parent→own-detail (office transaction → its credit/regulator rows, closing → employee rows). No financial row cascades from an unrelated parent.
- **Immutable audit trail (item 7):**
  - `audit.row_change` lives in its own schema, which Prisma doesn't manage. It records the old row plus the changed columns for UPDATE/DELETE on 35 financial and permission tables.
  - Password, PIN and 2FA columns are redacted. The table is append-only: UPDATE, DELETE and TRUNCATE are rejected by trigger.
- **Least-privilege roles (item 6)** — `prisma/sql/db-roles.sql`, run once by hand:
  - Creates `gas_migrator` (owns everything), `gas_app` (DML only) and `gas_readonly`.
  - Tested on a scratch database. `gas_app` can't create tables, disable or drop triggers, drop constraints, or read or change the audit trail. Audit rows record the real login role. The script is re-runnable.
  - `docker-compose.local.yml` now binds Postgres to `127.0.0.1`.
- **Encryption at rest (item 9 / V24):**
  - `User.twoFactorSecret` is stored AES-256-GCM encrypted when `ENCRYPTION_KEY` is set. Verification accepts legacy plaintext and fails closed on undecryptable values.
  - `User.{bankAccountNo, ifscCode, aadhaarNo, panNo}` and `PersonalAccount.{accountNo, ifscCode}` are now encrypted on write (`encryptIfConfigured`) and decrypted on read (`decryptUserPii`, `decryptAccountPii`, `decryptField` with legacy plaintext fallback).
  - `src/lib/encryption.ts` no longer throws at import; a missing key can't take login down.
  - One-off migrations for existing rows: `npx tsx scripts/encrypt-2fa-secrets.ts --apply` and `npx tsx scripts/encrypt-pii-fields.ts --apply`. Postgres TLS and backup encryption are deployment settings, not done here.
- **Tests:** `npm run test:db` has 15 cases, all run in a rolled-back transaction. They cover CHECK rejections, cross-agency inserts/updates, duplicate vehicle numbers, audit capture with redaction, and append-only behaviour. They pass both on the dev database and on one built from migrations only.
- **Deferred (need design or owner decisions):**
  - **RLS (item 5):** most queries use the global `prisma` client, not a tenant client. RLS needs every query wrapped in a transaction that sets `app.agency_id`, which is a broad, high-risk change; the tenant triggers above cover the write side meanwhile.
  - **Float → Decimal (item 4):** per-module code changes; schedule separately.
  - **Period-locking trigger (item 8):** the rule for when a day is "closed" differs per module (daily closing, stock register, cashier report). Needs a product decision.

**Phase 4 — platform, sessions and monitoring: done except nonce-based CSP** (migration `20261205100000_rate_limit_and_session_cutoff`):
- **Rate limiting (item 1):**
  - `src/lib/rateLimiter.ts` now stores counters in Postgres (`RateLimitBucket`, one atomic upsert per check). Limits survive restarts and deploys, which previously reset every attacker's budget, and are shared if the app is scaled. If the database is unreachable it falls back to the old in-memory limiter.
  - New limits: per API key on `/api/v1` (600/min, on top of 120/min per IP); per user on upload routes (receipts 60, delivery proofs 200, bulk-import chunks 300 per 10 min); per IP on `/api/auth/mobile-refresh` and `/api/auth/refresh` (30 per 15 min) + `agency.status === "ACTIVE"` check + protocol-relative redirect guard on `/api/auth/silent-refresh`.
  - `/api/v1` now uses the shared `getClientIp`; it used to trust the client-supplied first `X-Forwarded-For` hop when `X-Real-IP` was missing.
- **Account lockout (item 2)** — `src/lib/server/account-lockout.ts`:
  - Wrong passwords, PINs, 2FA codes and backup codes, on web and mobile, count against the account in the database (`User.failedLoginAttempts`).
  - After 10 failures: 15-minute lock (`lockedUntil`), a `SECURITY_ALERT` notification to the agency's admins and managers, and an `ACCOUNT_LOCKED` audit entry. Each failure is logged as `LOGIN_FAILED`. A successful sign-in clears the counter.
  - The lock is temporary on purpose, so knowing someone's email can't lock them out for long.
- **Session revocation (item 3):**
  - New `User.tokensValidAfter` and `revokeAllSessions()`: access tokens issued before a credential change are rejected immediately, not only refresh tokens.
  - Applied to admin password/PIN/role resets and to every self-service PIN change; previously PIN changes ended no session at all. The caller's own device gets a fresh session.
  - **Logout bug fixed:** it blacklisted a made-up id (`userId-timestamp`), so a stolen access token stayed valid after logout. It now blacklists the token's real `jti`.
  - Deactivation and role changes were already effective immediately (Phase 1 re-reads them on every request).
- **Server-action origins (item 4):** no change needed. Next.js already rejects actions whose `Origin` doesn't match `Host`/`X-Forwarded-Host`, and nginx forwards `Host`; `allowedOrigins` would only widen that.
- **CSP (item 5):**
  - Added `base-uri 'self'`.
  - **Fixed:** the policy blocked the Cashfree checkout SDK (`sdk.cashfree.com`), so plan payments could not open. Cashfree is now allowed in `script-src`, `connect-src` and `frame-src`.
  - Kept `'unsafe-eval'` and `'unsafe-inline'`: Google's Maps JavaScript API CSP guide includes `'unsafe-eval'` in its sample policies, and no app bundle uses eval.
  - Deferred: nonce-based `script-src`. It forces every page to render on demand and needs a browser test pass with Maps, Google Translate and Cashfree.
- **Log redaction (item 6):** the Winston logger masks any field named like a password, PIN, OTP, token, secret, cookie, API key or backup code, at any depth. Bearer tokens, JWTs and `gak_` API keys are masked inside free text.
- **Security events (item 7):** `LOGIN_FAILED`, `ACCOUNT_LOCKED`, `PERMISSIONS_CHANGED` (access-management saves and override resets) and `DATA_EXPORT` (Excel/PDF exports, with type and date range). Permission denials (Phase 1) and staff role changes were already logged.
  - The permission editor now validates its input (shape and size limits) and rejects per-user overrides for users outside the agency.
- **CI (item 8)** — `.github/workflows/security.yml`:
  - `checks` job: gitleaks secret scan, type check, `security:check`, validation tests, and `npm audit`.
  - `database` job: builds Postgres from migrations only (as `deploy.sh` does), fails if `schema.prisma` has changes without a migration, then runs `test:db` and `db:integrity`.
  - Make both required checks on `main`. Since the upgrades below, the audit step blocks on critical findings.
- **Tests:** `npm run test:db` adds 5 runtime cases: rate limit window, atomicity under 20 concurrent calls, expiry, lockout with its audit events, and redaction. They use `tests/tsconfig.json` to stub `server-only`.
- **Dependency upgrades — done:**
  - `next` and `eslint-config-next` 16.2.7 → 16.5.0, still pinned exactly. This fixes the critical proxy bypass. No flag this project uses was removed between 16.2 and 16.5 (checked in the bundled upgrade guide).
  - `prisma`, `@prisma/client` and `@prisma/adapter-pg` 7.8.0 → 7.10.1, upgraded together. `sharp` 0.35.6 (libvips CVEs), `zod` 4.6.7, `next-auth` 5.0.0-beta.32 (`@auth/core` 0.41.3), `@auth/prisma-adapter` 2.11.3. `npm audit fix` (no `--force`) for transitive packages.
  - **Result:** production audit 5 critical / 17 high → 0 critical / 6 high. The 6 high are tooling with no fix in range: the Prisma CLI's `effect` dependency, `tar`, and the Zod copy bundled inside `inngest`.
  - **Verified on the new versions:** type check, `security:check`, all tests (validation, RBAC, DB, runtime), production build, and a `next start` smoke test (health 200, login page 200, `/admin` → login redirect, v1 API 401 without a key, failed mobile login 401 counted in Postgres, CSP header served).
  - CI: `npm audit` now blocks on critical and reports high.
- **2FA and PIN hardening (found while checking this plan):**
  - `disable2FA` and `confirm2FASetup` had no attempt limit, so a hijacked session could brute-force the 6-digit code and switch 2FA off. They now share the per-user `2fa:` limit (5 per 15 min) with login, and failed `disable2FA` codes count toward the account lockout.
  - `setUserLoginPin` let any session set or change the login PIN with nothing else. A hijacked session could plant its own PIN and keep signing in after the session expired. It now requires the current account password (rate-limited; failures count toward the lockout), and the PIN card asks for it.
- **Gap-closure round (from the missing-implementation report):**
  - **Every internal API route now uses `withRouteAuth` (Phase 1.6).** That covers the 3 live-map routes, `backfill-credit` (now also audited), `bulk-import` (`customers:create` checked by the guard), `search-customer`, `demo-count`, `exports/file` POST, `notifications`, `salary`, `search`, and both upload routes. Each now checks fresh DB state: the user is active, the agency is unchanged and active, and the role comes from the DB. Two routes keep a documented exception:
    - The `exports/file` GET download is authorized by its HMAC-signed link.
    - `/api/session` calls the same evaluator directly so that any denial is a 401, which the layouts treat as "session ended". It now returns the DB role and agency rather than the token's.
  - **ESLint `@/lib/prisma` rule (Phase 1.8):** an error in client code (`src/components`, `src/hooks`, `*Client.tsx`); it found and removed an unused Prisma import in `ComplaintsClient.tsx`. In server actions, routes and pages it's a warning (169 files) that tracks the `ctx.db` migration backlog.
  - **AuditLog gaps (Phase 4.7):**
    - `CROSS_TENANT_ACCESS` is written when `assertOwned` gets an ID that exists in another agency; a plain "not found" is not logged.
    - `API_KEY_USED` covers `/api/v1` key traffic: every write, and reads once per key + endpoint per 15 min.
    - System-admin actions are now audited: create/update agency, status, features, add/toggle user, and **impersonation** (which had no record before).
  - **Validation for the actions that had none (Phase 2):**
    - New `src/lib/validation/attendance.ts` and `system-admin.ts`.
    - **Attendance:** status enum, dates, GPS ranges, text limits, bulk size ≤ 500 with an agency-ownership check, and HH:mm shift times. A regularization can only be reviewed once (atomic claim), and not by the requester.
    - **Messaging:** phone, length and type checks; `getMessageLogs` limit clamped to 200.
    - **System-admin:** field schemas, slug pattern, and a role enum that excludes `SYSTEM_ADMIN`.
  - **Authorization fixes found on the way:**
    - The agency-wide attendance reports (streaks, late/early, overtime, dashboard snapshot with absent staff names) were open to every role through `attendance:read`. They're now ADMIN/MANAGER only.
    - `requireSystemAdmin` read the role from the token; it now reads it from the DB.
    - Impersonation logged the client-controlled first `X-Forwarded-For` hop; it now uses the trusted proxy IP.
  - **Tests:** 20 schema cases (`test:validation` 138), plus a DB test for the cross-tenant audit event (`test:db` 15 + 6).
  - **Git:** `scratch-security.html` untracked (`git rm --cached`; the file stays on disk and is ignored).

> **Follow-up audit (2026-12-05):** [SECURITY_AUDIT_2026-12-05.md](SECURITY_AUDIT_2026-12-05.md) adds findings V27–V46 (S3 cross-bucket read, open redirect, refresh-token retention, service-worker cache, no DB backups, infra/Android hardening) and Phases 5–8.

**Still open after Phases 0–4** (each needs a decision, design, or a test environment I don't have here):

| Item | Why it isn't done | What's needed |
|---|---|---|
| Row-Level Security (Phase 3.5) + `ctx.db` migration (Phase 1.7) | 169 server files still use the global client (the ESLint warning count). RLS only works once every query runs through the tenant client. Cross-agency writes are already blocked by the DB triggers (Phase 3). | Migrate module by module to `ctx.db`, turning the ESLint rule into an error per finished folder; then enable RLS table by table behind a flag. |
| Per-tab server enforcement for shared-endpoint pages (Phase 1.4) | Approvals, stock, analytics etc. serve several tabs from one action, so there is no per-tab action to guard. | Split those actions per tab. |
| Running `db-roles.sql`, the 2FA/PII encryption backfills (`--apply`), Postgres TLS, encrypted backups | Production operations. | Run on the server. |
| Float → Decimal for money (Phase 3.4) | Arithmetic changes in every module; highest-risk change in the plan. | Schedule per module with tests. |
| Period locking (Phase 3.8) | "Closed day" means different things in daily closing, stock register and cashier reports; a wrong rule blocks legitimate corrections. | Product decision on which approval closes a day, and who may still correct it. |
| Nonce-based CSP (Phase 4.5) | Makes every page render on demand; needs a browser pass with Maps, Google Translate and Cashfree. | Staging environment + browser test. |
| `customerCode` unique per agency | The customer portal looks customers up by code alone; archived copies reuse codes. | Customer-portal design decision. |
| Secondary client forms importing shared schemas (Phase 2.3) | UX only; the server already validates. | Incremental. |
| Role × action integration test matrix (Phase 1 verify) | Precedence is unit-tested and every action is guarded; an end-to-end matrix needs seeded users per role. | Test fixtures. |
| History purge + key rotation (Phase 0, V2) | Rewrites git history; needs a force-push and every collaborator re-cloning. | Owner decision. |

---

## 2. Target architecture (defence in depth)

```
Client form  ──►  Server Action / API route  ──►  Data Access Layer  ──►  PostgreSQL
(UX checks,        thin: parse input with the     authz + tenant scope    CHECK constraints,
 same Zod schema)  shared Zod schema, call DAL    + business rules        FKs, RLS, Decimal,
                                                  + audit log             least-privilege role
```

Rule of thumb: **one Zod schema per form, imported by both the client form and the server action.** The server never trusts a value it can compute or look up itself.

---

## 3. Implementation phases

### Phase 0 — Emergency fixes (1–2 days, no schema changes)

1. **V1** – Move `activateSubscriptionFromPayment` to `src/lib/billing/activate.ts` with `import "server-only"`; remove the export from `cashfree.ts`. Inside it, re-check that the `CashfreeTransaction` exists, belongs to `agencyId`, has matching `amount`/`plan`, and is not already `PAID` (idempotency).
2. **V4/V7/V12** – Move all internal helpers out of `"use server"` files into `src/lib/server/*` with `import "server-only"`: `notifications.ts` helpers, `recalculateAccountBalance`, `validateApiKey`, `agency-account-sync.ts` sync helpers. Rule: a `"use server"` file exports **only** actions the UI calls.
3. **V3** – `deleteDeliveryVehicle`: `deleteMany({ where: { id, agencyId: session.agencyId } })` and return "not found" when `count === 0`.
4. **V8** – Cron route: refuse if `!process.env.CRON_SECRET`; compare with `crypto.timingSafeEqual`.
5. **V9** – Webhook: `timingSafeEqual`; reject if `|now − x-webhook-timestamp| > 5 min`; store processed `cfPaymentId` to make it idempotent.
6. **V6** – v1 middleware: derive scopes from the user's role (e.g. DELIVERY_BOY → `deliveries:read/write` only) and run `checkPermission`.
7. **V2** – `git rm --cached release-key.jks logs/*.log logs/*.json scratch-security.html`, commit. Then (owner decision): rotate the Play upload key via Play Console, and purge history with `git filter-repo` (requires force-push + all collaborators re-cloning).

**Verify:** call each moved function by crafting a server-action POST → must 404; run the cross-tenant delete with two seeded agencies → must fail.

### Phase 1 — Server-side authorization layer (Week 1)

Create `src/lib/server/guard.ts` (`import "server-only"`):

```ts
export type Ctx = { userId: string; role: Role; agencyId: string; db: TenantPrisma };

export async function requireAuth(opts?: {
  roles?: Role[];                       // coarse role gate
  permission?: [resource: string, action: "create"|"read"|"update"|"delete"];
  tab?: [resource: string, tabKey: string];
}): Promise<Ctx> {
  const s = await getSession();
  if (!s?.agencyId) throw new AuthError(401);
  // re-check user is still active + agency is ACTIVE + subscription valid (cached per request)
  if (opts?.roles && !opts.roles.includes(s.role)) throw new AuthError(403);
  if (opts?.permission && !(await checkPermission(s.userId, ...opts.permission))) throw new AuthError(403);
  if (opts?.tab && !(await checkPermission(s.userId, opts.tab[0], tabActionKey(opts.tab[1])))) throw new AuthError(403);
  return { userId: s.userId, role: s.role, agencyId: s.agencyId, db: createTenantPrisma(s.agencyId, s.role) };
}
```

Plus `defineAction(schema, guardOpts, handler)` wrapper that does: `requireAuth` → `schema.safeParse(input)` → handler → uniform `{ ok, data } | { ok:false, error, fieldErrors }` → audit log on mutations → maps `AuthError`/`ZodError` to safe messages (no stack traces / Prisma errors to client).

Tasks:
1. Build `guard.ts`, `defineAction`, `AuthError`; unit-test `checkPermission` precedence (user override → custom role → base role → default).
2. Map every action to a `DEFAULT_PERMISSIONS` resource/action (matrix already exists in `src/lib/rbac.ts`). Produce `docs/permission-matrix.md` listing *action → resource:action → roles*.
3. Migrate the 39 "session but no role" mutating actions first (list in Appendix A), then all remaining actions file by file.
4. **Tab enforcement:** for every tab hidden by `useTabAccess` / `PAGE_TAB_REGISTRY`, the server actions/data loaders behind that tab must call `requireAuth({ tab: [...] })`. Today tabs default to allowed and are only hidden in the UI.
5. **Page loaders:** server components in `src/app/(dashboard)/**/page.tsx` must call `requireAuth` too (proxy only checks the URL prefix, not the resource permission).
6. **API routes:** add `withRouteAuth(handler, guardOpts)` and apply to all `src/app/api/**` (proxy explicitly skips `/api/*`). Keep explicit public allow-list: `auth/*`, `health`, `demo-count`, `webhook/cashfree`, `cron/*` (secret), `inngest` (signing key), `v1/*` (API key).
7. Fix `createTenantPrisma` gap: add `findUnique → findFirst({ where: {...where, agencyId} })` rewrite so `findUnique` by id is also scoped; switch DAL to always use `ctx.db`.
8. Add ESLint rule (custom or `no-restricted-imports`): `@/lib/prisma` may only be imported from `src/lib/server/**`, `src/inngest/**`, `prisma/**`, `scripts/**`.

**Verify:** integration test matrix (role × action) — for each action, assert allowed roles succeed and others get 403; cross-tenant id for every `update/delete` → not found.

### Phase 2 — Shared validation schemas: frontend ↔ backend parity (Weeks 2–3)

1. Create `src/lib/validation/` with one file per domain (`customers.ts`, `commercial-sales.ts`, `expenses.ts`, `deliveries.ts`, `daily-closing.ts`, `cylinder-closing.ts`, `godown.ts`, `salaries.ts`, `gst.ts`, `staff.ts`, …). Shared primitives in `common.ts`:
   - `money` = `z.coerce.number().finite().min(0).max(10_000_000).multipleOf(0.01)`
   - `qty` = `z.coerce.number().int().min(0).max(100_000)`
   - `id` = `z.string().cuid()`; `phone` (10-digit Indian), `gstin`, `pincode`, `email`
   - `businessDate` = date not in future, not older than the agency lock date
   - `text(max)` trimmed, length-limited, control chars stripped
2. **Inventory pass:** for each client component, list every rule (HTML attrs, `toast.error`/`setError` branches, disabled-button conditions, step order in steppers) → encode in the schema. Track in a checklist (Appendix B lists the high-risk forms).
3. Client forms import the same schema (`react-hook-form` + `zodResolver` already installed) so messages stay identical.
4. **Server recomputes, never trusts:** `amount = qty × rate`, `balance`, GST totals, salary net, closing totals, stock after-movement, invoice numbers, `addedById`, `agencyId`, `status`. Client-sent values for these are ignored or compared and rejected on mismatch.
5. **Reference ownership:** every foreign id from the client (`customerId`, `productId`, `vehicleId`, `employeeId`, `deliveredById`, `accountId`, `categoryId`, `godownId`) is verified with `ctx.db.<model>.findFirst({ where: { id } })` (tenant-scoped) before use. Provide `assertOwned(ctx, "customer", id)` helper.
6. **Workflow/state-machine rules on server:** allowed status transitions (expenses PENDING→MANAGER_APPROVED→APPROVED, cylinder closing stepper, daily closing → cashier → admin, leave, security requests), "cannot edit after approval/day-closed", "only own record unless ADMIN", one closing per user per day. Centralise in `src/lib/server/workflows/*.ts` with explicit transition tables.
7. Stock rules: no negative stock, exit ≤ available, inside `prisma.$transaction` with `SELECT … FOR UPDATE` (or conditional `updateMany where: { qty: { gte: n } }`) to avoid race conditions.
8. Uploads (V11): validate magic bytes (`sharp().metadata()` for images, `%PDF-` for PDF), cap at 10 MB, always re-encode images with sharp (strips EXIF/SVG payloads), random server-side file names. Lower `serverActions.bodySizeLimit` to `"15mb"`.
9. Output filtering: actions return DTOs (explicit `select`), never full Prisma rows with `password`, `loginPin`, `twoFactorSecret`, `twoFactorBackupCodes`, `tokenHash`.

**Verify:** for each schema, a table-driven test with valid/invalid payloads; Postman/`curl` direct calls with the UI bypassed (negative qty, NaN, foreign-agency ids, future dates, oversized strings) must all be rejected.

### Phase 3 — Database-level enforcement (Weeks 3–5)

Do this with Prisma migrations (`prisma migrate dev --create-only`, then hand-edit SQL). Run against a copy of production data first: each constraint migration starts with a **data-check query** and fails loudly if existing rows violate it.

1. **CHECK constraints** (hand-written SQL in migrations), e.g.
   ```sql
   ALTER TABLE "CommercialSale" ADD CONSTRAINT cs_qty_pos CHECK (qty > 0),
     ADD CONSTRAINT cs_amount_nonneg CHECK (amount >= 0),
     ADD CONSTRAINT cs_amount_calc CHECK (abs(amount - qty*rate) < 0.01);
   ALTER TABLE "EmployeeExpense" ADD CONSTRAINT ee_amount_pos CHECK (amount > 0);
   ALTER TABLE "LeaveRequest"   ADD CONSTRAINT lr_dates CHECK ("endDate" >= "startDate");
   ```
   Cover: all amounts ≥ 0, quantities ≥ 0 / > 0, stock counts ≥ 0, percentages 0–100, date ranges ordered, enum-like `String` columns (`category`, `status` stored as text) restricted with `CHECK (col IN (...))` or converted to Prisma enums.
2. **Uniqueness / integrity:** add missing composite uniques (e.g. one daily closing per `agencyId+userId+date`, one stock register per `agencyId+date`, `customerCode` unique per agency, invoice number unique per agency). Only 12 `@@unique` exist today. Review `onDelete` (24 defined) — financial tables should be `Restrict`, not `Cascade`.
3. **Tenant-consistent foreign keys:** add composite FKs so a child row cannot reference a parent from another agency, e.g. `@@unique([id, agencyId])` on `Customer` and `FOREIGN KEY ("customerId","agencyId") REFERENCES "Customer"(id,"agencyId")` on `CommercialSale`, `DeliveryRecord`, `CreditLedgerEntry`, etc.
4. **Money → `Decimal(12,2)`:** migrate the 125 `Float` columns in batches (financial ledgers first: `PersonalAccount`, `PersonalTransaction`, `CommercialSale`, `CreditLedgerEntry`, `DailyClosing*`, salaries, GST). Requires code changes (`Prisma.Decimal` arithmetic) — do per module with tests. Highest-risk change; schedule separately.
5. **Row-Level Security (tenant isolation in Postgres):**
   ```sql
   ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation ON "Customer"
     USING ("agencyId" = current_setting('app.agency_id', true));
   ```
   The tenant Prisma client wraps each operation in a transaction that runs `SELECT set_config('app.agency_id', $1, true)` (transaction-local, so it is safe with PgBouncer transaction pooling). SYSTEM_ADMIN uses a separate role with `BYPASSRLS`. Roll out table by table behind a feature flag; start with Customer, CommercialSale, CreditLedgerEntry, PersonalAccount/Transaction, User.
6. **Least-privilege DB roles:**
   - `gas_migrator` (owner, used only by `prisma migrate` in CI/deploy)
   - `gas_app` (SELECT/INSERT/UPDATE/DELETE on app tables, no DDL, RLS enforced)
   - `gas_readonly` (reporting/backups)
   Update `DATABASE_URL` in `docker-compose.yml`; keep `5432` bound to `127.0.0.1` in `docker-compose.local.yml`.
7. **Immutable audit trail:** `AuditLog` → revoke `UPDATE/DELETE` from `gas_app`; add trigger-based audit (`AFTER UPDATE OR DELETE`) on financial tables capturing old/new row JSON, so even direct DB edits are traced.
8. **Period locking:** trigger that rejects INSERT/UPDATE/DELETE on financial rows whose `date` ≤ the agency's last approved closing date (mirrors the UI's "day closed" lock).
9. **Encryption at rest:** encrypt `twoFactorSecret` (and `PersonalAccount.accountNo`, any bank/ID fields) with existing `src/lib/encryption.ts` (AES-256-GCM); one-off migration script to encrypt existing values; enforce `ENCRYPTION_KEY` in production (already throws). Enable Postgres TLS + encrypted backups (S3 SSE / Drive).

**Verify:** SQL test script (`prisma/tests/constraints.sql`) that attempts violating inserts and expects errors; RLS test: with `app.agency_id = A`, `SELECT` from B's rows returns 0 and `UPDATE` affects 0.

### Phase 4 — Platform, sessions & monitoring (Weeks 5–6, parallelisable)

1. Rate limiting → Redis (or Postgres table) store; apply to: all auth endpoints incl. `mobile-login`, `mobile-refresh`, PIN, 2FA, backup codes, signup, demo request, customer portal lookup (prevents customer-code enumeration), upload routes, API v1 per key.
2. Account lockout after N failed logins (persisted `failedLoginCount`, `lockedUntil` on `User`) + admin notification.
3. On password/PIN/role change or deactivation: `revokeAllUserTokens` + blacklist current access token (verify `staff.ts` / `security-requests.ts` do this). `getSession` should reject tokens issued before `User.tokensValidAfter`.
4. `serverActions.allowedOrigins` set to production domain; review CORS for `/api/v1`.
5. CSP: remove `'unsafe-eval'`; move to nonce-based `script-src` (Next 16 supports nonces via proxy).
6. Error handling: generic error messages to client; full details only to Winston logs; never log passwords/OTP/tokens (add redaction formatter to `src/lib/logger.ts`).
7. Security events in `AuditLog`: login success/fail, permission denied (403), cross-tenant attempt, role/permission change, export/download, API key use.
8. Dependency & secret scanning in CI (`.github/workflows`): `npm audit --omit=dev`, gitleaks, and the new tests from Phases 1–3 as a required check.

---

## 4. Order of work & effort

| Phase | Effort | Depends on | Risk |
|---|---|---|---|
| 0 Emergency fixes | 1–2 days | — | Low |
| 1 Authorization layer + migrate actions/routes | ~1 week | 0 | Medium (role regressions → mitigated by matrix tests) |
| 2 Shared Zod schemas + server recomputation | ~2 weeks | 1 (`defineAction`) | Medium |
| 3a CHECK/unique/FK constraints | ~1 week | 2 (bad data stops coming in) | Medium (existing bad rows) |
| 3b RLS + DB roles | ~1 week | 1 (tenant client used everywhere) | Medium-High |
| 3c Float → Decimal | 1–2 weeks, per module | 2 | High |
| 3d Encryption at rest | 2 days | — | Low |
| 4 Platform & monitoring | ~1 week, parallel | 0 | Low |

Ship each phase on its own branch/PR; Phase 1 and 2 can be merged module-by-module (customers → sales/ledger → deliveries/godown → closings → salaries/expenses → admin/system-admin).

---

## Appendix A — mutating actions to fix first

**No session check (must become `server-only` helpers or get auth):**
`cashfree.activateSubscriptionFromPayment`, `notifications.{createNotification, notifyAdmins, notifyLeaveSubmitted, notifyLeaveReviewed, notifyRolesWithLink, notifyUserWithRoleLink}`, `personal-accounts.recalculateAccountBalance`, `api-gateway.validateApiKey`.
Intentionally public (keep, but add rate limit + Zod): `auth.verify2FALogin`, `twofa.verifyBackupCode`, `signup.signupAgencyAction`, `demo.submitDemoRequest`, `customer-portal.raiseComplaintFromPortal`.

**Session but no role/permission check — business records (need `requireAuth({ permission })`):**
`agency-account-sync.{syncExpenseToPersonalAccount, removeExpenseSync, removeSalarySync, syncCompanyPaymentToPersonalAccount, removeCompanyPaymentSync}`, `commercial-sales.createCommercialSale`, `credit-ledger.createCreditEntry`, `daily-stock-register.saveDailyStockAudit`, `deliveries.{createDeliveryRecord, createMultipleDeliveryRecords}`, `expenses.createExpense`, `godown.{createGodownEntry, recordGodownExit, addCylinderType}`, `gst-invoicing.createGstInvoice`, `office-transactions.createOfficeTransaction`, `payment-receipts.createPaymentReceipt`, `messaging.sendWhatsApp`, `cashfree.{createCashfreeOrder, verifyCashfreePayment}` (ADMIN only), `customers.getCustomerLinkedHistory`, `products.getProductLinkedHistory`.

**Self-service (session check is sufficient; confirm they only touch `session.userId`):**
`attendance.{punchIn, punchOut}`, `leave.{applyForLeave, cancelLeave}`, `profile.*`, `twofa.*`, `security-requests.*`, `notifications.markNotificationRead/markAllNotificationsRead`.

## Appendix B — high-risk forms for the validation-parity inventory
Commercial sales, credit ledger, office transactions, payment receipts, GST invoicing, daily closing + cash denomination counter, cashier verification, cylinder closing stepper, godown entry/exit & day-end, delivery records & delivery-count requests, expenses (employee + admin), salaries/advances/salary requests, personal accounts & transfers, staff management (role assignment), access management/RBAC editor, customer bulk import, system-admin agency/user forms.
