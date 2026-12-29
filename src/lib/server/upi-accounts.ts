import "server-only";

import { prisma } from "@/lib/prisma";
import {
  selectDeliveryBoyUpiAccounts,
  type ResolvedUpiAccount,
  type UpiAccountSelectionResult,
} from "@/lib/upi-accounts";

type DbClient = Pick<typeof prisma, "agency" | "agencyUpiAccount" | "deliveryBoyUpiAssignment">;

/**
 * Loads and resolves the UPI / Merchant accounts allowed for a user (typically a DELIVERY_BOY).
 * If the agency still only has legacy `Agency.upiId` without an `AgencyUpiAccount` row,
 * promotes it cleanly on read or returns the legacy fallback.
 */
export async function resolveDeliveryBoyUpiAccounts(
  db: DbClient,
  agencyId: string,
  userId: string
): Promise<UpiAccountSelectionResult> {
  const [agency, assignments, agencyAccounts] = await Promise.all([
    db.agency.findUnique({
      where: { id: agencyId },
      select: {
        name: true,
        upiId: true,
        upiMerchantName: true,
        upiQrEnabled: true,
        upiFallbackToDefault: true,
      },
    }),
    db.deliveryBoyUpiAssignment.findMany({
      where: { agencyId, userId },
      include: {
        upiAccount: {
          select: {
            id: true,
            label: true,
            upiId: true,
            merchantName: true,
            provider: true,
            isDefault: true,
            isActive: true,
          },
        },
      },
    }),
    db.agencyUpiAccount.findMany({
      where: { agencyId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        label: true,
        upiId: true,
        merchantName: true,
        provider: true,
        isDefault: true,
        isActive: true,
      },
    }),
  ]);

  if (!agency) {
    return { enabled: false, fallbackToDefault: true, accounts: [], primaryAccountId: null };
  }

  return selectDeliveryBoyUpiAccounts({
    upiQrEnabled: agency.upiQrEnabled,
    upiFallbackToDefault: agency.upiFallbackToDefault,
    assignments,
    agencyAccounts,
    legacyFallback: {
      upiId: agency.upiId,
      upiMerchantName: agency.upiMerchantName,
      agencyName: agency.name,
    },
  });
}

/**
 * Picks a specific account from the resolved list (or the primary/default one).
 * Returns null if `requestedId` was explicitly passed and is NOT authorized for this user.
 */
export function pickAuthorizedUpiAccount(
  resolved: UpiAccountSelectionResult,
  requestedId?: string | null
): ResolvedUpiAccount | null {
  if (!resolved.enabled || resolved.accounts.length === 0) return null;
  if (!requestedId) {
    return (
      resolved.accounts.find((a) => a.id === resolved.primaryAccountId) ??
      resolved.accounts[0] ??
      null
    );
  }
  return resolved.accounts.find((a) => a.id === requestedId) ?? null;
}

/**
 * Keeps Agency.upiId and Agency.upiMerchantName synced with the agency's active default
 * AgencyUpiAccount so any legacy callers continue to stay accurate.
 */
export async function syncAgencyLegacyUpiFields(
  db: Pick<typeof prisma, "agency" | "agencyUpiAccount">,
  agencyId: string
) {
  const activeAccounts = await db.agencyUpiAccount.findMany({
    where: { agencyId, isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true, upiId: true, merchantName: true, isDefault: true },
  });

  const def = activeAccounts.find((a) => a.isDefault) ?? activeAccounts[0] ?? null;
  if (def && !def.isDefault) {
    await db.agencyUpiAccount.update({
      where: { id: def.id },
      data: { isDefault: true },
    });
  }

  await db.agency.update({
    where: { id: agencyId },
    data: {
      upiId: def?.upiId ?? null,
      upiMerchantName: def?.merchantName ?? null,
    },
  });
}

