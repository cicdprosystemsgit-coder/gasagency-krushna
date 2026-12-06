/**
 * Key operations for the multi-level encryption key hierarchy
 * (docs/KEY_MANAGEMENT_RUNBOOK.md §5–6, docs/DB_ENCRYPTION_PLAN.md §5).
 *
 *   npx tsx scripts/key-ops.ts list          --agency <id|platform>
 *   npx tsx scripts/key-ops.ts rotate        --agency <id|platform> --class <agency|contact|restricted|secrets|secrets-inner|index>
 *   npx tsx scripts/key-ops.ts shred-request --agency <id> --by <userId> --reason "<text>"
 *   npx tsx scripts/key-ops.ts shred-approve --request <id> --by <userId>      (a different person)
 *   npx tsx scripts/key-ops.ts shred-cancel  --request <id>
 *   npx tsx scripts/key-ops.ts shred-execute --agency <id> --confirm <id>     (≥30 days after the request)
 *
 * Rotation adds a new key version; new writes use it, existing ciphertext stays readable
 * under the retired version (re-encrypt with the backfill if a key is suspected compromised).
 * Index keys are NOT rotated this way: blind indexes would stop matching (runbook §5).
 *
 * Crypto-shredding erases every wrapped key of an agency, making all its encrypted fields
 * permanently unreadable. The database enforces two-person approval and the 30-day wait
 * (app_guard_tenant_key); this script cannot bypass it. Backups taken before the shred
 * still hold the wrapped keys until they expire (runbook §6).
 *
 * Needs DATABASE_URL and the same root-key configuration as the app.
 */
import "dotenv/config";
import crypto from "crypto";
import pg from "pg";
import { PLATFORM_TENANT, rotateKey, type KeyClass } from "../src/lib/server/crypto/keyring";
import { configurePgKeyStore, pgClientConfig } from "./lib/pg-keystore";

const CLASSES: KeyClass[] = ["agency", "contact", "restricted", "secrets", "secrets-inner", "index"];
const ROTATABLE: KeyClass[] = ["agency", "contact", "restricted", "secrets", "secrets-inner"];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
function need(name: string): string {
  const v = arg(name);
  if (!v) throw new Error(`--${name} is required`);
  return v;
}

async function main() {
  const cmd = process.argv[2];
  const db = new pg.Client(pgClientConfig());
  await db.connect();
  configurePgKeyStore(db);
  try {
    switch (cmd) {
      case "list": {
        const { rows } = await db.query(
          `SELECT "keyClass", version, status, "wrappedBy", "createdAt", "retiredAt", "destroyedAt"
             FROM "TenantKey" WHERE "agencyId" = $1 ORDER BY "keyClass", version`,
          [need("agency")],
        );
        console.table(rows);
        break;
      }
      case "rotate": {
        const tenant = need("agency");
        const cls = need("class") as KeyClass;
        if (cls === "index") throw new Error("Index keys are not rotated in place (blind indexes would stop matching); see runbook §5");
        if (!ROTATABLE.includes(cls)) throw new Error(`--class must be one of ${ROTATABLE.join(", ")}`);
        const id = await rotateKey(tenant, cls, async (version) => {
          await db.query(
            `UPDATE "TenantKey" SET status = 'retired', "retiredAt" = now()
              WHERE "agencyId" = $1 AND "keyClass" = $2 AND version = $3 AND status = 'active'`,
            [tenant, cls, version],
          );
        });
        console.log(`Rotated: ${id} is now active. Running app instances pick it up within 5 minutes.`);
        break;
      }
      case "shred-request": {
        const agency = need("agency");
        if (agency === PLATFORM_TENANT) throw new Error("The platform tenant cannot be shredded");
        const { rows } = await db.query(`SELECT 1 FROM "Agency" WHERE id = $1`, [agency]);
        if (rows.length === 0) console.warn(`Note: no Agency row with id ${agency} (already deleted?)`);
        const id = crypto.randomUUID();
        await db.query(
          `INSERT INTO "KeyShredRequest"(id, "agencyId", reason, "requestedById") VALUES ($1, $2, $3, $4)`,
          [id, agency, need("reason"), need("by")],
        );
        console.log(`Shred request ${id} created. It needs approval by a different person and can execute after 30 days.`);
        break;
      }
      case "shred-approve": {
        const r = await db.query(
          `UPDATE "KeyShredRequest" SET "approvedById" = $2, "approvedAt" = now()
            WHERE id = $1 AND "approvedAt" IS NULL AND "cancelledAt" IS NULL RETURNING "agencyId", "requestedAt"`,
          [need("request"), need("by")],
        );
        if (r.rowCount === 0) throw new Error("No open request with that id");
        console.log(`Approved. Executable from ${new Date(r.rows[0].requestedAt.getTime() + 30 * 86400_000).toISOString()}.`);
        break;
      }
      case "shred-cancel": {
        const r = await db.query(
          `UPDATE "KeyShredRequest" SET "cancelledAt" = now() WHERE id = $1 AND "executedAt" IS NULL AND "cancelledAt" IS NULL`,
          [need("request")],
        );
        if (r.rowCount === 0) throw new Error("No open request with that id");
        console.log("Cancelled.");
        break;
      }
      case "shred-execute": {
        const agency = need("agency");
        if (arg("confirm") !== agency) throw new Error("--confirm must repeat the agency id");
        if (agency === PLATFORM_TENANT) throw new Error("The platform tenant cannot be shredded");
        await db.query("BEGIN");
        try {
          // The trigger re-checks approval + 30 days for every row; any failure rolls back all.
          const r = await db.query(
            `UPDATE "TenantKey" SET status = 'destroyed', "wrappedKey" = NULL, "destroyedAt" = now()
              WHERE "agencyId" = $1 AND status <> 'destroyed'`,
            [agency],
          );
          // Tombstones for classes never used, so no new key can be created for this tenant.
          for (const cls of CLASSES) {
            await db.query(
              `INSERT INTO "TenantKey"(id, "agencyId", "keyClass", version, "wrappedKey", "wrappedBy", status, "destroyedAt")
               SELECT $1, $2, $3, 1, NULL, 'shredded', 'destroyed', now()
                WHERE NOT EXISTS (SELECT 1 FROM "TenantKey" WHERE "agencyId" = $2 AND "keyClass" = $3)`,
              [crypto.randomUUID(), agency, cls],
            );
          }
          await db.query(
            `UPDATE "KeyShredRequest" SET "executedAt" = now()
              WHERE "agencyId" = $1 AND "approvedAt" IS NOT NULL AND "cancelledAt" IS NULL AND "executedAt" IS NULL`,
            [agency],
          );
          await db.query("COMMIT");
          console.log(`Crypto-shredded ${r.rowCount} key(s) of agency ${agency}. Restart the app (or wait 1 h) to drop cached keys.`);
          console.log("Backups older than this moment still contain the wrapped keys until they expire (runbook §6).");
        } catch (e) {
          await db.query("ROLLBACK").catch(() => {});
          throw e;
        }
        break;
      }
      default:
        console.log("Usage: see the header of scripts/key-ops.ts");
        process.exitCode = 2;
    }
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
