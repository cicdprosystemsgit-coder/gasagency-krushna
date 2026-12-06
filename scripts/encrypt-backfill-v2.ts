/**
 * Backfill: rewrite every Level 3–5 value to v2 multi-level encryption
 * (docs/DB_ENCRYPTION_PLAN.md, Phase D step 4).
 *
 *   plaintext / legacy v1 (single ENCRYPTION_KEY)  →  v2 under the row's agency keys
 *   + blind indexes (Customer.phoneIdx / addressIdx, User.phoneIdx)
 *
 * Idempotent and resumable (only rows with a non-v2 value are touched), batches of 500,
 * one transaction per batch. Dry run by default.
 *
 *   npx tsx scripts/encrypt-backfill-v2.ts            # counts only
 *   npx tsx scripts/encrypt-backfill-v2.ts --apply    # write
 *   ... --agency <id>                                  # one agency only ("platform" = users without one)
 *
 * Needs the same key configuration as the app (KEY_PROVIDER + KMS ids or MASTER_KEY_*),
 * ENCRYPTION_KEY while legacy v1 values exist, and DATABASE_URL (gas_app is enough).
 * Afterwards: psql -f scripts/enforce-encryption-constraints.sql (as gas_migrator).
 */
import "dotenv/config";
import pg from "pg";
import { PLATFORM_TENANT } from "../src/lib/server/crypto/keyring";
import { configurePgKeyStore, pgClientConfig } from "./lib/pg-keystore";
import { encryptValue, isLegacyV1, isV2 } from "../src/lib/server/crypto/field-crypto";
import { addressIndex, phoneIndex } from "../src/lib/server/crypto/blind-index";
import { BLIND_INDEXES, ENCRYPTED_FIELDS } from "../src/lib/server/crypto/fields";
import { decrypt as decryptLegacyV1 } from "../src/lib/encryption";

const apply = process.argv.includes("--apply");
const agencyArg = process.argv.indexOf("--agency");
const onlyAgency = agencyArg > 0 ? process.argv[agencyArg + 1] : undefined;
if (agencyArg > 0 && !onlyAgency) throw new Error("--agency needs an id");
const BATCH = 500;
const q = (s: string) => `"${s}"`;

async function main() {
  const db = new pg.Client(pgClientConfig());
  await db.connect();

  configurePgKeyStore(db);

  let failures = 0;
  for (const [model, fields] of Object.entries(ENCRYPTED_FIELDS)) {
    const cols = Object.keys(fields);
    const tenantExpr = model === "Agency" ? "id" : `coalesce("agencyId", '${PLATFORM_TENANT}')`;
    const pending = `(${cols.map((c) => `(${q(c)} IS NOT NULL AND ${q(c)} !~ '^v2:')`).join(" OR ")})` +
      (onlyAgency ? ` AND ${tenantExpr} = '${onlyAgency.replace(/[^A-Za-z0-9_-]/g, "")}'` : "");
    const { rows: [{ count }] } = await db.query(`SELECT count(*)::int AS count FROM ${q(model)} WHERE ${pending}`);
    console.log(`${model}: ${count} row(s) to encrypt (${cols.join(", ")})`);
    if (!apply || count === 0) continue;

    let last = "";
    let done = 0;
    for (;;) {
      const { rows } = await db.query(
        `SELECT id, ${tenantExpr} AS tenant, ${cols.map(q).join(", ")} FROM ${q(model)}
          WHERE (${pending}) AND id > $1 ORDER BY id LIMIT ${BATCH}`,
        [last],
      );
      if (rows.length === 0) break;
      last = rows[rows.length - 1].id;
      await db.query("BEGIN");
      try {
        for (const row of rows) {
          const set: Record<string, unknown> = {};
          for (const col of cols) {
            const v: string | null = row[col];
            if (v == null || isV2(v)) continue;
            let plain: string;
            try {
              plain = isLegacyV1(v) ? decryptLegacyV1(v) : v;
            } catch {
              failures++;
              console.error(`  ! ${model}.${col} id=${row.id}: legacy v1 value does not decrypt with ENCRYPTION_KEY; left unchanged`);
              continue;
            }
            set[col] = await encryptValue(plain, { tenant: row.tenant, cls: fields[col], field: col });
            const idx = BLIND_INDEXES[model]?.[col];
            if (idx) {
              const t = idx.scope === "platform" ? PLATFORM_TENANT : row.tenant;
              set[idx.column] = idx.kind === "phone" ? await phoneIndex(t, plain) : await addressIndex(t, plain);
            }
          }
          const keys = Object.keys(set);
          if (keys.length === 0) continue;
          await db.query(
            `UPDATE ${q(model)} SET ${keys.map((k, i) => `${q(k)} = $${i + 2}`).join(", ")} WHERE id = $1`,
            [row.id, ...keys.map((k) => set[k])],
          );
        }
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      }
      done += rows.length;
      console.log(`  ${model}: ${done}/${count}`);
    }
  }

  // Rows created before blind indexes existed but already v2 (none expected) are reported.
  const { rows: [{ n }] } = await db.query(
    `SELECT count(*)::int AS n FROM "Customer" WHERE phone ~ '^v2:' AND cardinality(coalesce("phoneIdx", '{}')) = 0 AND length(phone) > 0`,
  );
  if (n > 0) console.warn(`Customer rows with ciphertext but no phone index: ${n} (re-save them or re-run after clearing)`);

  await db.end();
  if (!apply) console.log("Dry run — re-run with --apply to encrypt.");
  if (failures > 0) {
    console.error(`${failures} value(s) could not be decrypted; fix ENCRYPTION_KEY and re-run.`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
