import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { ShieldCheck } from "lucide-react";
import { getCashierVerificationDashboard } from "@/app/actions/cashier-verification";
import { CashierVerificationClient } from "@/components/cashier/CashierVerificationClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cash & Payment Verification | Cashier Desk" };

export default async function CashierVerificationPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("cashierVerification");
  const session = await getSession();
  if (!session || !["CASHIER", "ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    redirect("/login");
  }

  const params = await searchParams;
  const data = await getCashierVerificationDashboard(params.date);

  if ("error" in data && data.error) {
    return (
      <div className="max-w-[1600px] mx-auto p-6 text-center text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-lg border border-rose-200 dark:border-rose-800/60 text-sm font-medium">
        {data.error}
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5">
        <PageHeader
          title="Cash & Payment Verification Desk"
          subtitle="Inspect Manager-approved cash denominations and all digital payment methods (PhonePe, GPay, Paytm, Paybook, Others), edit discrepancies, mark verified, and submit to Manager & Admin."
          icon={<ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
        />
      </div>

      <CashierVerificationClient
        initialDateKey={data.dateKey!}
        initialClosing={data.closing!}
        initialOfficeSummary={data.officeSummary!}
        initialReconciliation={data.reconciliation ?? null}
        initialQueue={data.queue!}
        userRole={session.role}
      />
    </div>
  );
}

