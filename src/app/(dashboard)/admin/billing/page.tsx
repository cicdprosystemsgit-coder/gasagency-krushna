import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getCurrentSubscription, checkSubscriptionStatus } from "@/app/actions/subscription";
import { getBillingHistory } from "@/app/actions/cashfree";
import { PLANS } from "@/lib/plans";
import { CreditCard } from "lucide-react";
import { BillingClient } from "./BillingClient";

export default async function BillingPage() {
  const session = await getSession();
  if (!session || !session.agencyId || session.role !== "ADMIN") {
    redirect("/login");
  }

  const [{ agency, subscription }, statusResult, { transactions }] = await Promise.all([
    getCurrentSubscription(),
    checkSubscriptionStatus(session.agencyId),
    getBillingHistory(),
  ]);

  return (
    // data-readonly="allow": renewing must work while the agency is read-only (docs/SUBSCRIPTION_LOCK_PLAN.md)
    <div className="max-w-[1600px] mx-auto space-y-5" data-readonly="allow">
      {/* Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center border border-blue-200/70 dark:border-blue-800/50 text-blue-600 dark:text-blue-400 shrink-0">
          <CreditCard className="w-4 h-4" />
        </div>
        <div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">Billing &amp; Subscription</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Manage your plan and view payment history</p>
        </div>
      </div>

      <BillingClient
        currentPlan={agency?.subscriptionPlan ?? "basic"}
        subscriptionStatus={statusResult}
        subscription={subscription ? {
          plan:         subscription.plan,
          billingCycle: subscription.billingCycle,
          endDate:      subscription.endDate.toISOString(),
          isActive:     subscription.isActive,
          amount:       subscription.amount,
        } : null}
        plans={PLANS}
        transactions={transactions.map(t => ({
          id:          t.id,
          orderId:     t.orderId,
          amount:      t.amount,
          plan:        t.plan,
          billingCycle: t.billingCycle,
          status:      t.status,
          createdAt:   t.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
