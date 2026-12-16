import "server-only";

/**
 * Server helpers for the subscription read-only lock (docs/SUBSCRIPTION_LOCK_PLAN.md).
 */
import { prisma } from "@/lib/prisma";
import { computeAgencyAccess, type AgencyAccess } from "@/lib/subscription-access";
import {
  AGENCY_ACCESS_SELECT,
  SubscriptionLockedError,
  getCachedAgencyAccess,
  invalidateAgencyAccessCache,
} from "@/lib/server/subscription-lock-extension";

export { AGENCY_ACCESS_SELECT, SubscriptionLockedError, invalidateAgencyAccessCache };

/** Fresh from the DB. Null when the agency does not exist. */
export async function getAgencyAccess(agencyId: string): Promise<AgencyAccess | null> {
  const row = await prisma.agency.findUnique({ where: { id: agencyId }, select: AGENCY_ACCESS_SELECT });
  return row ? computeAgencyAccess(row) : null;
}

/** Up to 15 s old. For hot paths that only need a yes/no. */
export function getAgencyAccessCached(agencyId: string): Promise<AgencyAccess | null> {
  return getCachedAgencyAccess(agencyId, (id) =>
    prisma.agency.findUnique({ where: { id }, select: AGENCY_ACCESS_SELECT })
  );
}

/** Throws SubscriptionLockedError when the agency is read-only. For raw-SQL writes and new code. */
export async function assertAgencyWritable(agencyId: string): Promise<void> {
  const access = await getAgencyAccess(agencyId);
  if (access?.readOnly) throw new SubscriptionLockedError();
}
