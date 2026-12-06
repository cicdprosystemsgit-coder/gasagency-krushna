"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/server/guard";
import { withPiiReveal } from "@/lib/server/crypto/pii-scope";
import { checkRateLimit } from "@/lib/rateLimiter";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";

/**
 * Level 4 reveal (docs/DB_ENCRYPTION_PLAN.md §4): restricted fields (Aadhaar, PAN, bank
 * account, IFSC) are masked everywhere; the full value is shown only through this action.
 *
 *   who     ADMIN for any record of their agency; any user for their own User record
 *   limit   20 reveals per user per hour
 *   audit   every reveal is written to AuditLog (user, record, fields, reason)
 */
const PII_REVEAL_ROLES = ["ADMIN"] as const;
const REVEALS_PER_HOUR = 20;

const revealSchema = z.object({
  entity: z.enum(["User", "PersonalAccount"]),
  id: z.string().min(1).max(64),
  reason: z.string().trim().min(3, "Give a reason (min 3 characters)").max(200),
});

export async function revealPii(input: { entity: "User" | "PersonalAccount"; id: string; reason: string }) {
  const auth = await authorize();
  if (!auth.ok) return { error: auth.error };
  const { userId, role, agencyId } = auth.ctx;

  const parsed = revealSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const { entity, id, reason } = parsed.data;

  const self = entity === "User" && id === userId;
  if (!self && !(PII_REVEAL_ROLES as readonly string[]).includes(role)) {
    return { error: "Only an administrator can reveal this information" };
  }
  if (!(await checkRateLimit(`pii-reveal:${userId}`, REVEALS_PER_HOUR, 60 * 60_000))) {
    return { error: "Reveal limit reached. Try again later." };
  }

  const values = await withPiiReveal(async () => {
    if (entity === "User") {
      return prisma.user.findFirst({
        where: { id, ...(self ? {} : { agencyId }) },
        select: { aadhaarNo: true, panNo: true, bankAccountNo: true, ifscCode: true },
      });
    }
    return prisma.personalAccount.findFirst({
      where: { id, agencyId },
      select: { accountNo: true, ifscCode: true },
    });
  });
  if (!values) return { error: "Record not found" };

  await writeAuditLog({
    userId,
    agencyId: agencyId || null,
    action: AUDIT_ACTIONS.PII_REVEAL,
    entityType: entity,
    entityId: id,
    after: { fields: Object.keys(values).filter((k) => (values as Record<string, unknown>)[k] != null), reason },
  });
  return { values: values as Record<string, string | null> };
}
