import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Package } from "lucide-react";
import { DeliveryLedgerExport } from "@/components/delivery/DeliveryLedgerExport";
import { resolveDeliveryPayment } from "@/lib/daily-closing-helpers";

function PaymentBadge({ mode }: { mode: string }) {
  const cfg: Record<string, { label: string; cls: string }> = {
    CASH: { label: "Cash", cls: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" },
    CREDIT: { label: "Udhari", cls: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60" },
    PARTIAL: { label: "Partial", cls: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" },
    PhonePe: { label: "PhonePe", cls: "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/60" },
    GPay: { label: "GPay", cls: "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/60" },
    Paytm: { label: "Paytm", cls: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" },
  };
  const c = cfg[mode] ?? { label: mode, cls: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${c.cls}`}>
      {c.label}
    </span>
  );
}

import { checkPermission } from "@/lib/rbac";

export default async function DeliveryLedgerPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("deliveryLedger");
  const session = await getSession();
  if (!session || session.role !== "DELIVERY_BOY") redirect("/login");

  const isAllowed = await checkPermission(session.userId, "deliveries", "read");
  if (!isAllowed) redirect("/delivery-boy");

  const deliveries = await prisma.deliveryRecord.findMany({
    where: { agencyId: session.agencyId!, deliveredById: session.userId },
    include: {
      customer: { select: { name: true, phone: true, type: true } },
      product: { select: { name: true } },
    },
    orderBy: { date: "desc" },
    take: 100,
  });

  const totals = deliveries.reduce(
    (acc, d) => {
      const resolved = resolveDeliveryPayment(d);
      acc.cash += resolved.cashVal;
      acc.online += resolved.onlineVal;
      acc.udhari += resolved.creditVal;
      return acc;
    },
    { cash: 0, online: 0, udhari: 0 }
  );

  const exportRows = deliveries.map((d) => {
    const resolved = resolveDeliveryPayment(d);
    return {
      id: d.id,
      date: new Date(d.date).toISOString(),
      customerName: d.customer.name,
      customerType: d.customer.type,
      productName: d.product.name,
      deliveredQty: d.deliveredQty,
      returnedQty: d.returnedQty,
      pendingQty: d.pendingQty,
      paymentMode: resolved.modeLabel || d.paymentMode || "CASH",
      cashVal: resolved.cashVal,
      onlineVal: resolved.onlineVal,
      creditVal: resolved.creditVal,
    };
  });

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5 flex items-center justify-between flex-wrap gap-3">
        <PageHeader title="Delivery Ledger" subtitle="Complete delivery history" icon={<Package className="w-5 h-5" />} />
        <DeliveryLedgerExport rows={exportRows} totals={totals} />
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wide font-semibold">Total Deliveries</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">{deliveries.length}</p>
        </div>
        <div className="rounded-lg border-t-2 border-t-emerald-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wide font-semibold">Collected (Cash + Online)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">{formatCurrency(totals.cash + totals.online)}</p>
        </div>
        <div className="rounded-lg border-t-2 border-t-amber-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wide font-semibold">Credit / Udhari</p>
          <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${totals.udhari > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>
            {formatCurrency(totals.udhari)}
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {deliveries.length === 0 ? (
            <div className="px-5 py-12 text-center text-slate-400 dark:text-slate-500 text-xs">No delivery history yet</div>
          ) : (
            <>
              {deliveries.map((d) => {
                const resolved = resolveDeliveryPayment(d);
                const cashVal = resolved.cashVal;
                const onlineVal = resolved.onlineVal;
                const creditVal = resolved.creditVal;

                return (
                  <div key={`mob-ldg-${d.id}`} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{d.customer.name}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(d.date)} · <span className="font-sans">{d.product.name}</span> (×{d.deliveredQty})</p>
                      </div>
                      <PaymentBadge mode={d.paymentMode || "CASH"} />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-[10px] uppercase text-slate-400 dark:text-slate-500 font-semibold">Cash</p>
                        <p className={`font-bold font-mono tabular-nums ${cashVal > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`}>{cashVal > 0 ? formatCurrency(cashVal) : "—"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400 dark:text-slate-500 font-semibold">Online</p>
                        <p className={`font-bold font-mono tabular-nums ${onlineVal > 0 ? "text-violet-600 dark:text-violet-400" : "text-slate-400 dark:text-slate-500"}`}>{onlineVal > 0 ? formatCurrency(onlineVal) : "—"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400 dark:text-slate-500 font-semibold">Udhari</p>
                        <p className={`font-bold font-mono tabular-nums ${creditVal > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>{creditVal > 0 ? formatCurrency(creditVal) : "—"}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 space-y-1.5 text-xs">
                <p className="font-semibold text-slate-700 dark:text-slate-300">Total ({deliveries.length} records)</p>
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  <div><span className="text-slate-400 dark:text-slate-500 font-sans">Cash:</span> <strong className="text-emerald-600 dark:text-emerald-400">{totals.cash > 0 ? formatCurrency(totals.cash) : "—"}</strong></div>
                  <div><span className="text-slate-400 dark:text-slate-500 font-sans">Online:</span> <strong className="text-violet-600 dark:text-violet-400">{totals.online > 0 ? formatCurrency(totals.online) : "—"}</strong></div>
                  <div><span className="text-slate-400 dark:text-slate-500 font-sans">Udhari:</span> <strong className="text-amber-600 dark:text-amber-400">{totals.udhari > 0 ? formatCurrency(totals.udhari) : "—"}</strong></div>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Date</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Customer</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Product</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Qty</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Cash</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Online</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Udhari</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Mode</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {deliveries.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-14 text-center text-slate-400 dark:text-slate-500">No delivery history yet</td></tr>
              ) : deliveries.map((d) => {
                const resolved = resolveDeliveryPayment(d);
                const cashVal = resolved.cashVal;
                const onlineVal = resolved.onlineVal;
                const creditVal = resolved.creditVal;

                return (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 font-mono tabular-nums text-xs">{formatDate(d.date)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{d.customer.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{d.product.name}</td>
                    <td className="px-4 py-3 text-center font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">{d.deliveredQty}</td>
                    <td className={`px-4 py-3 text-right font-bold font-mono tabular-nums ${cashVal > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`}>
                      {cashVal > 0 ? formatCurrency(cashVal) : "—"}
                    </td>
                    <td className={`px-4 py-3 text-right font-bold font-mono tabular-nums ${onlineVal > 0 ? "text-violet-600 dark:text-violet-400" : "text-slate-400 dark:text-slate-500"}`}>
                      {onlineVal > 0 ? formatCurrency(onlineVal) : "—"}
                    </td>
                    <td className={`px-4 py-3 text-right font-bold font-mono tabular-nums ${creditVal > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>
                      {creditVal > 0 ? formatCurrency(creditVal) : "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <PaymentBadge mode={d.paymentMode || "CASH"} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {deliveries.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 font-semibold">
                  <td colSpan={4} className="px-4 py-3 text-slate-700 dark:text-slate-300 text-sm">
                    Total (<span className="font-mono tabular-nums">{deliveries.length}</span> records)
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 text-sm">
                    {totals.cash > 0 ? formatCurrency(totals.cash) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-violet-600 dark:text-violet-400 text-sm">
                    {totals.online > 0 ? formatCurrency(totals.online) : "—"}
                  </td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums text-sm ${totals.udhari > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {totals.udhari > 0 ? formatCurrency(totals.udhari) : "—"}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
