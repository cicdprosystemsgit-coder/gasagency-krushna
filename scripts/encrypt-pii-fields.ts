/**
 * One-off: encrypt legacy plain-text User PII/bank fields (bankAccountNo, ifscCode,
 * aadhaarNo, panNo) and PersonalAccount fields (accountNo, ifscCode) with ENCRYPTION_KEY
 * (AES-256-GCM, src/lib/encryption.ts). Idempotent — already encrypted values are skipped.
 *
 *   npx tsx scripts/encrypt-pii-fields.ts          # dry run (counts only)
 *   npx tsx scripts/encrypt-pii-fields.ts --apply  # write
 */
import "dotenv/config";
import pg from "pg";
import { encryptField, isEncryptionConfigured } from "../src/lib/encryption";

const apply = process.argv.includes("--apply");

function isPlain(val: string | null): val is string {
  return !!val && val.split(":").length !== 3;
}

async function main() {
  if (!isEncryptionConfigured()) {
    console.error("ENCRYPTION_KEY is not set to a 64-char hex value — aborting.");
    process.exit(1);
  }

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    const { rows: users } = await client.query<{
      id: string;
      bankAccountNo: string | null;
      ifscCode: string | null;
      aadhaarNo: string | null;
      panNo: string | null;
    }>(
      `SELECT id, "bankAccountNo", "ifscCode", "aadhaarNo", "panNo" FROM "User"
       WHERE "bankAccountNo" IS NOT NULL OR "ifscCode" IS NOT NULL OR "aadhaarNo" IS NOT NULL OR "panNo" IS NOT NULL`
    );

    const { rows: accounts } = await client.query<{
      id: string;
      accountNo: string | null;
      ifscCode: string | null;
    }>(
      `SELECT id, "accountNo", "ifscCode" FROM "PersonalAccount"
       WHERE "accountNo" IS NOT NULL OR "ifscCode" IS NOT NULL`
    );

    const userUpdates = users.filter(
      (u) => isPlain(u.bankAccountNo) || isPlain(u.ifscCode) || isPlain(u.aadhaarNo) || isPlain(u.panNo)
    );
    const accountUpdates = accounts.filter((a) => isPlain(a.accountNo) || isPlain(a.ifscCode));

    console.log(
      `User rows needing encryption: ${userUpdates.length}/${users.length}; ` +
      `PersonalAccount rows needing encryption: ${accountUpdates.length}/${accounts.length}.`
    );

    if (!apply) {
      console.log("Dry run — re-run with --apply to encrypt.");
      return;
    }

    await client.query("BEGIN");
    for (const u of userUpdates) {
      await client.query(
        `UPDATE "User" SET "bankAccountNo" = $1, "ifscCode" = $2, "aadhaarNo" = $3, "panNo" = $4 WHERE id = $5`,
        [
          encryptField(u.bankAccountNo),
          encryptField(u.ifscCode),
          encryptField(u.aadhaarNo),
          encryptField(u.panNo),
          u.id,
        ]
      );
    }
    for (const a of accountUpdates) {
      await client.query(
        `UPDATE "PersonalAccount" SET "accountNo" = $1, "ifscCode" = $2 WHERE id = $3`,
        [encryptField(a.accountNo), encryptField(a.ifscCode), a.id]
      );
    }
    await client.query("COMMIT");
    console.log(`Encrypted ${userUpdates.length} User row(s) and ${accountUpdates.length} PersonalAccount row(s).`);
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

