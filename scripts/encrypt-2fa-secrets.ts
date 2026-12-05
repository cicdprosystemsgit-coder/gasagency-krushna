/**
 * One-off: encrypt legacy plain-text User.twoFactorSecret values with ENCRYPTION_KEY
 * (AES-256-GCM, src/lib/encryption.ts). Idempotent — already encrypted values are skipped.
 *
 *   npx tsx scripts/encrypt-2fa-secrets.ts          # dry run (counts only)
 *   npx tsx scripts/encrypt-2fa-secrets.ts --apply  # write
 *
 * Keep ENCRYPTION_KEY stable afterwards: losing or changing it disables every user's 2FA
 * (verification fails closed; users must reset 2FA through an admin).
 */
import "dotenv/config";
import pg from "pg";
import { encryptField, isEncryptionConfigured } from "../src/lib/encryption";

const apply = process.argv.includes("--apply");

async function main() {
  if (!isEncryptionConfigured()) {
    console.error("ENCRYPTION_KEY is not set to a 64-char hex value — aborting.");
    process.exit(1);
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query<{ id: string; twoFactorSecret: string }>(
      `SELECT id, "twoFactorSecret" FROM "User" WHERE "twoFactorSecret" IS NOT NULL`,
    );
    const plain = rows.filter((r) => r.twoFactorSecret.split(":").length !== 3);
    console.log(`${rows.length} secret(s), ${plain.length} still plain text.`);
    if (!apply) {
      console.log("Dry run — re-run with --apply to encrypt.");
      return;
    }
    await client.query("BEGIN");
    for (const r of plain) {
      await client.query(`UPDATE "User" SET "twoFactorSecret" = $1 WHERE id = $2 AND "twoFactorSecret" = $3`, [
        encryptField(r.twoFactorSecret),
        r.id,
        r.twoFactorSecret,
      ]);
    }
    await client.query("COMMIT");
    console.log(`Encrypted ${plain.length} secret(s).`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
