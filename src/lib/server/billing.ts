import "server-only";

import { prisma } from "@/lib/prisma";
import { PLANS } from "@/lib/plans";
import { revalidatePath } from "next/cache";
import { computeRenewalPeriod } from "@/lib/subscription-access";
import { invalidateAgencyAccessCache } from "@/lib/server/subscription-lock";

type PlanKey = keyof typeof PLANS;
const BILLING_CYCLES = ["monthly", "yearly"] as const;

/**
 * Activates a subscription after a payment has been CONFIRMED by Cashfree
 * (signed webhook or server-to-server order lookup).
 *
 * SECURITY:
 *  - Not a server action (server-only module) → cannot be called from a browser.
 *  - Takes only the orderId: plan, cycle, amount and agency come from our own
 *    CashfreeTransaction row, never from the caller.
 *  - Atomically claims the transaction (status != PAID → PAID) so concurrent
 *    webhook + callback calls activate exactly once.
 *  - If the caller knows the amount Cashfree actually charged, it must match.
 */
export async function activateSubscriptionFromPayment({
  orderId,
  paidAmount,
  cfPaymentId,
  cfPaymentStatus,
}: {
  orderId: string;
  paidAmount?: number;
  cfPaymentId?: string;
  cfPaymentStatus?: string;
}): Promise<{ activated: boolean; reason?: string }> {
  const tx = await prisma.cashfreeTransaction.findUnique({
    where: { orderId },
    select: { agencyId: true, status: true, plan: true, billingCycle: true, amount: true },
  });
  if (!tx) return { activated: false, reason: "unknown_order" };
  if (tx.status === "PAID") return { activated: false, reason: "already_paid" };

  if (!(tx.plan in PLANS) || !BILLING_CYCLES.includes(tx.billingCycle as never)) {
    return { activated: false, reason: "invalid_plan" };
  }
  if (paidAmount !== undefined && Math.abs(Number(paidAmount) - tx.amount) > 0.01) {
    console.error(
      `[billing] Amount mismatch for order ${orderId}: expected ${tx.amount}, got ${paidAmount}`
    );
    return { activated: false, reason: "amount_mismatch" };
  }

  const plan = tx.plan as PlanKey;
  const billingCycle = tx.billingCycle as (typeof BILLING_CYCLES)[number];
  const planDef = PLANS[plan];

  const activated = await prisma.$transaction(async (db) => {
    // Atomic claim — only one caller can flip the row to PAID.
    const claim = await db.cashfreeTransaction.updateMany({
      where: { orderId, status: { not: "PAID" } },
      data: { status: "PAID", cfPaymentId: cfPaymentId || null, cfPaymentStatus: cfPaymentStatus ?? null },
    });
    if (claim.count !== 1) return false;

    // Renewing early stacks on the days already paid for (docs/SUBSCRIPTION_LOCK_PLAN.md §7).
    const current = await db.agencySubscription.findUnique({
      where: { agencyId: tx.agencyId },
      select: { isActive: true, endDate: true },
    });
    const { endDate } = computeRenewalPeriod(current, billingCycle);

    await db.agencySubscription.upsert({
      where: { agencyId: tx.agencyId },
      update: {
        plan, billingCycle, startDate: new Date(), endDate,
        isActive: true, amount: tx.amount, paymentRef: orderId, updatedAt: new Date(),
      },
      create: {
        agencyId: tx.agencyId, plan, billingCycle, startDate: new Date(), endDate,
        isActive: true, amount: tx.amount, paymentRef: orderId,
      },
    });
    await db.agency.update({
      where: { id: tx.agencyId },
      data: {
        subscriptionPlan: plan,
        maxUsers: planDef.maxUsers === -1 ? 9999 : planDef.maxUsers,
        trialEndsAt: null, // clear any running trial on paid activation
      },
    });
    return true;
  });

  if (activated) {
    // Lift an automatic read-only lock at once (a manual FORCE_LOCK stays: superadmin decides).
    invalidateAgencyAccessCache(tx.agencyId);
    revalidatePath("/admin/billing");
    revalidatePath("/system-admin/subscriptions");
  }
  return activated ? { activated: true } : { activated: false, reason: "already_paid" };
}
