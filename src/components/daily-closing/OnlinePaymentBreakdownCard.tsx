"use client";

import { useState, useMemo } from "react";
import { Smartphone, Plus, RotateCcw, Trash2, ChevronDown, ChevronUp, Info } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import {
  STANDARD_ONLINE_METHODS,
  normalizePaymentMethodName,
  type OnlinePaymentBreakdownItem,
} from "@/lib/daily-closing-types";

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
  /** When true, renders an interactive Payment Methods Counter (mirroring CashDenominationCounter) */
  editable?: boolean;
  /** Callback invoked when any payment method amount is edited or a custom payment method is added/removed */
  onChange?: (updatedItems: OnlinePaymentBreakdownItem[], totalOnlineAmount: number) => void;
  defaultExpanded?: boolean;
}

export function OnlinePaymentBreakdownCard({
  items,
  totalOnlineAmount,
  title = "Online & Digital Payment Methods",
  compact = false,
  editable = false,
  onChange,
  defaultExpanded = true,
}: OnlinePaymentBreakdownCardProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customMethodName, setCustomMethodName] = useState("");
  const [customMethodAmount, setCustomMethodAmount] = useState("");

  // Build normalized rows:
  // - When editable: ALWAYS show standard delivery payment methods (PhonePe, GPay, Paytm, Paybook)
  //   plus any custom app methods from deliveries or saved closing rows.
  // - When read-only: show non-zero / modified methods + any manual remainder.
  const rows = useMemo<OnlinePaymentBreakdownItem[]>(() => {
    const incoming = items ?? [];
    if (!editable) {
      const nonZero = incoming.filter((i) => (Number(i.amount) || 0) > 0 || (Number(i.systemAmount) || 0) > 0);
      const sumItems = nonZero.reduce((s, i) => s + (Number(i.amount) || 0), 0);
      const remainder = Math.round((totalOnlineAmount - sumItems) * 100) / 100;
      if (remainder > 0.5) {
        return [
          ...nonZero,
          {
            mode: nonZero.length > 0 ? "Other / Manual Online" : "Online / UPI",
            count: 0,
            amount: remainder,
            systemAmount: 0,
            isCustom: true,
          },
        ];
      }
      return nonZero;
    }

    const byKey = new Map<string, OnlinePaymentBreakdownItem>();
    for (const std of STANDARD_ONLINE_METHODS) {
      byKey.set(std.toLowerCase(), {
        mode: std,
        count: 0,
        amount: 0,
        systemAmount: 0,
        isCustom: false,
      });
    }
    for (const raw of incoming) {
      const modeName = normalizePaymentMethodName(raw.mode);
      const key = modeName.toLowerCase();
      const prev = byKey.get(key);
      if (prev) {
        prev.count = Number(raw.count) || prev.count;
        prev.amount = Math.round((Number(raw.amount) || 0) * 100) / 100;
        prev.systemAmount = raw.systemAmount !== undefined ? Number(raw.systemAmount) : prev.systemAmount;
      } else {
        byKey.set(key, {
          mode: modeName,
          count: Number(raw.count) || 0,
          amount: Math.round((Number(raw.amount) || 0) * 100) / 100,
          systemAmount: raw.systemAmount !== undefined ? Number(raw.systemAmount) : 0,
          isCustom: raw.isCustom ?? !STANDARD_ONLINE_METHODS.some((m) => m.toLowerCase() === key),
        });
      }
    }

    // Preserve any unallocated manual remainder into "Others" so edits reconcile cleanly
    const currentSum = Array.from(byKey.values()).reduce((s, r) => s + (r.amount || 0), 0);
    const remainder = Math.round((totalOnlineAmount - currentSum) * 100) / 100;
    if (remainder > 0.5 && incoming.length === 0) {
      byKey.set("others", {
        mode: "Others",
        count: 0,
        amount: remainder,
        systemAmount: remainder,
        isCustom: true,
      });
    }

    return Array.from(byKey.values());
  }, [items, editable, totalOnlineAmount]);

  if (!editable && rows.length === 0 && totalOnlineAmount <= 0) {
    return null;
  }

  const totalCount = rows.reduce((s, r) => s + (r.count || 0), 0);
  const sumRows = Math.round(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;
  const systemTotal = Math.round(rows.reduce((s, r) => s + (Number(r.systemAmount) || 0), 0) * 100) / 100;
  const displayTotal = editable ? sumRows : totalOnlineAmount > 0 ? totalOnlineAmount : sumRows;
  const totalDelta = Math.round((displayTotal - systemTotal) * 100) / 100;

  const emitChange = (nextRows: OnlinePaymentBreakdownItem[]) => {
    if (!onChange) return;
    const nextTotal = Math.round(nextRows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;
    onChange(nextRows, nextTotal);
  };

  const handleAmountChange = (modeKey: string, valStr: string) => {
    const parsed = Math.max(0, parseFloat(valStr) || 0);
    const nextRows = rows.map((r) =>
      r.mode.toLowerCase() === modeKey.toLowerCase() ? { ...r, amount: parsed } : r
    );
    emitChange(nextRows);
  };

  const handleAddCustomMethod = () => {
    const cleanName = normalizePaymentMethodName(customMethodName);
    if (!cleanName) return;
    const amt = Math.max(0, parseFloat(customMethodAmount) || 0);
    const existingIdx = rows.findIndex((r) => r.mode.toLowerCase() === cleanName.toLowerCase());
    let nextRows: OnlinePaymentBreakdownItem[];
    if (existingIdx >= 0) {
      nextRows = rows.map((r, idx) =>
        idx === existingIdx ? { ...r, amount: Math.round(((r.amount || 0) + amt) * 100) / 100 } : r
      );
    } else {
      nextRows = [
        ...rows,
        {
          mode: cleanName,
          count: 0,
          amount: amt,
          systemAmount: 0,
          isCustom: true,
        },
      ];
    }
    emitChange(nextRows);
    setCustomMethodName("");
    setCustomMethodAmount("");
    setShowAddCustom(false);
  };

  const handleRemoveCustomMethod = (modeName: string) => {
    const nextRows = rows.filter((r) => r.mode.toLowerCase() !== modeName.toLowerCase());
    emitChange(nextRows);
  };

  const handleResetToSystem = () => {
    const nextRows = rows.map((r) => ({
      ...r,
      amount: Math.round((Number(r.systemAmount) || 0) * 100) / 100,
    }));
    emitChange(nextRows);
  };

  return (
    <div className="rounded-xl border border-purple-200/80 bg-white overflow-hidden shadow-2xs">
      <div
        role={editable ? "button" : undefined}
        onClick={editable ? () => setIsExpanded((v) => !v) : undefined}
        className={`flex items-center justify-between px-4 py-2.5 bg-purple-50/70 border-b border-purple-100 ${
          editable ? "cursor-pointer hover:bg-purple-50 transition-colors" : ""
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1 bg-purple-100 text-purple-700 rounded-md shrink-0">
            <Smartphone className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-bold text-purple-950 truncate">{title}</span>
          {editable && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">
              Editable
            </span>
          )}
          {Math.abs(totalDelta) > 0.5 && (
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                totalDelta > 0
                  ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                  : "bg-amber-100 text-amber-800 border border-amber-200"
              }`}
            >
              {totalDelta > 0
                ? `+${formatCurrency(totalDelta)} online (reduces cash due)`
                : `${formatCurrency(totalDelta)} online (increases cash due)`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-black text-purple-800 font-mono">
            {formatCurrency(displayTotal)}
          </span>
          {editable && (
            <span className="text-purple-500">
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          )}
        </div>
      </div>

      {(!editable || isExpanded) && (
        <div className={compact ? "p-2 space-y-2" : "space-y-0"}>
          {editable && (
            <div className="px-3.5 py-2 bg-indigo-50/50 border-b border-indigo-100 flex items-start gap-2 text-[11px] text-indigo-800">
              <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Edit any payment method below if a customer paid extra online (e.g., paid ₹1,000 via PhonePe and received cash change back) or switched payment apps. Expected Physical Cash updates automatically.
              </span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500">
                  <th className="py-2 px-3.5 text-[10px] font-bold uppercase tracking-wider">Payment Method</th>
                  <th className="py-2 px-3 text-[10px] font-bold uppercase tracking-wider text-right">Deliveries</th>
                  {(editable || systemTotal > 0) && Math.abs(totalDelta) > 0.5 && (
                    <th className="py-2 px-3 text-[10px] font-bold uppercase tracking-wider text-right">System Recorded</th>
                  )}
                  <th className="py-2 px-3.5 text-[10px] font-bold uppercase tracking-wider text-right">
                    {editable ? "Verified Amount (₹)" : "Amount"}
                  </th>
                  {editable && <th className="py-2 px-2 w-8" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const sty = getModePillStyle(row.mode);
                  const sysAmt = Number(row.systemAmount) || 0;
                  const diff = Math.round(((row.amount || 0) - sysAmt) * 100) / 100;
                  const showSystemCol = (editable || systemTotal > 0) && Math.abs(totalDelta) > 0.5;
                  return (
                    <tr key={row.mode} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-2 px-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${sty.bg} ${sty.text} ${sty.border}`}>
                            {row.mode}
                          </span>
                          {editable && Math.abs(diff) > 0.5 && (
                            <span
                              className={`text-[10px] font-semibold ${
                                diff > 0 ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              ({diff > 0 ? `+${formatCurrency(diff)}` : formatCurrency(diff)})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-600">
                        {row.count > 0 ? row.count : "—"}
                      </td>
                      {showSystemCol && (
                        <td className="py-2 px-3 text-right font-mono text-slate-500">
                          {formatCurrency(sysAmt)}
                        </td>
                      )}
                      <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">
                        {editable ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <span className="text-slate-400 text-[11px]">₹</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.amount === 0 ? "" : row.amount}
                              placeholder="0"
                              onChange={(e) => handleAmountChange(row.mode, e.target.value)}
                              className="w-28 text-right px-2.5 py-1 border border-purple-200 rounded-lg text-xs font-bold text-slate-900 bg-purple-50/20 focus:outline-none focus:ring-2 focus:ring-purple-500"
                            />
                          </div>
                        ) : (
                          formatCurrency(row.amount)
                        )}
                      </td>
                      {editable && (
                        <td className="py-2 px-2 text-center">
                          {row.isCustom && (row.count || 0) === 0 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomMethod(row.mode)}
                              title={`Remove ${row.mode}`}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-purple-50/40 border-t border-purple-100">
                <tr>
                  <td className="py-2 px-3.5 font-bold text-purple-950">Total Online / Digital</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-purple-800">
                    {totalCount > 0 ? totalCount : "—"}
                  </td>
                  {(editable || systemTotal > 0) && Math.abs(totalDelta) > 0.5 && (
                    <td className="py-2 px-3 text-right font-mono font-semibold text-slate-500">
                      {formatCurrency(systemTotal)}
                    </td>
                  )}
                  <td className="py-2 px-3.5 text-right font-mono font-black text-purple-900">
                    {formatCurrency(displayTotal)}
                  </td>
                  {editable && <td />}
                </tr>
              </tfoot>
            </table>
          </div>

          {editable && (
            <div className="px-3.5 py-2.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              {showAddCustom ? (
                <div className="flex flex-wrap items-center gap-2 w-full">
                  <input
                    type="text"
                    value={customMethodName}
                    onChange={(e) => setCustomMethodName(e.target.value)}
                    placeholder="App / Method name (e.g. BHIM, Razorpay, Card)"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={customMethodAmount}
                    onChange={(e) => setCustomMethodAmount(e.target.value)}
                    placeholder="Amount (₹)"
                    className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomMethod}
                    className="px-3 py-1.5 rounded-lg bg-purple-700 text-white text-xs font-bold hover:bg-purple-800 transition"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCustom(false);
                      setCustomMethodName("");
                      setCustomMethodAmount("");
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-300 transition"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAddCustom(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-lg border border-purple-200 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Payment Method / App
                  </button>
                  {Math.abs(totalDelta) > 0.5 && (
                    <button
                      type="button"
                      onClick={handleResetToSystem}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-200/60 transition"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset to Delivery System ({formatCurrency(systemTotal)})
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
