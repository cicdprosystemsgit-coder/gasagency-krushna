#!/usr/bin/env node
/**
 * Reports database CHECK constraints that are still NOT VALID (existing rows violate them)
 * and how many rows break each one. Read-only.
 *
 * Usage: npm run db:integrity            (uses DATABASE_URL from .env)
 * Exit code 1 when any constraint is not validated, so it can gate CI/deploys.
 */
import "dotenv/config";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const { rows } = await client.query(`
    SELECT c.conrelid::regclass::text AS tbl, c.conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    WHERE c.contype = 'c' AND NOT c.convalidated
      AND c.connamespace = current_schema()::regnamespace
    ORDER BY 1, 2`);

  if (rows.length === 0) {
    console.log("All CHECK constraints are validated.");
    process.exit(0);
  }

  console.log(`${rows.length} constraint(s) not validated:\n`);
  for (const r of rows) {
    // def looks like: CHECK ((amount >= 0)) NOT VALID
    const expr = r.def.replace(/^CHECK\s*/, "").replace(/\s*NOT VALID$/, "");
    const { rows: cnt } = await client.query(`SELECT count(*)::int AS n FROM ${r.tbl} WHERE NOT ${expr}`);
    console.log(`  ${r.tbl}.${r.conname}: ${cnt[0].n} violating row(s)   ${expr}`);
    console.log(`    fix rows, then: ALTER TABLE ${r.tbl} VALIDATE CONSTRAINT "${r.conname}";`);
  }
  process.exitCode = 1;
} finally {
  await client.end();
}
