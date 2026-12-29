"use client";

import { useState } from "react";
import {
  ArrowDownToLine, Package, Calendar, TrendingDown, TrendingUp,
  Boxes, ChevronDown, ChevronUp,
} from "lucide-react";

interface Movement {
  id: string;
  date: Date | string;
  moveType: "RECEIVED" | "DISPATCHED";
  qty: number;
  batchNo: string | null;
  notes: string | null;
  product: { id: string; name: string };
  recordedBy: { name: string };
}

// Compute net stock per product
function computeStock(movements: Movement[]) {
  const map: Record<string, { name: string; received: number; dispatched: number }> = {};
  movements.forEach(m => {
    if (!map[m.product.id]) map[m.product.id] = { name: m.product.name, received: 0, dispatched: 0 };
    if (m.moveType === "RECEIVED")   map[m.product.id].received   += m.qty;
    if (m.moveType === "DISPATCHED") map[m.product.id].dispatched += m.qty;
  });
  return Object.entries(map).map(([id, v]) => ({ id, ...v, inOffice: v.dispatched }));
}

interface Props {
  movements: Movement[];
}

export function OfficeInventorySection({ movements }: Props) {
  const [expanded, setExpanded] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Only dispatched movements = what has arrived in office from godown
  const dispatched = movements.filter(m => m.moveType === "DISPATCHED");
  const stockLevels = computeStock(movements);

  // Group dispatched by month for history
  const byMonth = new Map<string, Movement[]>();
  dispatched.forEach(m => {
    const key = new Date(m.date).toLocaleDateString("en-CA").slice(0, 7);
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(m);
  });

  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  function fmtMonth(ym: string) {
    const [y, mo] = ym.split("-");
    return `${MONTHS[Number(mo) - 1]} ${y}`;
  }

  const totalReceived = dispatched.reduce((a, m) => a + m.qty, 0);

  return (
    <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      {/* Section header */}
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        className={`w-full flex items-center justify-between px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${expanded ? "border-b border-slate-100 dark:border-slate-800" : ""}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60">
            <ArrowDownToLine className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">Stock Received from Godown</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">Products dispatched from godown to this office</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-[11px] font-semibold font-mono tabular-nums px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60">
            {totalReceived} units received
          </span>
          {expanded ? <ChevronUp className="w-4 h-4 text-slate-400 dark:text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500" />}
        </div>
      </button>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Stock summary cards */}
          {stockLevels.length === 0 ? (
            <div className="py-10 text-center rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-200 dark:border-slate-700">
              <Boxes className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No stock received from godown yet</p>
              <p className="text-[11px] mt-1 text-slate-400 dark:text-slate-500">Godown keeper must dispatch products to office first</p>
            </div>
          ) : (
            <>
              {/* Per-product cards */}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                {stockLevels.map(s => (
                  <div key={s.id} className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5">
                    <div className="flex items-center gap-2 mb-2.5">
                      <div className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60">
                        <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      </div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{s.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <TrendingDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Received at office</span>
                      </div>
                      <span className="font-bold font-mono tabular-nums text-base text-blue-600 dark:text-blue-400">{s.inOffice}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent dispatches table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Recent Dispatches</p>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(h => !h)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {historyOpen ? "Hide full history ↑" : "Show full history ↓"}
                  </button>
                </div>

                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                  {/* Mobile Vertical Cards (< 768px) */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {dispatched.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">No dispatches recorded</div>
                    ) : (historyOpen ? dispatched : dispatched.slice(0, 5)).map((m) => (
                      <div key={`mob-ois-${m.id}`} className="p-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{m.product.name}</span>
                          <span className="font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">{m.qty}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                          <span>{new Date(m.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                          <span className="font-sans">By {m.recordedBy.name}</span>
                        </div>
                        {(m.batchNo || m.notes) && <p className="text-[11px] text-slate-500 dark:text-slate-400">{[m.batchNo, m.notes].filter(Boolean).join(" · ")}</p>}
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                        {["Date", "Product", "Qty", "Batch / Ref", "Notes", "By"].map(h => (
                          <th key={h} className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(historyOpen ? dispatched : dispatched.slice(0, 5)).map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-2.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {new Date(m.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <Package className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400" />
                              <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{m.product.name}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-bold font-mono tabular-nums text-[13px] text-blue-600 dark:text-blue-400">{m.qty}</td>
                          <td className="px-4 py-2.5 text-xs font-mono text-slate-500 dark:text-slate-400">{m.batchNo || "—"}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{m.notes || "—"}</td>
                          <td className="px-4 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">{m.recordedBy.name}</td>
                        </tr>
                      ))}
                      {dispatched.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">No dispatches recorded</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  </div>
                </div>

                {/* Month-grouped summary (only when history is open) */}
                {historyOpen && byMonth.size > 0 && (
                  <div className="mt-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Month-wise Summary</p>
                    {Array.from(byMonth.entries()).map(([ym, items]) => {
                      const total = items.reduce((a, m) => a + m.qty, 0);
                      return (
                        <div key={ym} className="flex items-center justify-between px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{fmtMonth(ym)}</span>
                          </div>
                          <div className="flex items-center gap-3 text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">{items.length} dispatch{items.length > 1 ? "es" : ""}</span>
                            <span className="font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">{total} units</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
