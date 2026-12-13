/**
 * Unit tests for RBAC permission precedence (Phase 1), PII/bank encryption at rest
 * (Phase 3 V24), and silent-refresh / photo redirect guards.
 *
 * Run: npm run test:security
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Role } from "../src/generated/prisma";
import { evaluatePermission } from "../src/lib/rbac";
import {
  decryptAccountPii,
  decryptField,
  decryptUserPii,
  encryptField,
} from "../src/lib/encryption";
import { buildRedirectUrl, getRequestOrigin, safeRedirectPath } from "../src/lib/redirect-utils";
import { getPhotoDisplayUrl, getPhotoFullResUrl, isGoogleDriveUrl } from "../src/lib/photo-utils";
import {
  PRESIGNED_PHOTO_TTL_SECONDS,
  sanitizePhotoContentType,
  validateAgencyPhotoKey,
} from "../src/lib/server/photo-view";
import { verifyTurnstileToken } from "../src/lib/server/turnstile";
import {
  checkBackupFreshnessFromDisk,
  DIGEST_SECURITY_EVENTS,
  REALTIME_SECURITY_EVENTS,
} from "../src/lib/server/security-alerts";

describe("RBAC evaluatePermission precedence", () => {
  const baseUser = {
    isActive: true,
    role: Role.STAFF,
    agencyId: "agency_1",
    customRoleId: "custom_1",
  };

  it("denies null or inactive users", () => {
    assert.equal(
      evaluatePermission({ user: null, resource: "customers", action: "read", rolePermissions: [], userPermissions: [] }),
      false
    );
    assert.equal(
      evaluatePermission({
        user: { ...baseUser, isActive: false },
        resource: "customers",
        action: "read",
        rolePermissions: [],
        userPermissions: [],
      }),
      false
    );
  });

  it("allows ADMIN and SYSTEM_ADMIN unconditionally", () => {
    assert.equal(
      evaluatePermission({
        user: { ...baseUser, role: Role.ADMIN },
        resource: "anything",
        action: "delete",
        rolePermissions: [{ role: Role.ADMIN, resource: "anything", action: "delete", isAllowed: false }],
        userPermissions: [{ resource: "anything", action: "delete", isAllowed: false }],
      }),
      true
    );
    assert.equal(
      evaluatePermission({
        user: { ...baseUser, role: Role.SYSTEM_ADMIN, agencyId: null },
        resource: "agency",
        action: "delete",
        rolePermissions: [],
        userPermissions: [],
      }),
      true
    );
  });

  it("precedence: user override > custom role > base role > default matrix", () => {
    // 1. Default matrix allows STAFF customers:read, denies customers:delete
    assert.equal(
      evaluatePermission({ user: baseUser, resource: "customers", action: "read", rolePermissions: [], userPermissions: [] }),
      true
    );
    assert.equal(
      evaluatePermission({ user: baseUser, resource: "customers", action: "delete", rolePermissions: [], userPermissions: [] }),
      false
    );

    // 2. Base role override grants customers:delete
    const baseRoleGrants = [{ role: Role.STAFF, resource: "customers", action: "delete", isAllowed: true }];
    assert.equal(
      evaluatePermission({ user: baseUser, resource: "customers", action: "delete", rolePermissions: baseRoleGrants, userPermissions: [] }),
      true
    );

    // 3. Custom role override beats base role override
    const customDenies = [
      ...baseRoleGrants,
      { role: "custom_1", resource: "customers", action: "delete", isAllowed: false },
    ];
    assert.equal(
      evaluatePermission({ user: baseUser, resource: "customers", action: "delete", rolePermissions: customDenies, userPermissions: [] }),
      false
    );

    // 4. Per-user override beats custom role and base role overrides
    assert.equal(
      evaluatePermission({
        user: baseUser,
        resource: "customers",
        action: "delete",
        rolePermissions: customDenies,
        userPermissions: [{ resource: "customers", action: "delete", isAllowed: true }],
      }),
      true
    );
  });

  it("tabs default to allowed unless denied by base/custom/user override", () => {
    assert.equal(
      evaluatePermission({ user: baseUser, resource: "salaries", action: "tab:Bonuses", rolePermissions: [], userPermissions: [] }),
      true
    );
    assert.equal(
      evaluatePermission({
        user: baseUser,
        resource: "salaries",
        action: "tab:Bonuses",
        rolePermissions: [{ role: "custom_1", resource: "salaries", action: "tab:Bonuses", isAllowed: false }],
        userPermissions: [],
      }),
      false
    );
    assert.equal(
      evaluatePermission({
        user: baseUser,
        resource: "salaries",
        action: "tab:Bonuses",
        rolePermissions: [{ role: "custom_1", resource: "salaries", action: "tab:Bonuses", isAllowed: false }],
        userPermissions: [{ resource: "salaries", action: "tab:Bonuses", isAllowed: true }],
      }),
      true
    );
  });
});

describe("PII / bank encryption helpers", () => {
  it("encryptField/decryptField round-trips and handles legacy plaintext", () => {
    // Only test cipher round-trip if ENCRYPTION_KEY is configured in env
    if (process.env.ENCRYPTION_KEY && /^[0-9a-fA-F]{64}$/.test(process.env.ENCRYPTION_KEY)) {
      const enc = encryptField("123456789012");
      assert.ok(enc && enc !== "123456789012");
      assert.equal(enc.split(":").length, 3);
      assert.equal(decryptField(enc), "123456789012");
    }
    // Legacy plaintext falls back cleanly
    assert.equal(decryptField("SBIN0001234"), "SBIN0001234");
    assert.equal(decryptField(null), null);

    const u = decryptUserPii({ id: "u1", bankAccountNo: "123456789", ifscCode: "SBIN0001234", aadhaarNo: null, panNo: "ABCDE1234F" });
    assert.equal(u.bankAccountNo, "123456789");
    assert.equal(u.panNo, "ABCDE1234F");

    const a = decryptAccountPii({ id: "a1", accountNo: "9876543210", ifscCode: "HDFC0000123" });
    assert.equal(a.accountNo, "9876543210");
  });
});

describe("Phase 5 V28 safeRedirectPath", () => {
  const base = "https://app.gasagency.example";

  it("blocks control chars, backslashes, protocol-relative and external URLs", () => {
    assert.equal(safeRedirectPath("/%09/x", base), "/");
    assert.equal(safeRedirectPath("/%0a/x", base), "/");
    assert.equal(safeRedirectPath("/\\x", base), "/");
    assert.equal(safeRedirectPath("//x", base), "/");
    assert.equal(safeRedirectPath("https://x", base), "/");
  });

  it("allows valid same-origin relative paths with query strings", () => {
    assert.equal(safeRedirectPath("/ok?a=b", base), "/ok?a=b");
    assert.equal(safeRedirectPath("/delivery-boy/my-deliveries?date=2026-12-05", base), "/delivery-boy/my-deliveries?date=2026-12-05");
  });
});

describe("Phase 5 V27 S3 photo-view guards", () => {
  it("rejects foreign-agency keys, non-agencies keys, and traversal", () => {
    const foreign = validateAgencyPhotoKey("agencies/Other_agency2/backups/2026-12-05/d1_payment_receipt.jpg", "agency1", "DELIVERY_BOY");
    assert.equal(foreign.ok, false);
    if (!foreign.ok) assert.equal(foreign.status, 403);

    const nonAgencies = validateAgencyPhotoKey("private/secrets/dump.sql", "agency1", "DELIVERY_BOY");
    assert.equal(nonAgencies.ok, false);
    if (!nonAgencies.ok) assert.equal(nonAgencies.status, 403);

    const traversal = validateAgencyPhotoKey("agencies/agency1/backups/../../agency2/backups/x.jpg", "agency1", "DELIVERY_BOY");
    assert.equal(traversal.ok, false);
    if (!traversal.ok) assert.equal(traversal.status, 400);
  });

  it("accepts own-agency keys with or without agency name prefix", () => {
    const withPrefix = validateAgencyPhotoKey(
      "agencies/Krushna_Gas_Agency_agency1/backups/2026-12-05/del_1_payment_receipt.jpg",
      "agency1",
      "DELIVERY_BOY"
    );
    assert.equal(withPrefix.ok, true);

    const withoutPrefix = validateAgencyPhotoKey(
      "agencies/agency1/backups/2026-12-05/del_1_payment_receipt.jpg",
      "agency1",
      "ADMIN"
    );
    assert.equal(withoutPrefix.ok, true);
  });

  it("allow-lists image content types and sets 5-minute presign TTL", () => {
    assert.equal(PRESIGNED_PHOTO_TTL_SECONDS, 300);
    assert.equal(sanitizePhotoContentType("image/png"), "image/png");
    assert.equal(sanitizePhotoContentType("image/webp; charset=utf-8"), "image/webp");
    assert.equal(sanitizePhotoContentType("text/html"), "image/jpeg");
    assert.equal(sanitizePhotoContentType("image/svg+xml"), "image/jpeg");
  });

  it("route ignores client bucket query override and enforces DEFAULT_BUCKET", async () => {
    const fs = await import("node:fs");
    const routeSrc = fs.readFileSync("src/app/api/delivery-photos/view/route.ts", "utf8");
    assert.equal(/searchParams\.get\(\s*["']bucket["']\s*\)/.test(routeSrc), false);
    assert.equal(/Bucket:\s*DEFAULT_BUCKET/.test(routeSrc), true);
  });
});

describe("Phase 6 hardening guards", () => {
  it("Turnstile fails closed when configured and skips when unconfigured", async () => {
    const prev = process.env.TURNSTILE_SECRET_KEY;
    try {
      delete process.env.TURNSTILE_SECRET_KEY;
      const skipped = await verifyTurnstileToken("", "127.0.0.1");
      assert.equal(skipped.ok, true);

      process.env.TURNSTILE_SECRET_KEY = "test-secret-key-configured";
      const missing = await verifyTurnstileToken("", "127.0.0.1");
      assert.equal(missing.ok, false);
    } finally {
      if (prev === undefined) delete process.env.TURNSTILE_SECRET_KEY;
      else process.env.TURNSTILE_SECRET_KEY = prev;
    }
  });

  it("guards all 8 previously unguarded dashboard/profile pages with requirePageAccess", async () => {
    const fs = await import("node:fs");
    const pages = [
      "src/app/(dashboard)/admin/access-management/page.tsx",
      "src/app/(dashboard)/admin/regulators/page.tsx",
      "src/app/(dashboard)/admin/profile/page.tsx",
      "src/app/(dashboard)/manager/profile/page.tsx",
      "src/app/(dashboard)/godown-keeper/profile/page.tsx",
      "src/app/(dashboard)/staff/profile/page.tsx",
      "src/app/(dashboard)/cashier/profile/page.tsx",
      "src/app/(dashboard)/delivery-boy/profile/page.tsx",
    ];
    for (const p of pages) {
      const src = fs.readFileSync(p, "utf8");
      assert.equal(/\brequirePageAccess\(/.test(src), true, `${p} must call requirePageAccess`);
    }
  });

  it("sets last_active_email cookie httpOnly and removes query-email from auto-login", async () => {
    const fs = await import("node:fs");
    const authSrc = fs.readFileSync("src/lib/auth.ts", "utf8");
    const silentSrc = fs.readFileSync("src/app/api/auth/silent-refresh/route.ts", "utf8");
    const autoLoginSrc = fs.readFileSync("src/app/api/auth/auto-login/route.ts", "utf8");
    assert.match(authSrc, /cookieStore\.set\("last_active_email"[\s\S]*?httpOnly:\s*true/);
    assert.match(silentSrc, /response\.cookies\.set\("last_active_email"[\s\S]*?httpOnly:\s*true/);
    assert.equal(/searchParams\.get\(\s*["']email["']\s*\)/.test(autoLoginSrc), false);
    assert.match(autoLoginSrc, /cookies\.get\("last_active_email"\)/);
  });

  it("tracks refresh token familyId and retains revoked tokens in cleanup cron", async () => {
    const fs = await import("node:fs");
    const authSrc = fs.readFileSync("src/lib/auth.ts", "utf8");
    const cronSrc = fs.readFileSync("src/app/api/cron/cleanup-tokens/route.ts", "utf8");
    assert.match(authSrc, /handleRefreshTokenReuse/);
    assert.match(authSrc, /familyId/);
    assert.match(cronSrc, /revokedAt:\s*\{\s*lt:/);
  });
});

describe("Phase 7 infrastructure & client hardening checks", () => {
  it("uses Node 22+ and npm ci in Dockerfile and excludes sensitive dirs in .dockerignore", async () => {
    const fs = await import("node:fs");
    const dockerfile = fs.readFileSync("Dockerfile", "utf8");
    const dockerignore = fs.readFileSync(".dockerignore", "utf8");
    assert.equal(/node:20/.test(dockerfile), false);
    assert.match(dockerfile, /FROM node:22-alpine/);
    assert.match(dockerfile, /npm ci/);
    for (const pattern of ["qa-platform", "android", "tests", "docs", "*.jks", "*.keystore"]) {
      assert.equal(dockerignore.includes(pattern), true, `.dockerignore must exclude ${pattern}`);
    }
  });

  it("hardens docker-compose.yml app container and avoids :latest tags", async () => {
    const fs = await import("node:fs");
    const compose = fs.readFileSync("docker-compose.yml", "utf8");
    assert.match(compose, /read_only:\s*true/);
    assert.match(compose, /cap_drop:\s*\r?\n\s*-\s*ALL/);
    assert.equal(/:latest\b/.test(compose), false);
    assert.match(compose, /db-backup:/);
  });

  it("hardens nginx.conf and removes stale nginx/gasagency.conf", async () => {
    const fs = await import("node:fs");
    assert.equal(fs.existsSync("nginx/gasagency.conf"), false);
    const nginxConf = fs.readFileSync("nginx/nginx.conf", "utf8");
    assert.match(nginxConf, /ssl_reject_handshake on;/);
    assert.match(nginxConf, /return 444;/);
    assert.match(nginxConf, /client_max_body_size 1m;/);
    assert.match(nginxConf, /location = \/login/);
    assert.match(nginxConf, /location = \/signup/);
    assert.match(nginxConf, /location \/customer\//);
  });

  it("enforces production Inngest keys and scrubs secrets from example env files", async () => {
    const fs = await import("node:fs");
    const inngestRoute = fs.readFileSync("src/app/api/inngest/route.ts", "utf8");
    const instrumentation = fs.readFileSync("src/instrumentation.ts", "utf8");
    const envEx = fs.readFileSync(".env.example", "utf8");
    const prodEx = fs.readFileSync(".env.production.example", "utf8");
    assert.match(inngestRoute, /INNGEST_SIGNING_KEY/);
    assert.match(inngestRoute, /INNGEST_DEV/);
    assert.match(instrumentation, /INNGEST_SIGNING_KEY/);
    assert.equal(/AIzaSy/.test(envEx + prodEx), false);
    assert.equal(/LS0tLS1CRUdJTi/.test(envEx + prodEx), false);
  });

  it("hardens Android manifest & Gradle release minification and qa-platform SSRF bounds", async () => {
    const fs = await import("node:fs");
    const manifest = fs.readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
    const gradle = fs.readFileSync("android/app/build.gradle", "utf8");
    const qaServer = fs.readFileSync("qa-platform/server.js", "utf8");
    assert.match(manifest, /android:allowBackup="false"/);
    assert.match(manifest, /android:usesCleartextTraffic="false"/);
    assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
    assert.match(gradle, /minifyEnabled true/);
    assert.match(qaServer, /"127\.0\.0\.1"/);
    assert.match(qaServer, /isAllowedTargetUrl/);
  });
});

describe("Phase 8 monitoring & incident response", () => {
  it("covers all audit security alert events and evaluates backup freshness safely", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");

    for (const ev of ["ACCOUNT_LOCKED", "CROSS_TENANT_ACCESS", "TOKEN_REUSE", "PERMISSIONS_CHANGED", "IMPERSONATE_AGENCY"]) {
      assert.equal(REALTIME_SECURITY_EVENTS.has(ev), true, `Missing realtime alert for ${ev}`);
    }
    assert.equal(DIGEST_SECURITY_EVENTS.includes("LOGIN_FAILED"), true);

    const prevDir = process.env.BACKUP_STATUS_DIR;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gas-bkp-"));
    try {
      process.env.BACKUP_STATUS_DIR = tmpDir;
      assert.equal(checkBackupFreshnessFromDisk().status, "unconfigured");

      fs.writeFileSync(path.join(tmpDir, "last_success_epoch"), String(Math.floor(Date.now() / 1000) - 3600));
      const fresh = checkBackupFreshnessFromDisk();
      assert.equal(fresh.status, "ok");

      fs.writeFileSync(path.join(tmpDir, "last_success_epoch"), String(Math.floor(Date.now() / 1000) - 30 * 3600));
      const overdue = checkBackupFreshnessFromDisk();
      assert.equal(overdue.status, "overdue");
    } finally {
      if (prevDir === undefined) delete process.env.BACKUP_STATUS_DIR;
      else process.env.BACKUP_STATUS_DIR = prevDir;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("wires daily security digest into Inngest, cron endpoint, and health endpoint", async () => {
    const fs = await import("node:fs");
    const inngestSrc = fs.readFileSync("src/inngest/functions.ts", "utf8");
    const cronSrc = fs.readFileSync("src/app/api/cron/security-digest/route.ts", "utf8");
    const healthSrc = fs.readFileSync("src/app/api/health/route.ts", "utf8");
    assert.match(inngestSrc, /dailySecurityDigest/);
    assert.match(cronSrc, /hasValidBearerSecret/);
    assert.match(healthSrc, /checkBackupFreshnessFromDisk/);
    assert.equal(fs.existsSync("docs/INCIDENT_RESPONSE_RUNBOOK.md"), true);
    assert.equal(fs.existsSync("docs/QUARTERLY_SECURITY_CHECKLIST.md"), true);
    assert.equal(fs.existsSync(".github/workflows/quarterly-security.yml"), true);
  });
});

describe("ISO 27001 & Enterprise DB security controls", () => {
  it("bundles db-security-check.sh in pinned Dockerfile.backup and wires deploy scripts", async () => {
    const fs = await import("node:fs");
    const bkpDockerfile = fs.readFileSync("Dockerfile.backup", "utf8");
    const deploySh = fs.readFileSync("deploy.sh", "utf8");
    const dockerDeploySh = fs.readFileSync("scripts/docker-deploy.sh", "utf8");
    assert.match(bkpDockerfile, /@sha256:/);
    assert.match(bkpDockerfile, /db-security-check\.sh/);
    assert.match(deploySh, /--profile ops run --rm migrate/);
    assert.match(deploySh, /db-security-check\.sh/);
    assert.match(dockerDeploySh, /db-security-check\.sh/);
  });

  it("enforces SCRAM-only pg_hba, row_security, AuditLog immutability, and DB-18..DB-20 posture", async () => {
    const fs = await import("node:fs");
    const pgConf = fs.readFileSync("postgres/postgresql.conf", "utf8");
    const pgHba = fs.readFileSync("postgres/pg_hba.conf", "utf8");
    const dbRoles = fs.readFileSync("prisma/sql/db-roles.sql", "utf8");
    const mig = fs.readFileSync(
      "prisma/migrations/20261206120000_iso27001_db_enterprise_hardening/migration.sql",
      "utf8"
    );
    const dbTest = fs.readFileSync("tests/db-constraints.test.ts", "utf8");

    assert.match(pgConf, /password_encryption = scram-sha-256/);
    assert.match(pgConf, /row_security = on/);
    assert.match(pgConf, /log_temp_files = 10240/);
    assert.equal(/\b(trust|md5)\b/.test(pgHba.replace(/#.*/g, "")), false);
    assert.match(dbRoles, /REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public\."AuditLog" FROM gas_app/);
    assert.match(dbRoles, /REVOKE TEMPORARY ON DATABASE :db FROM PUBLIC/);
    assert.match(mig, /verificationCodeHash/);
    assert.match(mig, /DB-18/);
    assert.match(mig, /DB-19/);
    assert.match(mig, /DB-20/);
    assert.match(dbTest, /rows\.length,\s*23/);
    // A later migration that replaces security_posture() must keep DB-18..DB-20 (the merge
    // migration restores them after the encryption round renumbered its own to DB-21..23).
    const merged = fs.readFileSync("prisma/migrations/20261206140000_merge_posture_checks/migration.sql", "utf8");
    for (const id of ["DB-18", "DB-19", "DB-20", "DB-21", "DB-22", "DB-23"]) assert.match(merged, new RegExp(`'${id}'`));
    assert.match(merged, /verificationCodeHash/);
  });
});

describe("Public origin redirect resolution behind reverse proxy", () => {
  it("uses public Host and X-Forwarded-Proto instead of internal localhost:3000 request.url", () => {
    const headers = new Headers({
      host: "gasagency.cicdprosystems.com",
      "x-forwarded-proto": "https",
    });
    const origin = getRequestOrigin(headers, "http://localhost:3000/admin", {
      envUrl: "https://gasagency.cicdprosystems.com",
      nodeEnv: "production",
    });
    assert.equal(origin, "https://gasagency.cicdprosystems.com");

    const redirectUrl = buildRedirectUrl("/session-expired?reason=inactivity", {
      headers,
      url: "http://localhost:3000/admin",
    });
    assert.equal(
      redirectUrl.toString(),
      "https://gasagency.cicdprosystems.com/session-expired?reason=inactivity"
    );
  });

  it("ignores spoofed X-Forwarded-Host and falls back to NEXTAUTH_URL when Host is internal in prod", () => {
    const headers = new Headers({
      host: "localhost:3000",
      "x-forwarded-host": "evil.example.com",
      "x-forwarded-proto": "http",
    });
    const origin = getRequestOrigin(headers, "http://localhost:3000/admin", {
      envUrl: "https://gasagency.cicdprosystems.com",
      nodeEnv: "production",
    });
    assert.equal(origin, "https://gasagency.cicdprosystems.com");
  });

  it("rejects malformed Host headers and preserves localhost:3000 in local dev", () => {
    const badHeaders = new Headers({
      host: "evil.com@good.com",
      "x-forwarded-proto": "https",
    });
    assert.equal(
      getRequestOrigin(badHeaders, "http://localhost:3000/login", {
        envUrl: "https://gasagency.cicdprosystems.com",
        nodeEnv: "production",
      }),
      "https://gasagency.cicdprosystems.com"
    );

    const devHeaders = new Headers({ host: "localhost:3000" });
    assert.equal(
      getRequestOrigin(devHeaders, "http://localhost:3000/login", {
        envUrl: "http://localhost:3000",
        nodeEnv: "development",
      }),
      "http://localhost:3000"
    );
  });

  it("never passes raw request.url/req.url directly to NextResponse.redirect in proxy or silent-refresh", async () => {
    const fs = await import("node:fs");
    const proxySrc = fs.readFileSync("src/proxy.ts", "utf8");
    const silentSrc = fs.readFileSync("src/app/api/auth/silent-refresh/route.ts", "utf8");
    assert.equal(/new URL\([^)]*,\s*request\.url\)/.test(proxySrc), false);
    assert.equal(/new URL\([^)]*,\s*req\.url\)/.test(silentSrc), false);
  });
});

describe("Expense PDF receipt Google Drive storage and viewer guards", () => {
  it("routes Google Drive receipt URLs through /api/expense-receipts/view", () => {
    const driveUrl = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view";
    assert.equal(isGoogleDriveUrl(driveUrl), true);
    assert.equal(
      getPhotoDisplayUrl(driveUrl),
      `/api/expense-receipts/view?url=${encodeURIComponent(driveUrl)}`
    );
    assert.equal(
      getPhotoFullResUrl(driveUrl),
      `/api/expense-receipts/view?url=${encodeURIComponent(driveUrl)}`
    );
  });

  it("saves PDF receipts to Google Drive and enforces agency/submitter isolation on view", async () => {
    const fs = await import("node:fs");
    const uploadSrc = fs.readFileSync("src/app/api/upload-receipt/route.ts", "utf8");
    const viewSrc = fs.readFileSync("src/app/api/expense-receipts/view/route.ts", "utf8");
    assert.match(uploadSrc, /checked\.mime === "application\/pdf"/);
    assert.match(uploadSrc, /uploadExpenseReceiptToDrive/);
    assert.match(viewSrc, /withRouteAuth/);
    assert.match(viewSrc, /employeeExpense\.findFirst/);
    assert.match(viewSrc, /submittedById:\s*ctx\.userId/);
  });
});

describe("Session-expired sign-in loop prevention", () => {
  it("clears stale cookies on /session-expired redirect and renders /login without looping when AT expired", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("../src/proxy");

    // 1. Protected route after 6h inactivity (no `at`, lingering `rt`) -> redirects to /session-expired and clears cookies
    const adminReq = new NextRequest("http://localhost:3000/admin", {
      headers: {
        host: "gasagency.cicdprosystems.com",
        "x-forwarded-proto": "https",
        cookie: "rt=stale-refresh-token; last_active_email=user@example.com",
      },
    });
    const adminRes = await proxy(adminReq);
    assert.equal(adminRes.status, 307);
    assert.equal(
      adminRes.headers.get("location"),
      "https://gasagency.cicdprosystems.com/session-expired?reason=inactivity"
    );
    assert.equal(adminRes.cookies.get("rt")?.value, "");

    // 2. Clicking Sign in (/login) with lingering `rt` and no `at` -> renders login (does NOT redirect to silent-refresh)
    const loginReq = new NextRequest("http://localhost:3000/login", {
      headers: {
        host: "gasagency.cicdprosystems.com",
        "x-forwarded-proto": "https",
        cookie: "rt=stale-refresh-token",
      },
    });
    const loginRes = await proxy(loginReq);
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.headers.get("location"), null);
    assert.equal(loginRes.cookies.get("rt")?.value, "");

    // 3. /session-expired itself clears lingering `at`/`rt` cookies and uses full navigation /login links
    const expiredReq = new NextRequest("http://localhost:3000/session-expired?reason=inactivity", {
      headers: { cookie: "at=stale-at; rt=stale-rt" },
    });
    const expiredRes = await proxy(expiredReq);
    assert.equal(expiredRes.status, 200);
    assert.equal(expiredRes.cookies.get("at")?.value, "");
    assert.equal(expiredRes.cookies.get("rt")?.value, "");

    const fs = await import("node:fs");
    const silentSrc = fs.readFileSync("src/app/api/auth/silent-refresh/route.ts", "utf8");
    const expiredPageSrc = fs.readFileSync("src/app/session-expired/page.tsx", "utf8");
    assert.match(silentSrc, /res\.cookies\.delete\("rt"\)/);
    assert.match(expiredPageSrc, /<a\s+href="\/login"/);
  });
});

