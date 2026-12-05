/**
 * Incident Response CLI (Phase 8, item 3 of docs/SECURITY_AUDIT_2026-12-05.md).
 *
 * Dry-run by default; pass `--apply` to execute mutations.
 *
 * Examples:
 *   npx tsx scripts/incident-response.ts --revoke-all --apply
 *   npx tsx scripts/incident-response.ts --revoke-agency=<id> --apply
 *   npx tsx scripts/incident-response.ts --suspend-agency=<id> --apply
 *   npx tsx scripts/incident-response.ts --suspend-all-active --apply
 *   npx tsx scripts/incident-response.ts --notify-agencies --subject="Security Notice" --message="..." --apply
 */
import "dotenv/config";
import pg from "pg";
import { sendEmail } from "../src/lib/server/email";

function getArgValue(prefix: string): string | null {
  const hit = process.argv.find((a) => a.startsWith(`${prefix}=`));
  return hit ? hit.slice(prefix.length + 1) : null;
}

const APPLY = process.argv.includes("--apply");
const REVOKE_ALL = process.argv.includes("--revoke-all");
const REVOKE_AGENCY = getArgValue("--revoke-agency");
const SUSPEND_AGENCY = getArgValue("--suspend-agency");
const SUSPEND_ALL_ACTIVE = process.argv.includes("--suspend-all-active");
const RESTORE_AGENCY = getArgValue("--restore-agency");
const NOTIFY_AGENCIES = process.argv.includes("--notify-agencies");
const SUBJECT = getArgValue("--subject") || "Important Security Notice — GasAgency";
const MESSAGE =
  getArgValue("--message") ||
  "We performed a precautionary security review and revoked active sessions. Please sign in again and contact support if you notice any unfamiliar activity.";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL must be set.");
    process.exit(1);
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    if (REVOKE_ALL) {
      const { rows } = await client.query<{ count: string }>(`SELECT count(*) FROM "User" WHERE "isActive" = true`);
      console.log(`[incident] Targets for platform-wide session revocation: ${rows[0].count} active user(s).`);
      if (APPLY) {
        await client.query("BEGIN");
        const u = await client.query(`UPDATE "User" SET "tokensValidAfter" = now()`);
        const rt = await client.query(
          `UPDATE "RefreshToken" SET "isRevoked" = true, "revokedAt" = now() WHERE "isRevoked" = false`
        );
        await client.query("COMMIT");
        console.log(`[incident] APPLIED: revoked tokensValidAfter on ${u.rowCount} user(s) and ${rt.rowCount} refresh token(s).`);
      }
    }

    if (REVOKE_AGENCY) {
      const { rows } = await client.query<{ count: string }>(
        `SELECT count(*) FROM "User" WHERE "agencyId" = $1`,
        [REVOKE_AGENCY]
      );
      console.log(`[incident] Agency ${REVOKE_AGENCY}: ${rows[0].count} user(s) targeted for revocation.`);
      if (APPLY) {
        await client.query("BEGIN");
        const u = await client.query(
          `UPDATE "User" SET "tokensValidAfter" = now() WHERE "agencyId" = $1`,
          [REVOKE_AGENCY]
        );
        const rt = await client.query(
          `UPDATE "RefreshToken" rt SET "isRevoked" = true, "revokedAt" = now()
           FROM "User" u WHERE rt."userId" = u.id AND u."agencyId" = $1 AND rt."isRevoked" = false`,
          [REVOKE_AGENCY]
        );
        await client.query("COMMIT");
        console.log(`[incident] APPLIED: revoked ${u.rowCount} user(s) and ${rt.rowCount} refresh token(s).`);
      }
    }

    if (SUSPEND_AGENCY) {
      console.log(`[incident] Agency ${SUSPEND_AGENCY} -> status = SUSPENDED (maintenance mode).`);
      if (APPLY) {
        const res = await client.query(`UPDATE "Agency" SET status = 'SUSPENDED' WHERE id = $1`, [SUSPEND_AGENCY]);
        console.log(`[incident] APPLIED: updated ${res.rowCount} agency row(s).`);
      }
    }

    if (SUSPEND_ALL_ACTIVE) {
      const { rows } = await client.query<{ count: string }>(`SELECT count(*) FROM "Agency" WHERE status = 'ACTIVE'`);
      console.log(`[incident] Putting ${rows[0].count} ACTIVE agencies into SUSPENDED maintenance mode.`);
      if (APPLY) {
        const res = await client.query(`UPDATE "Agency" SET status = 'SUSPENDED' WHERE status = 'ACTIVE'`);
        console.log(`[incident] APPLIED: suspended ${res.rowCount} active agencies.`);
      }
    }

    if (RESTORE_AGENCY) {
      console.log(`[incident] Agency ${RESTORE_AGENCY} -> status = ACTIVE.`);
      if (APPLY) {
        const res = await client.query(`UPDATE "Agency" SET status = 'ACTIVE' WHERE id = $1`, [RESTORE_AGENCY]);
        console.log(`[incident] APPLIED: reactivated ${res.rowCount} agency row(s).`);
      }
    }

    if (NOTIFY_AGENCIES) {
      const targetAgency = getArgValue("--agency");
      const { rows } = await client.query<{ email: string; agencyName: string }>(
        `SELECT DISTINCT u.email, a.name AS "agencyName"
         FROM "User" u JOIN "Agency" a ON a.id = u."agencyId"
         WHERE u.role = 'ADMIN' AND u."isActive" = true
         ${targetAgency ? `AND a.id = $1` : ""}`,
        targetAgency ? [targetAgency] : []
      );
      console.log(`[incident] Notification targets: ${rows.length} agency admin email(s).`);
      if (APPLY) {
        let sent = 0;
        for (const r of rows) {
          const safeMsg = MESSAGE.replace(/[<>&"']/g, "");
          const safeName = r.agencyName.replace(/[<>&"']/g, "");
          const res = await sendEmail({
            to: r.email,
            subject: SUBJECT,
            html: `<div style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:20px;">
              <h2>Notice for ${safeName}</h2>
              <p style="line-height:1.6;color:#27272a;">${safeMsg}</p>
            </div>`,
            devLabel: "INCIDENT_NOTICE",
          });
          if (res.delivered) sent++;
        }
        console.log(`[incident] APPLIED: delivered ${sent}/${rows.length} agency notifications.`);
      }
    }

    if (!APPLY) {
      console.log("Dry run complete. Re-run with --apply to execute.");
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

