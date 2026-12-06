# Full-Site Security Audit and Implementation Plan (2026-12-05)

**Branch audited:** `security/hardening-phase-0-1`. This includes the uncommitted Phase 0–4 work.
**Companion document:** [SECURITY_HARDENING_PLAN.md](SECURITY_HARDENING_PLAN.md) covers V1–V26 and Phases 0–4, most of which are done. This audit checks that work again and covers areas it did not reach: infrastructure, public pages, sessions, storage, the mobile app, the PWA, backups and tooling. New findings continue the numbering from **V27**.

**Scope:** 295 server actions, 35 API routes and `src/proxy.ts`. All dashboard pages (6 roles plus system-admin), the public pages (landing, login, signup, demo, customer portal), `next.config.ts`, the Dockerfile and compose files, nginx, Postgres config, `deploy.sh`, the Android/Capacitor app, the service worker, `qa-platform/`, seed scripts, git history and dependencies.

---

## 1. Verdict

The application layer is in good shape after Phases 0–4:
- Every server action is guarded (`npm run security:check`: 295 of 295).
- Tenant isolation is enforced in the database by triggers.
- Inputs are validated with shared Zod schemas.
- Lockout and rate limits are stored in Postgres.
- PII is encrypted.
- No `$queryRawUnsafe` is used, and there are no unsafe HTML sinks.

The remaining risk is concentrated in four places:

1. **One file-access endpoint** can read from any S3 bucket the server's AWS key can reach (V27).
2. **Session handling details:** an open redirect, refresh tokens that are never revoked, and a token returned in JSON (V28–V30).
3. **Device and offline exposure:** the service-worker cache and Android backup/cleartext settings (V31, V32).
4. **Operations:**
   - There is **no database backup** (V33).
   - The production DB role script has not been applied.
   - The runtime is end-of-life (Node 20).
   - Secrets are still in git history (V2).

---

## 2. Coverage by attack type

| Attack / risk | Current protection | Status | Remaining gap |
|---|---|---|---|
| SQL injection | Prisma uses parameterised queries. Only 5 tagged `$queryRaw`/`$executeRaw` calls exist, all parameterised. No `*Unsafe` raw queries. | ✅ | — |
| Stored / reflected XSS | React escaping. The only `dangerouslySetInnerHTML` is a static theme script. Uploads are checked by magic bytes and re-encoded. Export MIME types are allow-listed. | ⚠️ | CSP still has `'unsafe-inline' 'unsafe-eval'` and `object-src data:` (V40). |
| CSRF | `SameSite=Lax` cookies. Next.js checks the Origin header on server actions. | ⚠️ | GET endpoints with side effects (V30). |
| Brute force / credential stuffing | Per-IP and per-account limits stored in Postgres. Lockout after 10 failures. 2FA. | ⚠️ | nginx's login limit misses server-action logins (V35). No CAPTCHA on signup (V34). |
| Session hijacking | RS256 JWTs, httpOnly cookies, `tokensValidAfter`, access-token blacklist. | ⚠️ | Refresh tokens are never revoked when the session rolls. Rotation is not atomic. A token is returned in a JSON body (V29, V30). |
| Open redirect / phishing | Delivery-photo redirect fixed in Phase 1. | ❌ | `silent-refresh` bypass with `%09` (V28, verified). |
| IDOR / cross-tenant access | `assertOwned`, DB triggers on 89 foreign keys, `CROSS_TENANT_ACCESS` audit events. | ❌ | S3 photo view (V27). RLS not enabled (open item). |
| Privilege escalation | Role read from the DB on every request. RBAC enforced on the server. SYSTEM_ADMIN cannot be assigned. | ✅ | — |
| SSRF | Outbound webhooks pinned to public IPs. Proof URLs restricted to Cloudinary. | ⚠️ | Client-chosen S3 bucket (V27). `qa-platform` open proxy (V42). |
| Malicious file upload | Magic bytes, sharp re-encode, size caps. | ✅ | — |
| DoS / resource exhaustion | nginx `limit_req`/`limit_conn`. Action body limit 25 MB. Bounded payloads. | ⚠️ | nginx accepts 100 MB everywhere. The RefreshToken table grows on every page load (V29, V35). |
| Sensitive data exposure | AES-256-GCM for PII and 2FA secrets. Logs redacted. | ❌ | Service-worker page cache (V31). Android `allowBackup` (V32). Customer data in git history (V2). Customer portal enumeration (V23). |
| Database compromise | Postgres on an internal-only Docker network. CHECK constraints. Append-only audit schema. | ❌ | **No backups** (V33). App still connects as the DB owner because `db-roles.sql` has not been run. No RLS. |
| Supply chain | CI runs gitleaks, `npm audit` (blocks on critical) and the type check. | ⚠️ | Node 20 is EOL. `npm install` instead of `npm ci`. `pgbouncer:latest` is unpinned. 6 high-severity transitive advisories (V36). |
| Ransomware / server loss | — | ❌ | No off-host database backup or tested restore (V33). |
| Monitoring / incident response | AuditLog security events, Winston logs. | ⚠️ | No alerting, no off-host log shipping, no runbook (Phase 8). |

---

## 3. New findings

Severity: **Critical** = exploitable now with serious impact. **High** = exploitable with real impact, or a missing safety net. **Medium** = exploitable under conditions or limited impact. **Low** = hardening.

| # | Severity | Location | Issue | Fix |
|---|---|---|---|---|
| **V27** | **High** | `src/app/api/delivery-photos/view/route.ts:47-70` | **Cross-bucket / cross-tenant S3 read.** Any logged-in user, including DELIVERY_BOY, controls `?bucket=` and the key. The server's AWS credentials stream the object back or presign it for 24 h. The only tenant check is `key.startsWith("agencies/") && !key.startsWith("agencies/{agencyId}/")`, so **any key outside `agencies/`, in any bucket the IAM key can read, is returned**. The check also mismatches the real key layout `agencies/{AgencyName}_{agencyId}/…` (`buildS3Key`), so an agency's own photos are rejected whenever it has a name. The object's `Content-Type` from S3 is served from our origin. | Ignore `bucket` and always use `DEFAULT_BUCKET`. Find the photo in `DeliveryRecord` by URL with `agencyId: ctx.agencyId`, or require the key to match `^agencies/([^/]+_)?{agencyId}/backups/` with no `..`. Allow-list image `Content-Type`. Shorten presigned URLs to 5 minutes. Restrict the IAM key to `s3:GetObject`/`PutObject` on that one bucket. |
| **V28** | **Medium** | `src/app/api/auth/silent-refresh/route.ts:84-89` | **Open redirect (verified).** `?next=/%09/evil.com` passes the `/` and `//` checks. `new URL()` strips the tab, giving `https://evil.com/`. The link is on our domain, so it is a good phishing lure ("session refreshed, log in again"). | Reject any `next` that contains control characters or `\`. Then check `new URL(next, req.url).origin === req.nextUrl.origin` and redirect to `pathname + search` only. Put this in one `safeRedirectPath()` helper used everywhere. |
| **V29** | **Medium** | `src/lib/auth.ts` `rollSessionForNext6Hours`, `validateAndRotateRefreshToken` | **Refresh tokens are never retired.** `/api/session` (every dashboard load) and `/api/auth/auto-login` create a new 7-day refresh token and leave the previous one valid. One stolen refresh token keeps working for 7 days even though the user is still active. The table grows without bound. Rotation is also find-then-update, so two concurrent requests can both redeem one token. Reuse of a revoked token is not detected. | Roll the session only when the access token is more than half expired. When rolling, revoke the refresh token from the `rt` cookie. Redeem atomically with `updateMany({ where: { jti, isRevoked: false } })` and require `count === 1`. Add a `familyId` column: reuse of a revoked token revokes the family and writes a `TOKEN_REUSE` audit event. The cron job deletes expired and revoked rows. |
| **V30** | **Medium** | `src/app/api/auth/auto-login/route.ts:58` | Returns the fresh **access token in the JSON body** (`token: rolled.accessToken`). `LoginForm` does not use it. Any XSS can read it, which defeats httpOnly. It also accepts GET, which changes state (rolls the session) and takes the email in the query string, which ends up in logs. | Remove `token` from the response. Accept POST only. Read the email from the body, or drop it because the session already identifies the user. |
| **V31** | **Medium** | `public/sw.js:62-74` | The service worker caches **every same-origin GET page**, including authenticated dashboards and RSC payloads with customer, salary and ledger data. Nothing clears the cache on logout. On a shared office PC or a delivery boy's phone, the next person can read the cache offline or through DevTools. | Cache only `/_next/static/*`, `/icons/*`, `/manifest.json` and `/offline`. Never cache responses whose `Cache-Control` is `private` or `no-store`. Call `caches.keys()` → `caches.delete()` on logout and when a session expires. |
| **V32** | **Medium** | `android/app/src/main/AndroidManifest.xml:5,10`, `build.gradle:21` | `allowBackup="true"`: WebView cookies, including refresh tokens, can be pulled with `adb backup` or restored to another device. `usesCleartextTraffic="true"` allows HTTP. `minifyEnabled false`. | Set `allowBackup="false"` and add `dataExtractionRules`. Set `usesCleartextTraffic="false"` and add a `network_security_config.xml` that allows only the production domain. Turn on R8 `minifyEnabled true`. Leave WebView debugging off in release builds. Restrict the Firebase API key in `google-services.json` to the app's package name and SHA-1. |
| **V33** | **High** | Infrastructure (no `pg_dump` or WAL archiving anywhere) | **There is no database backup.** Only delivery photos are backed up, to S3 and Drive. A disk failure, ransomware, a wrong migration or an accidental `db:clean` loses every agency's financial records. | Nightly `pg_dump -Fc` from the `gas_readonly` role, encrypted with `age`/GPG, sent to a separate S3 bucket with versioning and Object Lock (immutable for 30 days), and a different IAM key than the app's. Retention: 7 daily, 4 weekly, 12 monthly. Optionally add WAL archiving (`wal-g`) for point-in-time recovery. **Run a test restore every month.** |
| **V34** | **Medium** | `src/app/actions/signup.ts:45-141` | Public signup immediately creates an **ACTIVE agency** with an ADMIN user. There is no email or phone verification and no CAPTCHA; the only limit is 3 per IP per hour, and rotating IPs gets around it. This allows mass tenant creation, trial abuse, and storage/DB growth. | Create the agency as `PENDING_VERIFICATION` and send an email OTP or link. Add Cloudflare Turnstile or hCaptcha to signup, the demo request and the customer portal. Add a global daily signup cap with a SYSTEM_ADMIN alert. |
| **V35** | **Medium** | `nginx/nginx.conf` | (a) No `default_server` catch-all, so requests with any `Host` header reach the app (Host-header attacks, scanners). (b) Web login is a **server action POST to `/login`**, which goes through `location /`, not `/api/auth/`, so the 5 r/min login zone never applies. (c) `client_max_body_size 100M` at http and `/api/` level, while the largest legitimate body is 25 MB. (d) No CSP or `X-Permitted-Cross-Domain-Policies` on error pages generated by nginx itself. (e) `nginx/gasagency.conf` is a stale plain-HTTP config with `localhost` upstreams; deploying it by mistake drops TLS and the security headers. | Add `server { listen 443 ssl default_server; ssl_reject_handshake on; }` and a port-80 `return 444` default. Add `location = /login { limit_req zone=login burst=10; … }` and apply the same to `/signup` and `/customer/`. Set `client_max_body_size 1m` globally, with 25 MB only on upload routes and server-action pages. Delete `gasagency.conf`. Optionally put Cloudflare (WAF plus DDoS protection) in front; if you do, trust only CF IP ranges for `X-Real-IP` via `set_real_ip_from`. |
| **V36** | **Medium** | `Dockerfile`, `docker-compose.yml` | `node:20-alpine` reached **end of life on 2026-04-30** and gets no security patches. `npm install` (not `npm ci`) can pull versions not in the lockfile. `edoburu/pgbouncer:latest` is unpinned (supply-chain risk). The app container is not `read_only`. `COPY . .` puts `qa-platform/`, `scripts/`, `android/` and `playstore-assets/` into the build stage. | Use `node:22-alpine` or `node:24-alpine`, pinned by digest. Use `npm ci --omit=dev` in the runner deps stage. Pin pgbouncer and postgres by digest. Add `read_only: true`, `cap_drop: [ALL]` and keep `tmpfs: /tmp`. Extend `.dockerignore` with `qa-platform android playstore-assets resources scripts tests docs *.jks *.keystore`. Add Dependabot or Renovate for images and npm. |
| **V37** | **Low** | `prisma/seed.ts:160,172` | Hard-coded `superadmin123` / `admin123` with no production guard. Running `db:seed` against production once creates a platform-wide SYSTEM_ADMIN with a public password. | Exit if `NODE_ENV === "production"` unless `ALLOW_SEED=1`. Generate random passwords and print them once. |
| **V38** | **Low** | `.env.production.example` (local file, untracked) | The "example" file holds values that look real: a DB password, a JWT private key, an `ENCRYPTION_KEY` and a `CRON_SECRET`. Example files get copied and shared. | If these are the live production values, **rotate** them. Replace the file contents with `<placeholder>` values. Keep real values only on the server, or in a secret manager. |
| **V39** | **Medium** | `src/app/actions/customer-portal.ts` (V23, still open) | Customer codes are short and often sequential (from import). The 30-per-15-minutes limit is **per IP**, so distributed enumeration still returns name, phone, address and balance for every customer of every agency. | Product decision needed. Recommended: the portal link carries an unguessable token (`Customer.portalToken`, 128-bit, can be rotated) instead of the code, or an OTP to the registered phone. Also add a global, non-per-IP lookup cap and CAPTCHA after 3 misses. |
| **V40** | **Low** | `next.config.ts` CSP | `object-src 'self' blob: data:` allows plugin/object injection. There is no `form-action` (an injected form can post credentials off-site). `'unsafe-inline'` remains in `script-src`. | `object-src 'none'`, `form-action 'self' https://*.cashfree.com`, `upgrade-insecure-requests`. Keep the nonce-based `script-src` on the roadmap (open item from Phase 4). Add `report-to` so violations are logged. |
| **V41** | **Low** | `src/app/api/inngest/route.ts`, env templates | `INNGEST_SIGNING_KEY` and `INNGEST_EVENT_KEY` are in no env template. In cloud mode the scheduled jobs (stock snapshot, reminders, photo backup) silently fail. If `INNGEST_DEV=1` ever reaches production, `/api/inngest` accepts unsigned function calls. | Add both keys to `.env.production.example` and make startup fail if they are missing in production. Make sure `INNGEST_DEV` is never set in production. |
| **V42** | **Low** | `qa-platform/server.js:29-60,441` | Unauthenticated **open HTTP proxy**: fetches any `?target=` (including `http://169.254.169.254`, internal Docker hosts and `localhost`), sends `Access-Control-Allow-Origin: *`, and listens on `0.0.0.0`. Harmless on a laptop, but full SSRF if it ever runs on the VPS. | Bind to `127.0.0.1`. Allow-list the target hosts (production domain only). Exclude it from the Docker context. Better, move it to its own repository. |
| **V43** | **Low** | `src/proxy.ts:177-180` | The matcher skips **any path ending in `.png` or `.svg`**. For dynamic routes (`/admin/accounts/[accountId]`, `/system-admin/agencies/[id]`, `/customer/[code]`) the proxy's auth step is skipped. Those pages check auth themselves today, so this is not exploitable, but one future page without that check would be. | Match static files by location only (`icons/`, `images/`, `/*.png` at the root). Also add `requirePageAccess` to the 8 pages that have no server-side check (`admin/access-management`, `admin/regulators`, the profile pages). |
| **V44** | **Low** | `src/lib/auth.ts:250`, `LoginForm.tsx:62` | The `last_active_email` cookie is not httpOnly, and the email is sent in a GET query string, so it lands in nginx access logs. | Make the cookie httpOnly. Have the auto-login check read it on the server. |
| **V45** | **Low** | `credit-ledger.ts:116`, `tax-summary.ts:287` | `error.message` is returned to the client, which can expose Prisma and table details. | Return a generic message and log the details. |
| **V46** | Info | Google Maps key, `google-services.json` | Public by design, but they can be abused if not restricted. | Maps key: HTTP-referrer restriction to the production domain plus API restriction. Firebase key: Android app restriction. |

### Carry-over items from the earlier plan that are still open and still important
- **V2: signing key and customer-data logs in git history** (confirmed: `release-key.jks`, `logs/gasagency_logs_2026072*.log`, `logs/backup-before-clean-*.json`). If the repository has ever been shared, pushed to a fork, or cloned by anyone outside the core team, treat this data as leaked. Rotate the Play upload key, then purge the history with `git filter-repo` (this needs a force-push and everyone re-cloning).
- **`prisma/sql/db-roles.sql` not applied.** The app still connects as the DB owner, so SQL access gained through any future bug could disable the triggers and CHECK constraints.
- **RLS**, **Float → Decimal**, **period locking** and **nonce CSP**, as listed in the companion plan.

---

## 4. Implementation plan

The phases continue from the companion plan, which ends at Phase 4. Each phase is its own PR.

### Phase 5: Immediate fixes (1–2 days, code only)
1. **V27** Photo view: drop the `bucket` param, validate the key against the caller's agency folder (`([^/]+_)?{agencyId}`), allow-list the content type, presign for 5 minutes. Add a regression test for: a foreign key, a non-`agencies/` key, a `bucket=` override, and an own-agency key with a name prefix (must succeed).
2. **V28** Add a `safeRedirectPath()` helper in `src/lib/server/crypto-utils.ts`. Use it in `silent-refresh`, the proxy `next` builder and any `?redirect=`/`?next=` reader. Unit-test it with `/%09/x`, `/%0a/x`, `/\x`, `//x`, `https://x` and `/ok?a=b`.
3. **V30** Auto-login: POST only, no token in the body.
4. **V29** Session rolling: revoke the previous refresh token, redeem atomically, roll only when more than half the lifetime has passed, add a cleanup job. *(The `familyId` reuse detection can follow in Phase 6.)*
5. **V31** Service worker: cache static files only. Clear caches on logout and in `SessionGuard` on expiry. Bump `CACHE_NAME` so existing caches are deleted on activate.
6. **V45** Generic error messages. **V37** Seed guard. **V40** Small CSP additions (`object-src 'none'`, `form-action`).
7. Add a rule to `scripts/check-action-auth.mjs` that flags `NextResponse.redirect(` built from a request parameter without `safeRedirectPath`.

**Verify:** `npm run security:check`, `test:validation`, `test:rbac` and `test:db` all pass. Manually check: the redirect payloads land on `/`; a DELIVERY_BOY gets 403 for `?bucket=other`; after logout, DevTools → Application → Cache Storage contains no dashboard HTML.

### Phase 6: Sessions, signup and the public surface (about 1 week)
1. Refresh-token families plus reuse detection, with a `TOKEN_REUSE` audit event that alerts the user and the agency admin (V29).
2. Signup verification: a `PENDING_VERIFICATION` status, email OTP, Turnstile on signup, demo and portal, and a global signup cap (V34).
3. Customer portal tokens: a `Customer.portalToken` column with a migration and backfill, links built from the token, codes kept only for staff search. Then add the deferred `customerCode` unique-per-agency constraint (V39 / V23).
4. Add `requirePageAccess` to the 8 pages without a server-side check. Tighten the proxy matcher (V43).
5. `last_active_email` becomes httpOnly; remove the email from the query string (V44).
6. Add "Active sessions" to the profile page (from `RefreshToken` rows: device, IP, last used) with a "sign out other devices" button that calls `revokeAllSessions`.

### Phase 7: Infrastructure and database operations (about 1 week; needs server access)
1. **Database backups (V33), the top priority in this phase:** a backup container or cron for `pg_dump` → encrypt → S3 with Object Lock, using a separate IAM user that can only write. Alert if a backup is older than 26 h. Write a restore runbook and do a test restore.
2. **Least-privilege DB:** run `prisma/sql/db-roles.sql`. Switch the app's `DATABASE_URL` to `gas_app`. Run `prisma migrate deploy` in `deploy.sh` as `gas_migrator` (a separate `MIGRATE_DATABASE_URL`).
3. Run the encryption backfills: `scripts/encrypt-2fa-secrets.ts --apply` and `scripts/encrypt-pii-fields.ts --apply`. Back up first.
4. **nginx (V35):** default servers, a login rate limit on `/login`, `/signup` and `/customer/`, body-size limits per location, delete `gasagency.conf`. Optionally use Cloudflare for WAF/DDoS with `set_real_ip_from` limited to CF ranges and the origin firewall open to Cloudflare only.
5. **Container hardening (V36):** Node 22/24 pinned by digest, `npm ci`, pinned images, `read_only` with `cap_drop: ALL`, a stricter `.dockerignore`, Dependabot/Renovate.
6. **Host hardening:** SSH key-only login with root login off, `ufw` allowing only 22/80/443, `fail2ban` reading the nginx logs, `unattended-upgrades`, Docker logs off-host.
7. **Secrets:** rotate anything that was in `.env.production.example` (V38) and the Play upload key (V2). Purge git history (V2, owner decision). Restrict the IAM keys (V27), Maps and Firebase keys (V46). Add the Inngest keys (V41).
8. **Android (V32):** `allowBackup=false`, no cleartext, network security config, R8 on. Rebuild and upload to Play.

### Phase 8: Monitoring and incident response (ongoing)
1. Send `AuditLog` security events (`LOGIN_FAILED` spikes, `ACCOUNT_LOCKED`, `CROSS_TENANT_ACCESS`, `TOKEN_REUSE`, `PERMISSIONS_CHANGED`, SYSTEM_ADMIN impersonation) to a daily digest and real-time alerts (email or Telegram) for SYSTEM_ADMIN.
2. Uptime and TLS-expiry monitoring for `/api/health`. Alert when a backup is overdue.
3. A one-page incident runbook:
   - Revoke all sessions (`tokensValidAfter` for every user).
   - Rotate the JWT keys (the `JWT_KEY_ID` bump is already supported).
   - Put agencies into maintenance mode.
   - Restore from backup.
   - Notify affected agencies.
4. Quarterly: `npm audit` review, a dependency upgrade sprint, re-running this audit checklist, and an external penetration test before any large onboarding.

### Still scheduled from the companion plan
RLS plus the `ctx.db` migration, Float → Decimal, period locking, nonce-based CSP, and the role × action integration test matrix. Do these after Phases 5–7.

---

## 5. Priority order (what to do first)

| Order | Item | Why first |
|---|---|---|
| 1 | V33 database backups | The only finding where a single event could permanently destroy every customer's data. |
| 2 | V27 S3 photo view | Exploitable today by any logged-in employee. |
| 3 | `db-roles.sql`, rotate leaked secrets, purge history (V2, V38) | Turns DB-level protections from "on paper" into enforced, and closes known leaks. |
| 4 | V28–V31 session and redirect fixes | Low effort, removes phishing and session-theft paths. |
| 5 | V34, V39 signup and portal | Needs small product decisions. |
| 6 | V35, V36, V32 infra, containers, Android | Hardening; schedule with the next deploy. |
| 7 | Phase 8 and companion carry-overs | Ongoing. |

---

## 6. Implementation status (verified against the code, 2026-12-05)

Checks run: `tsc --noEmit` ✅, `security:check` ✅ (300 actions guarded), `test:validation` ✅ 140/140, `test:rbac` ✅ 22/22, `test:db` ⚠️ 20/21. The one failure happens because the local database is missing migration `20261205120000_phase6_sessions_signup_portal` (`prisma migrate status`); it is not a code bug. Not run: `next build`, the browser pass and the Docker image builds.

### 6.1 Finding-by-finding

| # | Status | Notes |
|---|---|---|
| V27 S3 photo view | ✅ Done | Bucket fixed to `DEFAULT_BUCKET`; key must match `agencies/(Name_)?{agencyId}/backups/`; content type allow-listed; presigned links last 5 minutes. *Ops:* restrict the IAM key to that bucket. |
| V28 Open redirect | ✅ Done | `safeRedirectPath()` is used in silent-refresh and the proxy, and the CI gate checks for it. |
| V29 Refresh tokens | ⚠️ Done, with 2 defects | Old token revoked on roll, atomic redeem, families, `TOKEN_REUSE` audit, cleanup cron are all present. **M1** and **M2** below are still open. |
| V30 Auto-login token | ✅ Done | POST only; no token in the body. |
| V31 SW cache | ✅ Done | Static files only; `private`/`no-store` responses skipped; caches cleared on logout and expiry (Navbar, SessionGuard, SystemAdminSidebar). |
| V32 Android | ✅ Code done | `allowBackup=false`, backup/extraction rules, no cleartext, network security config, R8. *Ops:* rebuild, upload to Play, restrict the Firebase key. |
| V33 DB backups | ⚠️ Partly done | Backup, restore and freshness scripts, runbook and compose service exist. **M3**, **M4** and **M5** are still open. |
| V34 Signup | ⚠️ Done, with 1 gap | `PENDING_VERIFICATION`, email OTP, Turnstile and a global daily cap are in place. **M6** is still open. |
| V35 nginx | ✅ Done | Default servers with `ssl_reject_handshake`; rate limits on `/login`, `/signup` and `/customer/`; per-location body limits; `gasagency.conf` deleted. Cloudflare is optional (commented out). |
| V36 Containers | ⚠️ Mostly done | Node 22, `npm ci`, pinned pgbouncer tag, `read_only`, `cap_drop`, Dependabot. Image **digests are not pinned** (only a comment). `npm ci --legacy-peer-deps` hides peer conflicts. |
| V37 Seed guard | ✅ Done | |
| V38 Example env | ✅ Done | Placeholders only. *Ops:* rotate the values that were in the file. |
| V39 Customer portal | ⚠️ Done, with 2 defects | `portalToken`, a per-agency unique `customerCode`, global caps, Turnstile and Rotate Link are in place. **M7** and **M8** are still open. |
| V40 CSP | ⚠️ Partly done | `object-src 'none'`, `form-action` and `upgrade-insecure-requests` are added. **`report-to` is missing.** `'unsafe-inline'`/`'unsafe-eval'` remain until the nonce CSP work. |
| V41 Inngest | ✅ Done | Production startup and the route refuse to run without both keys. |
| V42 qa-platform | ✅ Done | Binds to `127.0.0.1`, host allow-list, excluded from the Docker context. |
| V43 Proxy matcher / page guards | ✅ Done | The matcher no longer skips nested `*.png` paths; every dashboard page has a server-side check. |
| V44 Email cookie | ✅ Done | httpOnly, and no longer in the query string. |
| V45 Error leaks | ✅ Done | |
| V46 API key restrictions | ⏳ Ops | Done in the Google Cloud and Firebase consoles; can't be verified from the repo. |
| Phase 8 monitoring | ✅ Code done | Security digest and alerts, health/TLS monitor, incident-response script, VPS hardening script. *Ops:* schedule them on the server. |

### 6.2 Missing or defective items (to fix)

| ID | Severity | Item | Location | Fix |
|---|---|---|---|---|
| **M7** | **High (feature broken)** | The **customer portal can't be reached**: `/customer/*` is not in the proxy's `PUBLIC_PATH_PREFIXES`, so customers without a login are redirected to `/login`. | `src/proxy.ts:23` | Add `"/customer/"` to `PUBLIC_PATH_PREFIXES`. The page and actions already do their own token and rate checks. |
| **M3** | **High** | **The backup image can't be built:** `.dockerignore` excludes `scripts`, but `Dockerfile.backup` copies `scripts/backup-db.sh` and `check-backup-freshness.sh`. | `.dockerignore:43`, `Dockerfile.backup:9-10` | Add `!scripts/backup-db.sh` and `!scripts/check-backup-freshness.sh` after the `scripts` line, or give the backup image its own `Dockerfile.backup.dockerignore`. |
| **M1** | **Medium** | **Refresh-token reuse false positives.** When several requests with an expired access token reach silent-refresh at the same time (prefetches, two tabs, or `/api/session` rolling while a refresh is in flight), the losers see an already-revoked token. They then revoke the whole family, which **logs the user out and sends `SECURITY_ALERT` notifications to the admins**. | `src/lib/auth.ts` `validateAndRotateRefreshToken` | Add a grace window: if `revokedAt` is less than about 30 s ago, return `valid:false` **without** revoking the family or alerting. Treat it as reuse only after the window. |
| **M2** | Low | The roll threshold is hard-coded to 3 h, but production uses `JWT_ACCESS_TOKEN_EXPIRY=15m`. So every `/api/session` call rolls the session (a bcrypt hash plus DB writes on each dashboard load) and makes M1 more likely. | `api/session/route.ts:39`, `api/auth/auto-login/route.ts` | Roll when `now > iat + (exp − iat)/2`, using the token's own `iat`/`exp`. |
| **M4** | **High (ops)** | Backups are **not scheduled**. `db-backup` is a manual `--profile ops` service, `deploy.sh` installs no cron, and no backup or test restore has run yet. | `docker-compose.yml:157`, `deploy.sh` | Have `deploy.sh` install the nightly backup cron and the hourly freshness-check cron (the same way it does certbot). Run the first backup and a test restore. |
| **M5** | Medium | `deploy.sh` and `docker-deploy.sh` **fall back to `DATABASE_URL`** when `MIGRATE_DATABASE_URL` is missing, so production can quietly keep running migrations as the app user or owner. | `deploy.sh:58`, `scripts/docker-deploy.sh:31` | Fail the deploy (`exit 1`) when `MIGRATE_DATABASE_URL` is unset in production. |
| **M6** | Medium | **Turnstile fails open**: when `TURNSTILE_SECRET_KEY` is unset, verification is skipped. Nothing at production startup checks for it (`instrumentation.ts` checks only the Inngest keys). Same for `RESEND_API_KEY`, which signup OTP needs. | `src/lib/server/turnstile.ts`, `src/instrumentation.ts` | Extend the production startup check to `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `RESEND_API_KEY`, or fail closed when `NODE_ENV=production`. |
| **M8** | Low | Customers created through `scripts/import-customers.ts` (`createMany`) and `prisma/seed.ts` get the schema default `@default(cuid())`. cuid is partly time- and counter-based, not 128-bit random. The validator also accepts 25-character cuid tokens. | `prisma/schema.prisma:499` | Change the default to `@default(dbgenerated("replace(gen_random_uuid()::text, '-', '')"))` (migration). Rotate existing cuid-format tokens. Once none are left, accept only the 32-hex format. |
| **M9** | Low | Signup OTP hash is plain SHA-256 of email + 6 digits. With database read access it can be reversed offline in milliseconds. | `src/app/actions/signup.ts:46` | Use an HMAC with a server secret (`ENCRYPTION_KEY`-derived). |
| **M10** | Low | No CSP `report-to` / `Reporting-Endpoints`, so violations (XSS attempts, a blocked Cashfree or Maps script) go unseen. | `next.config.ts` | Add a `/api/csp-report` route (rate-limited, logged) and the `report-to` directive. |
| **M11** | Low | Container images are pinned by tag, not by digest. | `Dockerfile`, `docker-compose.yml` | Pin `node:22-alpine@sha256:…`, postgres, pgbouncer and nginx. Let Dependabot update the digests. |
| **M12** | Process | **All Phase 0–8 work is uncommitted** on `security/hardening-phase-0-1` (about 200 modified files). One bad checkout or reset loses it. | git | Commit in logical chunks and open a PR. Make the `security.yml` checks required on `main`. |

### 6.2a Resolution of M1–M12 (2026-12-06)

| ID | Status | What changed | Verified by |
|---|---|---|---|
| M7 | ✅ Fixed | `"/customer/"` added to `PUBLIC_PATH_PREFIXES` in `src/proxy.ts`. | Smoke test on `next start`: `/customer/<token>` → 200; `/admin` without a session still → 307 `/login`. |
| M3 | ✅ Fixed, image build not run | `.dockerignore`: `scripts/*` plus `!scripts/backup-db.sh` and `!scripts/check-backup-freshness.sh`. `Dockerfile.backup` also pre-creates `/var/lib/gasagency-backup` owned by `backup`. Without that, the named volume is root-owned and the success marker can never be written. | `docker compose config` OK. **`docker build -f Dockerfile.backup .` not run (Docker daemon not running here); run it once before deploying.** |
| M1 | ✅ Fixed | `validateAndRotateRefreshToken` returns `concurrentRotation` (no family revoke, no alert) when the token was rotated ≤ 30 s ago (`REFRESH_ROTATION_GRACE_MS`) or when it loses the atomic claim. `silent-refresh` then redirects to the safe target without touching cookies; `/api/auth/refresh` and `mobile-refresh` return 409 `{retry:true}`. `rollSessionForNext6Hours` claims the old token atomically and issues nothing if a parallel request already rolled it, so no orphaned valid tokens. | `test:db`: 5 parallel redemptions → exactly 1 valid, 4 `concurrentRotation`, sibling not revoked, no `TOKEN_REUSE`. Replay after the window → family revoked + 1 `TOKEN_REUSE`. Forged token → plain `valid:false`. |
| M2 | ✅ Fixed | `shouldRollSession()` rolls at half of the token's own `exp − iat`. `SessionPayload` now carries `iat`. Used by `/api/session` and `/api/auth/auto-login`. | `test:db`: 15 m and 6 h token cases; missing claims → roll. |
| M4 | ✅ Fixed (runs at next deploy) | `deploy.sh` builds the backup image and idempotently installs three crons: nightly backup 02:15, hourly freshness check (**run inside the backup image** so it reads the same volume), and the 5-minute health/TLS monitor. It warns if the backup env vars are missing. Runbook updated. | `bash -n deploy.sh`. **First real backup + test restore: owner, on the server.** |
| M5 | ✅ Fixed | `deploy.sh` and `scripts/docker-deploy.sh` exit 1 when `MIGRATE_DATABASE_URL` is unset. `ALLOW_OWNER_MIGRATIONS=1` is a logged one-time bootstrap override for before `db-roles.sql` has run. | `bash -n` on both. |
| M6 | ✅ Fixed | `verifyTurnstileToken` fails closed in production when the secret is missing. Only the public forms are affected; staff can still log in. Startup logs `[SECURITY CONFIG] Missing in production: …` for the Turnstile, Resend and `EMAIL_FROM` keys. | Smoke test: warning printed on `next start`. |
| M8 | ✅ Fixed | Migration `20261205140000_portal_token_db_default`: Postgres default `replace(gen_random_uuid()::text,'-','')` for every insert path (incl. `createMany` import and seed); rotates any non-32-hex token; adds CHECK `Customer_portalToken_format_chk`. Schema uses a matching `dbgenerated(...)`. Validator accepts 32-char lowercase hex only. | Applied locally; `prisma migrate diff` empty; 0 weak tokens remain; `test:db` confirms the default and the CHECK; `test:validation` cases updated. |
| M9 | ✅ Fixed | Signup OTP stored as `hmacHex("signup-otp:v2", email:otp)`, keyed with the server signing secret (new `hmacHex` helper in `crypto-utils`). Codes issued under the old hash just need a resend (15-min TTL). | Type check; signup flow unchanged otherwise. |
| M10 | ✅ Fixed | New public `POST /api/csp-report`: rate-limited (30/min/IP), 16 KB cap, whitelisted fields only, query strings stripped, always 204. CSP has `report-uri` + `report-to csp-endpoint`, plus a `Reporting-Endpoints` header. | Smoke test: headers present; report → 204 and logged as `csp_violation`, with `?token=…` stripped. |
| M11 | ✅ Fixed | `node:22-alpine`, `postgres:16-alpine`, `edoburu/pgbouncer:1.22.1-p0` and `nginx:1.27-alpine` pinned by `@sha256` digest (resolved from the registry 2026-12-05). Dependabot gains the `docker-compose` ecosystem. `--legacy-peer-deps` removed: Dockerfile and all workflows now use plain `npm ci`. | `npm ci --dry-run` succeeds without the flag (only peer *warnings* from inngest's OpenTelemetry). |
| M12 | ✅ Done | Committed on `security/hardening-phase-0-1` in logical commits (see git log). Not pushed. | `git log` |

**Full run after the fixes:** `tsc` ✅, `security:check` ✅ (300), `test:validation` ✅ 140/140, `test:rbac` ✅ 22/22, `test:db` ✅ 26/26, `next build` ✅. Smoke test on `next start` ✅ (portal reachable, admin protected, CSP reporting, open-redirect payload → `/session-expired`, `GET /api/auth/auto-login` → 405).

### 6.2b Database controls mapped to ISO/IEC 27001:2022 (2026-12-06)

The database controls are mapped clause by clause in [DB_SECURITY_ISO27001.md](DB_SECURITY_ISO27001.md). Run `SELECT * FROM audit.security_posture()` to check them; it also runs hourly and on every deploy. This round added:

- a SHA-256 hash chain over the audit trail, with an anchor kept outside the database
- Customer and Agency in the audit trail, with secrets excluded
- `pg_hba.conf` (SCRAM only, internal network only), and PgBouncer switched to SCRAM
- DDL and error logging, plus session timeouts for each role
- a locked-down migrator role
- encryption of the WhatsApp API key

It also fixed two deploy defects:

- `listen_addresses` was missing from the custom `postgresql.conf`, so PgBouncer could not reach Postgres.
- The migration step ran in the app container, which cannot reach `postgres:5432` and has no pinned Prisma CLI. A new `migrate` job replaces it.

### 6.3 Ops tasks that can't be checked from the repo (owner / server)
1. ~~Apply migration `20261205120000_phase6_sessions_signup_portal` locally~~ (done locally on 2026-12-06, together with `20261205140000_portal_token_db_default`). **Production:** `prisma migrate deploy` runs it during deploy. It aborts with a list if any agency has duplicate `customerCode` values; deduplicate those first.
2. Run `docker build -f Dockerfile.backup .` once (M3 check) and set the backup env vars (`BACKUP_DATABASE_URL`, `BACKUP_S3_BUCKET`, `AGE_RECIPIENT_PUBLIC_KEY`, `BACKUP_ALERT_WEBHOOK_URL`) before the first deploy that installs the crons.
3. Run `prisma/sql/db-roles.sql` and set `DATABASE_URL` (gas_app), `MIGRATE_DATABASE_URL` (gas_migrator) and `BACKUP_DATABASE_URL` (gas_readonly).
4. Run `scripts/encrypt-2fa-secrets.ts --apply` and `scripts/encrypt-pii-fields.ts --apply`, after a backup.
5. Rotate secrets: DB passwords, JWT keys (bump `JWT_KEY_ID`), `ENCRYPTION_KEY` (re-encrypt), `CRON_SECRET`, Cashfree, AWS, Google Drive.
6. **V2 history purge:** `release-key.jks` is still in history (commit `964b5ee`), along with the log and backup JSON files. Rotate the Play upload key, then `git filter-repo`, force-push, and have everyone re-clone.
7. Restrict the IAM keys (V27, V33), the Maps key and the Firebase key (V46). Set the Turnstile, Resend and Inngest keys.
8. Run `scripts/harden-vps.sh` (UFW, fail2ban, SSH keys only, unattended upgrades). (`deploy.sh` now schedules `monitor-health-and-tls.sh`.)
9. Rebuild the Android app and upload it to Play (V32).

### 6.4 Still deferred from the companion plan (not started)
| Item | Measured now |
|---|---|
| RLS + `ctx.db` migration | 0 RLS policies; 169 files under `src/app` still import the global `prisma`. |
| Float → Decimal | 125 `Float` columns, 0 `Decimal`. |
| Period locking | Not started (needs a product decision). |
| Nonce-based CSP | Not started (`'unsafe-inline'`/`'unsafe-eval'` remain). |
| Role × action integration test matrix | Not started (only unit-level RBAC tests). |

---

## 7. Re-audit checklist (run before each release)

- [ ] `npm run security:check`, `test:validation`, `test:rbac` and `test:db` pass. The CI `security.yml` checks are required on `main`.
- [ ] `npm audit --omit=dev` shows 0 critical. The high-severity findings are reviewed.
- [ ] No new `"use server"` export without `getAuthorizedSession`/`requireAuth` (the gate enforces this).
- [ ] No new redirect built from a request parameter without `safeRedirectPath`.
- [ ] No new `prisma.*` query in an action without an `agencyId` filter, or else `ctx.db` is used.
- [ ] Every new upload goes through `src/lib/server/uploads.ts`.
- [ ] Every new public endpoint has a rate limit plus Zod validation, and CAPTCHA if it creates data.
- [ ] Backups: the last successful backup is under 24 h old, and the last test restore is under 31 days old.
- [ ] `gitleaks` is clean. No `.env*`, `*.jks`, `*.keystore` or `logs/` files are tracked.
