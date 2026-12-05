import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { notifyAdmins } from "@/lib/server/notifications";

/**
 * Persistent account lockout (User.failedLoginAttempts / User.lockedUntil).
 *
 * Complements the per-IP/per-identifier rate limits: wrong passwords, PINs and 2FA codes
 * all count against the account. After LOCKOUT_THRESHOLD failures the account is locked
 * for LOCKOUT_MINUTES, agency admins/managers are notified, and the event is audited.
 * A successful login clears the counter. The lock is temporary on purpose, so an attacker
 * who knows an email address cannot lock its owner out for long.
 */
export const LOCKOUT_THRESHOLD = 10;
export const LOCKOUT_MINUTES = 15;
export const LOCKED_MESSAGE = `Too many failed attempts. Please try again in ${LOCKOUT_MINUTES} minutes.`;

export function isLocked(user: { lockedUntil: Date | null }): boolean {
  return !!user.lockedUntil && user.lockedUntil.getTime() > Date.now();
}

type FailureUser = { id: string; agencyId: string | null; name?: string | null; email?: string | null };
type FailureMethod = "password" | "pin" | "2fa" | "backup-code";

/** Count one failed credential check; locks the account when the threshold is reached. */
export async function recordLoginFailure(
  user: FailureUser,
  ctx: { method: FailureMethod; ip?: string; channel?: "web" | "mobile" },
): Promise<void> {
  try {
    // Atomic: concurrent failures cannot skip the threshold. On reaching it the counter
    // restarts at 0 and lockedUntil is set; `locked` is true only for that one update.
    const rows = await prisma.$queryRaw<{ locked: boolean; attempts: number }[]>`
      UPDATE "User" SET
        "failedLoginAttempts" = CASE WHEN "failedLoginAttempts" + 1 >= ${LOCKOUT_THRESHOLD} THEN 0
                                     ELSE "failedLoginAttempts" + 1 END,
        "lockedUntil" = CASE WHEN "failedLoginAttempts" + 1 >= ${LOCKOUT_THRESHOLD}
                             THEN now() + make_interval(mins => ${LOCKOUT_MINUTES})
                             ELSE "lockedUntil" END
      WHERE id = ${user.id}
      RETURNING ("failedLoginAttempts" = 0 AND "lockedUntil" > now()) AS locked, "failedLoginAttempts" AS attempts`;
    const locked = rows[0]?.locked === true;

    await writeAuditLog({
      userId: user.id,
      agencyId: user.agencyId,
      action: locked ? AUDIT_ACTIONS.ACCOUNT_LOCKED : AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: "User",
      entityId: user.id,
      after: { method: ctx.method, channel: ctx.channel ?? "web", ip: ctx.ip },
      ipAddress: ctx.ip,
    });

    if (locked && user.agencyId) {
      await notifyAdmins({
        agencyId: user.agencyId,
        type: "SECURITY_ALERT",
        title: "Account temporarily locked",
        body: `${user.name || user.email || "A user"}'s account was locked for ${LOCKOUT_MINUTES} minutes after ${LOCKOUT_THRESHOLD} failed sign-in attempts${ctx.ip ? ` (last from IP ${ctx.ip})` : ""}.`,
      }).catch(() => {});
    }
  } catch (e) {
    console.error("[account-lockout] failed to record login failure", e instanceof Error ? e.message : e);
  }
}

/** Clear the failure counter after a fully successful sign-in. */
export async function clearLoginFailures(userId: string): Promise<void> {
  await prisma.user
    .updateMany({
      where: { id: userId, OR: [{ failedLoginAttempts: { gt: 0 } }, { lockedUntil: { not: null } }] },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    })
    .catch(() => {});
}
