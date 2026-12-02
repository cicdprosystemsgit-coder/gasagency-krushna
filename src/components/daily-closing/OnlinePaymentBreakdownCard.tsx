"use client";

import { Smartphone } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { OnlinePaymentBreakdownItem } from "@/lib/daily-closing-helpers";

function getModePillStyle(mode: string): { bg: string; text: string; border: string } {
  const lower = mode.toLowerCase();
  if (lower.includes("phonepe")) {
    return { bg: "bg-purple-50", text: "text-purple-800", border: "border-purple-200" };
  }
  if (lower.includes("gpay") || lower.includes("google")) {
    return { bg: "bg-emerald-50", text: "text-emerald-800", border: "border-emerald-200" };
  }
  if (lower.includes("paytm")) {
    return { bg: "bg-sky-50", text: "text-sky-800", border: "border-sky-200" };
  }
  if (lower.includes("paybook")) {
    return { bg: "bg-teal-50", text: "text-teal-800", border: "border-teal-200" };
  }
  return { bg: "bg-indigo-50", text: "text-indigo-800", border: "border-indigo-200" };
}

interface OnlinePaymentBreakdownCardProps {
  items?: OnlinePaymentBreakdownItem[] | null;
  totalOnlineAmount: number;
  title?: string;
  compact?: boolean;
}

export function OnlinePaymentBreakdownCard({
  items,
  totalOnlineAmount,
  title = "Online Payment Breakdown",
  compact = false,
}: OnlinePaymentBreakdownCardProps) {
  const baseItems = (items ?? []).filter((i) => i.amount > 0);
  const sumItems = baseItems.reduce((s, i) => s + i.amount, 0);
  const remainder = Math.round((totalOnlineAmount - sumItems) * 100) / 100;

  const displayRows: OnlinePaymentBreakdownItem[] =
    remainder > 0.5
      ? [...baseItems, { mode: baseItems.length > 0 ? "Other / Manual Online" : "Online / UPI", count: 0, amount: remainder }]
      : baseItems;

  if (displayRows.length === 0 && totalOnlineAmount <= 0) {
    return null;
  }

  const totalCount = displayRows.reduce((s, r) => s + r.count, 0);
  const displayTotal = totalOnlineAmount > 0 ? totalOnlineAmount : sumItems;

  return (
    <div className={`rounded-xl border border-purple-200/80 bg-white overflow-hidden shadow-2xs ${compact ? "" : ""}`}>
      <div className="flex items-center justify-between px-4 py-2.5 bg-purple-50/70 border-b border-purple-100">
        <div className="flex items-center gap-2">
          <div className="p-1 bg-purple-100 text-purple-700 rounded-md">
            <Smartphone className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-bold text-purple-950">{title}</span>
        </div>
        <span className="text-xs font-black text-purple-800 font-mono">
          {formatCurrency(displayTotal)}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500">
              <th className="py-2 px-3.5 text-[10px] font-bold uppercase tracking-wider">Online Type / App</th>
              <th className="py-2 px-3.5 text-[10px] font-bold uppercase tracking-wider text-right">Txns</th>
              <th className="py-2 px-3.5 text-[10px] font-bold uppercase tracking-wider text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {displayRows.map((row) => {
              const sty = getModePillStyle(row.mode);
              return (
                <tr key={row.mode} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-2 px-3.5">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${sty.bg} ${sty.text} ${sty.border}`}>
                      {row.mode}
                    </span>
                  </td>
                  <td className="py-2 px-3.5 text-right font-mono font-semibold text-slate-600">
                    {row.count > 0 ? row.count : "—"}
                  </td>
                  <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">
                    {formatCurrency(row.amount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-purple-50/40 border-t border-purple-100">
            <tr>
              <td className="py-2 px-3.5 font-bold text-purple-950">Total Online Payments</td>
              <td className="py-2 px-3.5 text-right font-mono font-bold text-purple-800">
                {totalCount > 0 ? totalCount : "—"}
              </td>
              <td className="py-2 px-3.5 text-right font-mono font-black text-purple-900">
                {formatCurrency(displayTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

