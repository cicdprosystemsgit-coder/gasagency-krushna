/**
 * Multi-level encryption (docs/DB_ENCRYPTION_PLAN.md): the Prisma data layer, the key
 * hierarchy, blind indexes, Level 4 masking, Level 5 double encryption, tenant binding,
 * crypto-shredding guards, and Level 6 hashing (PIN pepper, refresh-token HMAC).
 *
 * Needs a migrated local database (DATABASE_URL). Uses the insecure development root keys.
 * Test rows (and their keys) are removed afterwards.
 *
 *   npm run test:crypto
 */
import { TEST_STARTED_AT } from "./setup-crypto-env";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import pg from "pg";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import * as fc from "../src/lib/server/crypto/field-crypto";
import { withPiiReveal } from "../src/lib/server/crypto/pii-scope";
import { customerEncryptedSearch, userPhoneSearch } from "../src/lib/server/crypto/search";
import { clearKeyCache, getKey } from "../src/lib/server/crypto/keyring";
import { ERASED, EncryptedFieldFilterError } from "../src/lib/server/crypto/prisma-encryption";
import { encrypt as encryptV1 } from "../src/lib/encryption";
import * as sh from "../src/lib/server/secret-hash";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const tag = `enc${Date.now().toString(36)}`;
const A = `${tag}a`;
const B = `${tag}b`;
const raw = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

before(async () => {
  await db.connect();
  for (const id of [A, B]) {
    await raw(
      `INSERT INTO "Agency"(id, name, "ownerName", email, phone, address, city, state, "updatedAt")
       VALUES ($1, $1, 'o', $2, '9999999999', 'x', 'x', 'x', now())`,
      [id, `${id}@test.local`],
    );
  }
});

after(async () => {
  await raw(`DELETE FROM "Customer" WHERE "agencyId" IN ($1, $2)`, [A, B]);
  await raw(`DELETE FROM "User" WHERE "agencyId" IN ($1, $2)`, [A, B]);
  await raw(`DELETE FROM "Agency" WHERE id IN ($1, $2)`, [A, B]);
  // Test-only cleanup of keys (the guard trigger forbids this for everyone else).
  await raw(`ALTER TABLE "TenantKey" DISABLE TRIGGER tenant_key_guard`);
  await raw(`DELETE FROM "TenantKey" WHERE "agencyId" IN ($1, $2)`, [A, B]);
  await raw(`DELETE FROM "TenantKey" WHERE "agencyId" = 'platform' AND "createdAt" >= $1`, [TEST_STARTED_AT]);
  await raw(`ALTER TABLE "TenantKey" ENABLE TRIGGER tenant_key_guard`);
  await raw(`DELETE FROM "KeyShredRequest" WHERE "agencyId" IN ($1, $2)`, [A, B]);
  await db.end();
  await prisma.$disconnect();
});

describe("Level 3: customer contact data", () => {
  let id = "";
  it("stores v2 ciphertext under the agency's contact key, with blind indexes", async () => {
    const c = await prisma.customer.create({
      data: { name: "Ravi", phone: "9876543210", address: "12 Shirpur Main Road", email: "r@x.in", agencyId: A },
    });
    id = c.id;
    assert.equal(c.phone, "9876543210", "create returns plaintext");
    const [row] = await raw(`SELECT phone, address, email, "phoneIdx", "addressIdx" FROM "Customer" WHERE id = $1`, [id]);
    assert.match(row.phone, new RegExp(`^v2:${A}\\.contact\\.1:`));
    assert.match(row.address, /^v2:/);
    assert.ok(!row.phone.includes("9876"), "no plaintext in the column");
    assert.equal(row.phoneIdx.length, 7, "suffixes of 4..10 digits");
    assert.equal(row.addressIdx.length, 3, "words: shirpur, main, road");
  });

  it("decrypts on read, including nested results", async () => {
    const c = await prisma.customer.findUnique({ where: { id }, select: { phone: true, address: true, agency: { select: { id: true } } } });
    assert.equal(c?.phone, "9876543210");
    assert.equal(c?.address, "12 Shirpur Main Road");
  });

  it("finds by last digits and by address words, only within the agency", async () => {
    const hit = (q: string, agency: string) =>
      customerEncryptedSearch(agency, q).then((OR) => prisma.customer.findMany({ where: { agencyId: agency, OR }, select: { id: true } }));
    assert.deepEqual((await hit("3210", A)).map((r) => r.id), [id]);
    assert.deepEqual((await hit("98765 43210", A)).map((r) => r.id), [id]);
    assert.deepEqual((await hit("road shirpur", A)).map((r) => r.id), [id]);
    assert.equal((await hit("3210", B)).length, 0, "other agency's index key gives other tokens");
    assert.equal((await hit("pune", A)).length, 0);
  });

  it("re-indexes on update", async () => {
    await prisma.customer.update({ where: { id }, data: { phone: "9123400000" } });
    const OR = await customerEncryptedSearch(A, "3210");
    assert.equal((await prisma.customer.findMany({ where: { agencyId: A, OR } })).length, 0);
  });

  it("refuses SQL filters and sorting on encrypted columns", async () => {
    await assert.rejects(prisma.customer.findMany({ where: { phone: { contains: "98" } } }), EncryptedFieldFilterError);
    await assert.rejects(prisma.customer.findMany({ where: { OR: [{ address: "x" }] } }), EncryptedFieldFilterError);
    await assert.rejects(prisma.customer.findMany({ orderBy: { phone: "asc" } }), EncryptedFieldFilterError);
    await prisma.customer.findMany({ where: { email: { not: null }, agencyId: A } }); // null checks are fine
  });

  it("encrypts every row of createMany under its own agency", async () => {
    await prisma.customer.createMany({
      data: [
        { name: "m1", phone: "9000000001", agencyId: A },
        { name: "m2", phone: "9000000002", agencyId: B },
      ],
    });
    const rows = await raw(`SELECT "agencyId", phone FROM "Customer" WHERE name IN ('m1', 'm2') AND "agencyId" IN ($1, $2)`, [A, B]);
    for (const r of rows) assert.ok(r.phone.startsWith(`v2:${r.agencyId}.contact.`));
  });

  it("rejects ciphertext copied into another agency's row (tenant binding trigger)", async () => {
    const [{ phone }] = await raw(`SELECT phone FROM "Customer" WHERE id = $1`, [id]);
    await assert.rejects(
      raw(`INSERT INTO "Customer"(id, name, phone, "agencyId", "updatedAt") VALUES ($1, 'x', $2, $3, now())`, [`${tag}x`, phone, B]),
      (e: { code?: string }) => e.code === "23514",
    );
  });

  it("binds ciphertext to its column (AAD)", async () => {
    const [{ phone }] = await raw(`SELECT phone FROM "Customer" WHERE id = $1`, [id]);
    await assert.rejects(fc.decryptValue(phone, "address"));
    assert.equal(await fc.decryptValue(phone, "phone"), "9123400000");
  });
});

describe("Level 4: restricted identity and bank data", () => {
  let id = "";
  it("is masked on read and revealed only inside withPiiReveal", async () => {
    const u = await prisma.user.create({
      data: { name: "Asha", email: `${tag}@x.in`, password: "x", role: "STAFF", agencyId: A, aadhaarNo: "123456789012", panNo: "ABCDE1234F", phone: "9811122233" },
    });
    id = u.id;
    assert.equal(u.aadhaarNo, "XXXXXXXX9012");
    assert.equal(u.panNo, "XXXXXX234F");
    const [row] = await raw(`SELECT "aadhaarNo" FROM "User" WHERE id = $1`, [id]);
    assert.match(row.aadhaarNo, new RegExp(`^v2:${A}\\.restricted\\.1:`));
    const full = await withPiiReveal(() => prisma.user.findUnique({ where: { id }, select: { aadhaarNo: true } }));
    assert.equal(full?.aadhaarNo, "123456789012");
  });

  it("keeps the stored value when a form sends the masked value back", async () => {
    await prisma.user.update({ where: { id }, data: { aadhaarNo: "XXXXXXXX9012", name: "Asha K" } });
    const full = await withPiiReveal(() => prisma.user.findUnique({ where: { id }, select: { aadhaarNo: true, name: true } }));
    assert.equal(full?.aadhaarNo, "123456789012");
    assert.equal(full?.name, "Asha K");
  });

  it("finds users by phone through the platform-wide index (PIN login)", async () => {
    const OR = await userPhoneSearch("9811122233");
    const found = await prisma.user.findFirst({ where: { OR }, select: { id: true } });
    assert.equal(found?.id, id);
  });

  it("upgrades a legacy v1 value to v2 on write", async () => {
    await prisma.user.update({ where: { id }, data: { panNo: encryptV1("PQRST6789Z") } });
    const [row] = await raw(`SELECT "panNo" FROM "User" WHERE id = $1`, [id]);
    assert.ok(row.panNo.startsWith("v2:"));
    const full = await withPiiReveal(() => prisma.user.findUnique({ where: { id }, select: { panNo: true } }));
    assert.equal(full?.panNo, "PQRST6789Z");
  });
});

describe("Level 5: secrets are double-encrypted and never decrypted on read", () => {
  it("TOTP secret: two layers, read returns ciphertext, openSecret returns the secret", async () => {
    const u = await prisma.user.create({
      data: { name: "T", email: `${tag}t@x.in`, password: "x", role: "STAFF", agencyId: A, twoFactorSecret: "JBSWY3DPEHPK3PXP" },
    });
    assert.ok(u.twoFactorSecret?.startsWith(`v2:${A}.secrets.`), "read returns the outer ciphertext");
    const inner = fc.decryptWithKey(
      u.twoFactorSecret!,
      await getKey(fc.keyIdOfValue(u.twoFactorSecret!)),
      "twoFactorSecret",
    );
    assert.ok(inner.startsWith(`v2:${A}.secrets-inner.`), "inner layer under the separate root key");
    assert.equal(await fc.openSecret(u.twoFactorSecret, "twoFactorSecret"), "JBSWY3DPEHPK3PXP");
  });
});

describe("key hierarchy guards", () => {
  it("wrapped keys can't be changed or deleted, even by direct SQL", async () => {
    await assert.rejects(raw(`UPDATE "TenantKey" SET "wrappedKey" = 'x' WHERE "agencyId" = $1`, [A]));
    await assert.rejects(raw(`DELETE FROM "TenantKey" WHERE "agencyId" = $1`, [A]));
    await assert.rejects(raw(`UPDATE "TenantKey" SET status = 'destroyed', "wrappedKey" = NULL WHERE "agencyId" = $1`, [A]));
  });

  it("shredding needs two different people", async () => {
    await assert.rejects(
      raw(`INSERT INTO "KeyShredRequest"(id, "agencyId", reason, "requestedById", "approvedById", "approvedAt") VALUES ($1, $2, 'r', 'u1', 'u1', now())`, [`${tag}r0`, B]),
      (e: { code?: string }) => e.code === "23514",
    );
  });

  it("after an approved 30-day-old request, shredding makes the agency's data unreadable", async () => {
    const c = await prisma.customer.create({ data: { name: "S", phone: "9555511111", agencyId: B } });
    await raw(
      `INSERT INTO "KeyShredRequest"(id, "agencyId", reason, "requestedById", "requestedAt", "approvedById", "approvedAt")
       VALUES ($1, $2, 'agency closed', 'u1', now() - interval '31 days', 'u2', now())`,
      [`${tag}r1`, B],
    );
    await raw(`UPDATE "TenantKey" SET status = 'destroyed', "wrappedKey" = NULL, "destroyedAt" = now() WHERE "agencyId" = $1`, [B]);
    clearKeyCache();
    const after = await prisma.customer.findUnique({ where: { id: c.id }, select: { phone: true } });
    assert.equal(after?.phone, ERASED);
    const other = await prisma.customer.findFirst({ where: { agencyId: A }, select: { phone: true } });
    assert.notEqual(other?.phone, ERASED, "other agencies unaffected");
  });
});

describe("Level 6: verify-only hashing", () => {
  it("PINs are peppered; legacy bcrypt PINs verify and ask for a re-hash", async () => {
    const h = await sh.hashPin("4321");
    assert.ok(h.startsWith("p1$"));
    assert.deepEqual(await sh.verifyPin("4321", h), { valid: true, needsRehash: false });
    assert.equal((await sh.verifyPin("1234", h)).valid, false);
    const legacy = await bcrypt.hash("4321", 4);
    assert.deepEqual(await sh.verifyPin("4321", legacy), { valid: true, needsRehash: true });
  });

  it("refresh tokens are HMACed; legacy bcrypt hashes still verify", async () => {
    const t = crypto.randomBytes(32).toString("base64url");
    const h = sh.hashRefreshToken(t);
    assert.ok(h.startsWith("h1$"));
    assert.equal(await sh.verifyRefreshTokenHash(t, h), true);
    assert.equal(await sh.verifyRefreshTokenHash(t + "x", h), false);
    assert.equal(await sh.verifyRefreshTokenHash(t, await bcrypt.hash(t, 4)), true);
  });

  it("masking helpers", () => {
    assert.equal(fc.maskValue("123456789012"), "XXXXXXXX9012");
    assert.ok(fc.isMaskedValue("XXXXXXXX9012"));
    assert.ok(!fc.isMaskedValue("123456789012"));
  });
});
