/**
 * Phase 3 database-enforcement tests (CHECK constraints, tenant-consistent references,
 * per-agency unique vehicle numbers, append-only audit trail).
 *
 * Needs a migrated database (DATABASE_URL). Everything runs inside one transaction that is
 * always rolled back, with savepoints per assertion — no data is left behind.
 *
 *   npm run test:db
 */
import "dotenv/config";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const tag = `t${Date.now().toString(36)}`;
const id = (s: string) => `${tag}_${s}`;

/** Run `sql` in a savepoint; returns the Postgres error code, or null on success. */
async function attempt(sql: string, params: unknown[] = []): Promise<string | null> {
  await client.query("SAVEPOINT s");
  try {
    await client.query(sql, params);
    await client.query("RELEASE SAVEPOINT s");
    return null;
  } catch (e) {
    await client.query("ROLLBACK TO SAVEPOINT s");
    return (e as { code?: string }).code ?? "unknown";
  }
}

const CHECK = "23514";
const FK = "23503";
const UNIQUE = "23505";

before(async () => {
  await client.connect();
  await client.query("BEGIN");
  for (const a of ["A", "B"]) {
    await client.query(
      `INSERT INTO "Agency"(id, name, "ownerName", email, phone, address, city, state, "updatedAt")
       VALUES ($1, $2, 'o', $3, '9999999999', 'x', 'x', 'x', now())`,
      [id(a), `Agency ${a}`, `${id(a)}@test.local`],
    );
    await client.query(
      `INSERT INTO "User"(id, name, email, password, role, "agencyId", "updatedAt")
       VALUES ($1, 'u', $2, 'x', 'ADMIN', $3, now())`,
      [id(`user${a}`), `${id(`user${a}`)}@test.local`, id(a)],
    );
    await client.query(
      `INSERT INTO "Customer"(id, name, phone, "agencyId", "updatedAt") VALUES ($1, 'c', '9999999999', $2, now())`,
      [id(`cust${a}`), id(a)],
    );
    await client.query(`INSERT INTO "Product"(id, name, "agencyId", "updatedAt") VALUES ($1, 'p', $2, now())`, [
      id(`prod${a}`),
      id(a),
    ]);
  }
});

after(async () => {
  await client.query("ROLLBACK").catch(() => {});
  await client.end();
});

const sale = (over: Partial<Record<string, unknown>> = {}) => {
  const v = {
    id: id(`sale${Math.random().toString(36).slice(2, 8)}`),
    customerId: id("custA"),
    productId: id("prodA"),
    qty: 2,
    rate: 100,
    amount: 200,
    addedById: id("userA"),
    agencyId: id("A"),
    ...over,
  };
  return attempt(
    `INSERT INTO "CommercialSale"(id, date, "customerId", "productId", qty, rate, amount, "addedById", "agencyId", "updatedAt")
     VALUES ($1, now(), $2, $3, $4, $5, $6, $7, $8, now())`,
    [v.id, v.customerId, v.productId, v.qty, v.rate, v.amount, v.addedById, v.agencyId],
  );
};

describe("CHECK constraints", () => {
  it("accepts a valid commercial sale", async () => assert.equal(await sale(), null));
  it("rejects qty <= 0", async () => assert.equal(await sale({ qty: 0, amount: 0 }), CHECK));
  it("rejects negative rate", async () => assert.equal(await sale({ rate: -5, amount: -10 }), CHECK));
  it("rejects amount != qty x rate", async () => assert.equal(await sale({ amount: 1 }), CHECK));
  it("rejects negative product price", async () =>
    assert.equal(await attempt(`UPDATE "Product" SET "saleRate" = -1 WHERE id = $1`, [id("prodA")]), CHECK));
  it("rejects GST rate above 100", async () =>
    assert.equal(await attempt(`UPDATE "Product" SET "gstRate" = 150 WHERE id = $1`, [id("prodA")]), CHECK));
  it("allows a negative product margin (signed column)", async () =>
    assert.equal(await attempt(`UPDATE "Product" SET margin = -10 WHERE id = $1`, [id("prodA")]), null));
  it("rejects leave with end before start", async () =>
    assert.equal(
      await attempt(
        `INSERT INTO "LeaveRequest"(id, "employeeId", "leaveType", "startDate", "endDate", "totalDays", reason, "agencyId", "updatedAt")
         VALUES ($1, $2, 'CASUAL', '2026-12-10', '2026-12-01', 1, 'r', $3, now())`,
        [id("leave"), id("userA"), id("A")],
      ),
      CHECK,
    ));
});

describe("tenant-consistent references", () => {
  it("rejects a sale for another agency's customer", async () =>
    assert.equal(await sale({ customerId: id("custB") }), FK));
  it("rejects a sale for another agency's product", async () =>
    assert.equal(await sale({ productId: id("prodB") }), FK));
  it("rejects a sale recorded by another agency's user", async () =>
    assert.equal(await sale({ addedById: id("userB") }), FK));
  it("rejects moving an existing row to another agency's customer", async () => {
    const saleId = id("movable");
    assert.equal(await sale({ id: saleId }), null);
    assert.equal(
      await attempt(`UPDATE "CommercialSale" SET "customerId" = $1 WHERE id = $2`, [id("custB"), saleId]),
      FK,
    );
  });
});

describe("unique vehicle number per agency", () => {
  const vehicle = (vid: string, agency: string) =>
    attempt(
      `INSERT INTO "DeliveryVehicle"(id, "vehicleNo", "vehicleName", "agencyId", "updatedAt") VALUES ($1, 'MH12AB1234', 'v', $2, now())`,
      [id(vid), id(agency)],
    );
  it("allows the same number in two agencies", async () => {
    assert.equal(await vehicle("v1", "A"), null);
    assert.equal(await vehicle("v2", "B"), null);
  });
  it("rejects a duplicate within one agency", async () => assert.equal(await vehicle("v3", "A"), UNIQUE));
});

describe("audit trail", () => {
  it("records updates (without secrets) and is append-only", async () => {
    await client.query(`UPDATE "Product" SET "unitCost" = 42 WHERE id = $1`, [id("prodA")]);
    await client.query(`UPDATE "User" SET password = 'changed' WHERE id = $1`, [id("userA")]);
    const { rows } = await client.query(
      `SELECT table_name, old_row, changes FROM audit.row_change WHERE row_id = ANY($1) ORDER BY id`,
      [[id("prodA"), id("userA")]],
    );
    const product = rows.findLast((r) => r.table_name === "Product");
    assert.equal(product?.changes.unitCost, 42);
    const user = rows.find((r) => r.table_name === "User");
    assert.ok(user, "user change audited");
    assert.equal(user.old_row.password, undefined, "password hash not copied");
    assert.equal(user.changes.password, "[changed]");

    assert.notEqual(await attempt(`DELETE FROM audit.row_change WHERE row_id = $1`, [id("prodA")]), null);
    assert.notEqual(await attempt(`UPDATE audit.row_change SET op = 'x' WHERE row_id = $1`, [id("prodA")]), null);
  });
});

describe("ISO 27001 controls: tamper-evident audit chain and posture check", () => {
  const verify = async () => (await client.query(`SELECT * FROM audit.verify_chain()`)).rows[0];

  it("keeps bearer secrets out of the audit trail and audits Agency/Customer", async () => {
    await client.query(`UPDATE "Customer" SET name = 'renamed' WHERE id = $1`, [id("custA")]);
    await client.query(`UPDATE "Agency" SET "whatsappApiKey" = 'secret-key', city = 'Pune' WHERE id = $1`, [id("A")]);
    const { rows } = await client.query(
      `SELECT table_name, agency_id, old_row, changes FROM audit.row_change WHERE row_id = ANY($1) ORDER BY id`,
      [[id("custA"), id("A")]],
    );
    const cust = rows.find((r) => r.table_name === "Customer");
    assert.ok(cust, "customer change audited");
    assert.equal(cust.old_row.portalToken, undefined, "portal token not copied");
    const agency = rows.find((r) => r.table_name === "Agency");
    assert.ok(agency, "agency change audited");
    assert.equal(agency.agency_id, id("A"));
    assert.equal(agency.changes.whatsappApiKey, "[changed]");
    assert.equal(agency.changes.city, "Pune");
  });

  it("inserts rows unsealed, even when a chain position is supplied", async () => {
    await client.query(
      `INSERT INTO audit.row_change (table_name, op, old_row, seq, prev_hash, row_hash) VALUES ('X', 'UPDATE', '{}', 999999, 'f', 'f')`,
    );
    const { rows } = await client.query(`SELECT seq, row_hash FROM audit.row_change WHERE table_name = 'X'`);
    assert.equal(rows[0].seq, null);
    assert.equal(rows[0].row_hash, null);
  });

  it("seals new rows and verifies the chain", async () => {
    const sealed = Number((await client.query(`SELECT audit.seal_chain() n`)).rows[0].n);
    assert.ok(sealed >= 3, `sealed ${sealed}`);
    const v = await verify();
    assert.equal(v.ok, true, v.problem);
    assert.equal(Number(v.unsealed), 0);
    assert.match(v.head_hash, /^[0-9a-f]{64}$/);
  });

  it("rejects edits of unsealed rows other than sealing", async () => {
    await client.query(`UPDATE "Product" SET "unitCost" = 43 WHERE id = $1`, [id("prodA")]);
    assert.notEqual(
      await attempt(`UPDATE audit.row_change SET op = 'DELETE' WHERE seq IS NULL AND row_id = $1`, [id("prodA")]),
      null,
    );
    assert.notEqual(await attempt(`UPDATE audit.chain_head SET seq = 0`), null, "head cannot move backwards");
    assert.notEqual(await attempt(`DELETE FROM audit.chain_head`), null);
  });

  async function tampered(mutation: string): Promise<string> {
    await client.query("SAVEPOINT tamper");
    try {
      await client.query(`SELECT audit.seal_chain()`);
      // What only a superuser could do: switch the guard off and rewrite history.
      await client.query(`ALTER TABLE audit.row_change DISABLE TRIGGER row_change_append_only`);
      await client.query(mutation);
      const v = await verify();
      assert.equal(v.ok, false);
      return v.problem;
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT tamper");
    }
  }

  it("detects an altered sealed row", async () => {
    const problem = await tampered(
      `UPDATE audit.row_change SET changes = '{"unitCost": 1}' WHERE seq = (SELECT max(seq) FROM audit.row_change)`,
    );
    assert.match(problem, /altered/);
  });

  it("detects a deleted sealed row", async () => {
    const problem = await tampered(
      `DELETE FROM audit.row_change WHERE seq = (SELECT max(seq) - 1 FROM audit.row_change)`,
    );
    assert.match(problem, /gap|link/);
  });

  it("detects deleted newest rows", async () => {
    const problem = await tampered(`DELETE FROM audit.row_change WHERE seq = (SELECT max(seq) FROM audit.row_change)`);
    assert.match(problem, /head/);
  });

  it("reports every control from audit.security_posture()", async () => {
    const { rows } = await client.query(`SELECT check_id, status FROM audit.security_posture()`);
    const byId = Object.fromEntries(rows.map((r) => [r.check_id, r.status]));
    assert.equal(rows.length, 23);
    for (const r of rows) assert.match(r.status, /^(PASS|WARN|FAIL|SKIP)$/);
    for (const c of ["DB-09", "DB-10", "DB-15", "DB-17", "DB-18"]) assert.equal(byId[c], "PASS", c);
  });
});
