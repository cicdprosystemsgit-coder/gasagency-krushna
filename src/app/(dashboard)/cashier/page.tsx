import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { StatsCard } from "@/components/ui/StatsCard";
import { PunchWidget } from "@/components/ui/PunchWidget";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  ShieldCheck,
  Banknote,
  Smartphone,
  CreditCard,
  Receipt,
  ArrowRight,
  Clock,
  CheckCircle2,
  Calculator,
} from "lucide-react";
import { getCashierVerificationDashboard } from "@/app/actions/cashier-verification";

export const dynamic = "force-dynamic";

export default async function CashierDashboardPage() {
  const session = await getSession();
  if (!session || session.role !== "CASHIER" || !session.agencyId) {
    redirect("/login");
  }

  const agencyId = session.agencyId;
  const data = await getCashierVerificationDashboard();
  const closing = "error" in data ? null : data.closing;
  const officeSummary = "error" in data ? null : data.officeSummary;
  const queue = "error" in data ? [] : data.queue;

  const readyToVerifyCount = queue.filter(
    (q) => Boolean(q.managerApprovedAt) && q.cashierStatus === "PENDING"
  ).length;

  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
  const todayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);

  const todayReceiptsCount = await prisma.paymentReceipt.count({
    where: { agencyId, date: { gte: todayStart, lte: todayEnd } },
  });

  const cashOnHand = closing?.cashOnHand ?? 0;
  const onlineTotal = closing?.totalOnlinePayment ?? 0;
  const udhariTotal = closing?.totalUdhari ?? 0;
  const grandTotal =
    closing?.cashierReport?.grandVerifiedTotal ??
    cashOnHand + onlineTotal + udhariTotal + (officeSummary && !officeSummary.includedInDailyClosing ? officeSummary.totalAmount : 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-zinc-900">
            Cashier Desk Overview
          </h1>
          <p className="text-[13px] text-zinc-500 mt-0.5">
            {formatDate(new Date())} — Hello, {session.name}
          </p>
        </div>

        <Link
          href="/cashier/verification"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-colors"
        >
          <ShieldCheck className="w-4 h-4" />
          Open Cash & Payment Verification
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Pending Manager-Approved Alert */}
      {readyToVerifyCount > 0 && (
        <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-indigo-950">
                {readyToVerifyCount} Manager-Approved Closing{readyToVerifyCount > 1 ? "s" : ""} Ready for Verification
              </h2>
              <p className="text-xs text-indigo-800">
                Inspect physical cash denominations and PhonePe / GPay / Paytm / Paybook totals, mark ✓ Verified, and submit to Manager & Admin.
              </p>
            </div>
          </div>
          <Link
            href="/cashier/verification"
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 text-center"
          >
            Verify Now
          </Link>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          title="Today's Cash on Hand"
          value={formatCurrency(cashOnHand)}
          icon={<Banknote className="w-5 h-5" />}
          color="green"
        />
        <StatsCard
          title="Digital / UPI Collections"
          value={formatCurrency(onlineTotal)}
          icon={<Smartphone className="w-5 h-5" />}
          color="purple"
        />
        <StatsCard
          title="Office Counter & Receipts"
          value={formatCurrency((officeSummary?.totalAmount ?? 0) + (officeSummary?.receiptCash ?? 0) + (officeSummary?.receiptOnline ?? 0))}
          icon={<Receipt className="w-5 h-5" />}
          color="blue"
          subtitle={`${todayReceiptsCount} receipts today`}
        />
        <StatsCard
          title="Grand Daily Collection"
          value={formatCurrency(grandTotal)}
          icon={<CheckCircle2 className="w-5 h-5" />}
          color="orange"
          subtitle={closing?.cashierReport ? `Cashier: ${closing.cashierReport.status}` : "Pending Verification"}
        />
      </div>

      {/* Attendance & Quick Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <PunchWidget />
        </div>

        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              title: "Cash & Payment Verification",
              desc: "Verify Manager-approved cash, PhonePe, GPay, Paytm, Paybook, Udhari & submit reports",
              href: "/cashier/verification",
              icon: <ShieldCheck className="w-5 h-5 text-emerald-600" />,
            },
            {
              title: "Office Transactions",
              desc: "Record & review office walk-in counter cash and UPI transactions",
              href: "/cashier/office-transactions",
              icon: <Receipt className="w-5 h-5 text-blue-600" />,
            },
            {
              title: "Payment Receipts",
              desc: "Generate customer receipts for cash and online collections",
              href: "/cashier/payment-receipts",
              icon: <Banknote className="w-5 h-5 text-indigo-600" />,
            },
            {
              title: "Credit Ledger & Daily Sheet",
              desc: "Track customer udhari dues and daily stock reconciliation totals",
              href: "/cashier/credit-ledger",
              icon: <CreditCard className="w-5 h-5 text-amber-600" />,
            },
          ].map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="bg-white rounded-2xl border border-zinc-200 p-4 hover:border-blue-300 hover:shadow-sm transition-all flex flex-col justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-100">{card.icon}</div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-900">{card.title}</h3>
                  <p className="text-xs text-zinc-500 mt-1">{card.desc}</p>
                </div>
              </div>
              <div className="text-xs font-semibold text-blue-600 flex items-center gap-1">
                Open <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent Verification Queue Preview */}
      {queue.length > 0 && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-zinc-500" />
              Latest Closing Dates
            </h3>
            <Link href="/cashier/verification" className="text-xs font-semibold text-blue-600 hover:underline">
              View All
            </Link>
          </div>
          <div className="divide-y divide-zinc-100">
            {queue.slice(0, 6).map((q) => (
              <Link
                key={q.id}
                href={`/cashier/verification?date=${q.dateKey}`}
                className="px-5 py-3 flex items-center justify-between hover:bg-zinc-50 transition-colors"
              >
                <div>
                  <div className="text-sm font-semibold text-zinc-900">{formatDate(q.dateKey)}</div>
                  <div className="text-xs text-zinc-500">
                    Cash {formatCurrency(q.cashOnHand)} · Online {formatCurrency(q.totalOnlinePayment)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-zinc-900">{formatCurrency(q.grandVerifiedTotal)}</div>
                  <div className="text-[11px] font-semibold text-zinc-500">
                    {q.reportStatus ?? (q.managerApprovedAt ? "Ready for Cashier" : "Pending Manager")}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

