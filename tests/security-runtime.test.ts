/**
 * Phase 4 runtime tests against a migrated database: Postgres rate limiter, persistent
 * account lockout, and log redaction. Creates one throw-away user and removes it.
 *
 *   npm run test:db   (runs with --conditions=react-server so "server-only" imports load)
 */
// Test key setup first: never production keys (and the local .env may say NODE_ENV=production).
import { TEST_STARTED_AT } from "./setup-crypto-env";
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { checkRateLimit, resetRateLimit } from "../src/lib/rateLimiter";
import {
  LOCKOUT_THRESHOLD,
  clearLoginFailures,
  isLocked,
  recordLoginFailure,
} from "../src/lib/server/account-lockout";
import { redact } from "../src/lib/logger";

const tag = `t${Date.now().toString(36)}`;

after(async () => {
  await prisma.rateLimitBucket.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.auditLog.deleteMany({ where: { userId: `${tag}_user` } });
  await prisma.user.deleteMany({ where: { id: `${tag}_user` } });
  // Keys created lazily by this run (the portal test's customer rolls back, its keys do not).
  await prisma.$executeRawUnsafe(`ALTER TABLE "TenantKey" DISABLE TRIGGER tenant_key_guard`);
  await prisma.$executeRawUnsafe(`DELETE FROM "TenantKey" WHERE "createdAt" >= $1`, TEST_STARTED_AT);
  await prisma.$executeRawUnsafe(`ALTER TABLE "TenantKey" ENABLE TRIGGER tenant_key_guard`);
  await prisma.$disconnect();
});

describe("Postgres rate limiter", () => {
  it("allows max attempts, then blocks, and reset restores", async () => {
    const key = `${tag}:basic`;
    for (let i = 0; i < 3; i++) assert.equal(await checkRateLimit(key, 3, 60_000), true);
    assert.equal(await checkRateLimit(key, 3, 60_000), false);
    await resetRateLimit(key);
    assert.equal(await checkRateLimit(key, 3, 60_000), true);
  });

  it("is atomic under concurrency", async () => {
    const key = `${tag}:race`;
    const results = await Promise.all(Array.from({ length: 20 }, () => checkRateLimit(key, 5, 60_000)));
    assert.equal(results.filter(Boolean).length, 5);
  });

  it("starts a new window after expiry", async () => {
    const key = `${tag}:window`;
    assert.equal(await checkRateLimit(key, 1, 500), true);
    assert.equal(await checkRateLimit(key, 1, 500), false);
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(await checkRateLimit(key, 1, 500), true);
  });
});

describe("account lockout", () => {
  it(`locks after ${LOCKOUT_THRESHOLD} failures and clears on success`, async () => {
    const user = await prisma.user.create({
      data: { id: `${tag}_user`, name: "lockout test", email: `${tag}@test.local`, password: "x", role: "STAFF" },
      select: { id: true, agencyId: true, email: true, name: true },
    });
    for (let i = 0; i < LOCKOUT_THRESHOLD - 1; i++) await recordLoginFailure(user, { method: "password", ip: "127.0.0.1" });
    let row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { lockedUntil: true, failedLoginAttempts: true } });
    assert.equal(isLocked(row), false);
    assert.equal(row.failedLoginAttempts, LOCKOUT_THRESHOLD - 1);

    await recordLoginFailure(user, { method: "password", ip: "127.0.0.1" });
    row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { lockedUntil: true, failedLoginAttempts: true } });
    assert.equal(isLocked(row), true);

    const events = await prisma.auditLog.findMany({ where: { userId: user.id }, select: { action: true } });
    assert.equal(events.filter((e) => e.action === "LOGIN_FAILED").length, LOCKOUT_THRESHOLD - 1);
    assert.equal(events.filter((e) => e.action === "ACCOUNT_LOCKED").length, 1);

    await clearLoginFailures(user.id);
    row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { lockedUntil: true, failedLoginAttempts: true } });
    assert.equal(isLocked(row), false);
    assert.equal(row.failedLoginAttempts, 0);
  });
});

describe("cross-tenant audit (assertOwned)", () => {
  it("rejects a foreign id and records CROSS_TENANT_ACCESS; a missing id is not an event", async () => {
    const { assertOwned } = await import("../src/lib/server/guard");
    const mk = (n: string) =>
      prisma.agency.create({
        data: {
          id: `${tag}_ag${n}`, name: `t ${n}`, ownerName: "t", email: `${tag}${n}@agency.test`,
          phone: "9876543210", address: "a", city: "c", state: "s", slug: `${tag}-${n}`,
        },
        select: { id: true },
      });
    const [a, b] = [await mk("a"), await mk("b")];
    const victim = await prisma.user.create({
      data: { id: `${tag}_victim`, name: "v", email: `${tag}v@test.local`, password: "x", role: "STAFF", agencyId: b.id },
      select: { id: true },
    });
    try {
      assert.equal(await assertOwned({ agencyId: b.id, userId: `${tag}_actor` }, "user", victim.id), true);
      assert.equal(await assertOwned({ agencyId: a.id, userId: `${tag}_actor` }, "user", victim.id), false);
      assert.equal(await assertOwned({ agencyId: a.id, userId: `${tag}_actor` }, "user", `${tag}_nobody`), false);
      // The audit write is fire-and-forget; give it a moment.
      let events: { entityId: string | null }[] = [];
      for (let i = 0; i < 20 && events.length === 0; i++) {
        await new Promise((r) => setTimeout(r, 100));
        events = await prisma.auditLog.findMany({
          where: { userId: `${tag}_actor`, action: "CROSS_TENANT_ACCESS" },
          select: { entityId: true },
        });
      }
      await new Promise((r) => setTimeout(r, 300));
      events = await prisma.auditLog.findMany({
        where: { userId: `${tag}_actor`, action: "CROSS_TENANT_ACCESS" },
        select: { entityId: true },
      });
      assert.deepEqual(events.map((e) => e.entityId), [victim.id]);
    } finally {
      await prisma.auditLog.deleteMany({ where: { userId: `${tag}_actor` } });
      await prisma.user.deleteMany({ where: { id: victim.id } });
      await prisma.agency.deleteMany({ where: { id: { in: [a.id, b.id] } } });
    }
  });
});

describe("log redaction", () => {
  it("masks sensitive keys at any depth and tokens in text", () => {
    const out = redact({
      email: "a@b.c",
      password: "hunter2",
      nested: { loginPin: "1234", refreshToken: "abc", list: [{ apiKey: "k" }] },
      note: "header Bearer abc.def.ghi and key gak_ABCDEFGHIJKL",
    }) as Record<string, unknown>;
    assert.equal(out.email, "a@b.c");
    assert.equal(out.password, "[REDACTED]");
    const nested = out.nested as Record<string, unknown>;
    assert.equal(nested.loginPin, "[REDACTED]");
    assert.equal(nested.refreshToken, "[REDACTED]");
    assert.equal((nested.list as Record<string, unknown>[])[0].apiKey, "[REDACTED]");
    assert.equal(out.note, "header Bearer [REDACTED] and key gak_[REDACTED]");
  });
});

// ── M1 / M2: refresh-token rotation races vs. real replay ──────────────────────
describe("refresh token rotation (M1/M2)", () => {
  const rtUser = `${tag}_rtuser`;

  after(async () => {
    await prisma.auditLog.deleteMany({ where: { userId: rtUser } });
    await prisma.user.deleteMany({ where: { id: rtUser } }); // RefreshToken cascades
  });

  async function seedUser() {
    await prisma.user.upsert({
      where: { id: rtUser },
      create: { id: rtUser, name: "rt test", email: `${tag}-rt@test.local`, password: "x", role: "STAFF" },
      update: {},
    });
  }

  it("parallel redemption of one token: one wins, the rest are a benign race (no family revoke)", async () => {
    await seedUser();
    const { storeRefreshToken, validateAndRotateRefreshToken } = await import("../src/lib/auth");
    const family = `${tag}_famA`;
    await storeRefreshToken({ jti: `${tag}_a1`, familyId: family, userId: rtUser, rawToken: "raw-a1", ipAddress: "t", userAgent: "t" });
    await storeRefreshToken({ jti: `${tag}_a2`, familyId: family, userId: rtUser, rawToken: "raw-a2", ipAddress: "t", userAgent: "t" });

    const results = await Promise.all(
      Array.from({ length: 5 }, () => validateAndRotateRefreshToken({ jti: `${tag}_a1`, userId: rtUser, rawToken: "raw-a1" })),
    );
    assert.equal(results.filter((r) => r.valid).length, 1, "exactly one redemption succeeds");
    for (const r of results.filter((x) => !x.valid)) {
      assert.equal(r.concurrentRotation, true);
      assert.notEqual(r.reuseDetected, true);
    }
    const sibling = await prisma.refreshToken.findUniqueOrThrow({ where: { jti: `${tag}_a2` } });
    assert.equal(sibling.isRevoked, false, "family must survive a benign race");
    assert.equal(await prisma.auditLog.count({ where: { userId: rtUser, action: "TOKEN_REUSE" } }), 0);
  });

  it("replay after the grace window revokes the whole family and audits TOKEN_REUSE", async () => {
    await seedUser();
    const { storeRefreshToken, validateAndRotateRefreshToken, REFRESH_ROTATION_GRACE_MS } = await import("../src/lib/auth");
    const family = `${tag}_famB`;
    await storeRefreshToken({ jti: `${tag}_b1`, familyId: family, userId: rtUser, rawToken: "raw-b1", ipAddress: "t", userAgent: "t" });
    await storeRefreshToken({ jti: `${tag}_b2`, familyId: family, userId: rtUser, rawToken: "raw-b2", ipAddress: "t", userAgent: "t" });
    // b1 was rotated well before the grace window
    await prisma.refreshToken.update({
      where: { jti: `${tag}_b1` },
      data: { isRevoked: true, revokedAt: new Date(Date.now() - REFRESH_ROTATION_GRACE_MS - 5_000) },
    });

    const r = await validateAndRotateRefreshToken({ jti: `${tag}_b1`, userId: rtUser, rawToken: "raw-b1" });
    assert.equal(r.valid, false);
    assert.equal(r.reuseDetected, true);
    const sibling = await prisma.refreshToken.findUniqueOrThrow({ where: { jti: `${tag}_b2` } });
    assert.equal(sibling.isRevoked, true, "replay must revoke the family");
    assert.equal(await prisma.auditLog.count({ where: { userId: rtUser, action: "TOKEN_REUSE" } }), 1);
  });

  it("wrong raw token never triggers reuse handling", async () => {
    await seedUser();
    const { storeRefreshToken, validateAndRotateRefreshToken } = await import("../src/lib/auth");
    await storeRefreshToken({ jti: `${tag}_c1`, familyId: `${tag}_famC`, userId: rtUser, rawToken: "raw-c1", ipAddress: "t", userAgent: "t" });
    const r = await validateAndRotateRefreshToken({ jti: `${tag}_c1`, userId: rtUser, rawToken: "forged" });
    assert.deepEqual(r, { valid: false });
  });

  it("shouldRollSession uses the token's own lifetime (M2)", async () => {
    const { shouldRollSession } = await import("../src/lib/auth");
    const iat = 1_000_000;
    // 15-minute token: not before 7.5 min, yes after
    assert.equal(shouldRollSession({ iat, exp: iat + 900 }, iat + 60), false);
    assert.equal(shouldRollSession({ iat, exp: iat + 900 }, iat + 451), true);
    // 6-hour token: not at 1h, yes at 3h+
    assert.equal(shouldRollSession({ iat, exp: iat + 21_600 }, iat + 3_600), false);
    assert.equal(shouldRollSession({ iat, exp: iat + 21_600 }, iat + 10_801), true);
    // Missing claims → roll (safe default)
    assert.equal(shouldRollSession({ exp: iat + 900 }, iat), true);
    assert.equal(shouldRollSession(null, iat), true);
  });
});

// ── M8: portal tokens are generated by Postgres and format-checked ────────────
describe("customer portal token (M8)", () => {
  it("DB default produces 32-hex tokens and the CHECK rejects weak ones", async () => {
    const agency = await prisma.agency.findFirst({ select: { id: true } });
    if (!agency) return; // empty dev DB: nothing to attach a customer to
    await prisma.$transaction(async (tx) => {
      const c = await tx.customer.create({
        data: { agencyId: agency.id, name: `${tag} portal`, phone: "9000000000" },
        select: { portalToken: true },
      });
      assert.match(c.portalToken, /^[0-9a-f]{32}$/);
      await assert.rejects(
        tx.customer.create({ data: { agencyId: agency.id, name: `${tag} weak`, phone: "9000000001", portalToken: "cm4abc1234567890123456789" } }),
      );
      throw new Error("rollback");
    }).catch((e: unknown) => {
      if (!(e instanceof Error && e.message === "rollback")) throw e;
    });
  });
});
