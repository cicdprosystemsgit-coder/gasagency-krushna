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
      <div className="p-8 text-center text-rose-600 bg-rose-50 rounded-2xl border border-rose-200">
        {data.error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cash & Payment Verification Desk"
        subtitle="Inspect Manager-approved cash denominations and all digital payment methods (PhonePe, GPay, Paytm, Paybook, Others), edit discrepancies, mark verified, and submit to Manager & Admin."
        icon={<ShieldCheck className="w-5 h-5 text-emerald-600" />}
      />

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

