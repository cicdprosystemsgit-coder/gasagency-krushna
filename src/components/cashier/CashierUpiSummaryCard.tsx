import { QrCode } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import Link from "next/link";

export interface CashierUpiSummaryItem {
  accountLabel: string;
  upiId: string;
  driverName: string;
  confirmedAmount: number;
  confirmedCount: number;
  utrs: string[];
}

export function CashierUpiSummaryCard({
  dateKey,
  items,
  auditHref,
}: {
  dateKey: string;
  items: CashierUpiSummaryItem[];
  auditHref: string;
}) {
  if (items.length === 0) return null;

  const grandTotal = items.reduce((s, i) => s + i.confirmedAmount, 0);

  return (
    <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Direct UPI QR Collections by Merchant Account ({dateKey})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Confirmed QR payments grouped by assigned UPI account and delivery boy (Total: {formatCurrency(grandTotal)})
            </p>
          </div>
        </div>
        <Link
          href={auditHref}
          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
        >
          Open Full UPI Audit →
        </Link>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Delivery Boy</th>
              <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Merchant / UPI Account</th>
              <th className="px-4 py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">Txns</th>
              <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Recorded UTRs</th>
              <th className="px-4 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500">Confirmed Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((it, idx) => (
              <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{it.driverName}</td>
                <td className="px-4 py-2.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">{it.accountLabel}</p>
                  <p className="text-[11px] font-mono text-slate-400">{it.upiId}</p>
                </td>
                <td className="px-4 py-2.5 text-center font-mono">{it.confirmedCount}</td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {it.utrs.length > 0 ? it.utrs.join(", ") : "—"}
                </td>
                <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(it.confirmedAmount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

