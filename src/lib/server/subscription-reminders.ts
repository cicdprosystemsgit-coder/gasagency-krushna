import "server-only";

/**
 * Subscription expiry reminders (docs/SUBSCRIPTION_LOCK_PLAN.md §7).
 * In-app + push to ADMIN (link: Billing) and MANAGER at 7, 3 and 1 days before expiry, at
 * expiry (grace) and when read-only mode starts. Each stage is sent once per expiry date,
 * de-duplicated with Agency.expiryNoticeKey. Run daily by Inngest and /api/cron/subscription-reminders.
 */
import { prisma } from "@/lib/prisma";
import { notifyRolesWithLink } from "@/lib/server/notifications";
import { AGENCY_ACCESS_SELECT } from "@/lib/server/subscription-lock-extension";
import { computeAgencyAccess, reminderKey, reminderStage, type ReminderStage } from "@/lib/subscription-access";

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

export async function runSubscriptionExpiryReminders(): Promise<{ agencies: number; reminded: number }> {
  const agencies = await prisma.agency.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, expiryNoticeKey: true, ...AGENCY_ACCESS_SELECT },
  });

  let reminded = 0;
  for (const agency of agencies) {
    const access = computeAgencyAccess(agency);
    const stage = reminderStage(access);
    if (!stage) continue;
    const key = reminderKey(access, stage);
    if (agency.expiryNoticeKey === key) continue;

    const what = access.reason === "TRIAL" || access.reason === "TRIAL_EXPIRED" ? "free trial" : "subscription";
    const days = Math.max(0, access.daysLeft ?? 0);
    const text: Record<ReminderStage, { title: string; body: string }> = {
      "7d": { title: `Your ${what} ends in ${days} days`, body: `It ends on ${fmt(access.expiresAt)}. Renew to avoid read-only mode.` },
      "3d": { title: `Your ${what} ends in ${days} days`, body: `It ends on ${fmt(access.expiresAt)}. Renew to avoid read-only mode.` },
      "1d": {
        title: `Your ${what} ends ${days === 0 ? "today" : "tomorrow"}`,
        body: `Renew now to keep adding and editing records after ${fmt(access.expiresAt)}.`,
      },
      grace: {
        title: `Your ${what} has expired`,
        body: `The account becomes read-only on ${fmt(access.lockAt)}. Renew now to keep working without interruption.`,
      },
      locked: {
        title: "Account is now read-only",
        body: `Your ${what} has expired. You can view and export data, but changes are disabled until the plan is renewed.`,
      },
      manual: {
        title: "Account set to read-only",
        body: access.message ?? "The platform administrator has paused changes on this account. Please contact support.",
      },
    };
    const { title, body } = text[stage];

    await notifyRolesWithLink({
      agencyId: agency.id, roles: ["ADMIN"], type: "SUBSCRIPTION_EXPIRY", title, body, subPath: "/billing",
    });
    await notifyRolesWithLink({
      agencyId: agency.id, roles: ["MANAGER"], type: "SUBSCRIPTION_EXPIRY", title,
      body: `${body} Ask your agency administrator to renew.`, subPath: "",
    });
    await prisma.agency.update({ where: { id: agency.id }, data: { expiryNoticeKey: key } });
    reminded++;
  }
  return { agencies: agencies.length, reminded };
}
