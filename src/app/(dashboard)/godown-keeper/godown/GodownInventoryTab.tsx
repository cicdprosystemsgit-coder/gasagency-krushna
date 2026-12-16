"use client";

import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { formatDateTime } from "@/lib/utils";
import {
  Package, ArrowDownToLine, ArrowUpFromLine, Plus,
  Boxes, TrendingUp, TrendingDown, Calendar,
} from "lucide-react";
import { receiveGodownStock, dispatchToOffice } from "@/app/actions/godown-inventory";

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

interface Product {
  id: string;
  name: string;
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
      {children}
    </label>
  );
}

function ErrorBanner({ msg }: { msg: string }) {
  return (
    <div className="text-xs font-medium px-3 py-2.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
      {msg}
    </div>
  );
}

// Compute net stock per product from movements
function computeStock(movements: Movement[]) {
  const map: Record<string, { name: string; received: number; dispatched: number }> = {};
  movements.forEach(m => {
    if (!map[m.product.id]) map[m.product.id] = { name: m.product.name, received: 0, dispatched: 0 };
    if (m.moveType === "RECEIVED")   map[m.product.id].received   += m.qty;
    if (m.moveType === "DISPATCHED") map[m.product.id].dispatched += m.qty;
  });
  return Object.entries(map).map(([id, v]) => ({ id, ...v, available: v.received - v.dispatched }));
}

export function GodownInventoryTab({
  initialMovements,
  products,
  userId,
  selectedMonth,
}: {
  initialMovements: Movement[];
  products: Product[];
  userId: string;
  selectedMonth: string;
}) {
  const [movements, setMovements] = useState(initialMovements);
  const [receiveModal, setReceiveModal] = useState(false);
  const [dispatchModal, setDispatchModal] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [view, setView] = useState<"stock" | "history">("stock");

  const [rForm, setRForm] = useState({ productId: "", qty: "", batchNo: "", notes: "", date: new Date().toISOString().slice(0, 10) });
  const [dForm, setDForm] = useState({ productId: "", qty: "", notes: "", date: new Date().toISOString().slice(0, 10) });

  // Filter movements to selected month
  const filteredMovements = movements.filter(m => {
    const d = new Date(m.date).toLocaleDateString("en-CA");
    return d.slice(0, 7) === selectedMonth;
  });

  const stockLevels = computeStock(movements); // always from ALL movements for correct balance

  function submitReceive(e: React.FormEvent) {
    e.preventDefault();
    if (!rForm.productId) { setError("Select a product"); return; }
    if (!rForm.qty || Number(rForm.qty) <= 0) { setError("Enter a valid quantity"); return; }
    const fd = new FormData();
    Object.entries(rForm).forEach(([k, v]) => fd.append(k, v));
    fd.append("recordedById", userId);
    startTransition(async () => {
      const res = await receiveGodownStock(fd);
      if (res.error) { setError(res.error); return; }
      if (res.record) {
        setMovements(p => [res.record! as Movement, ...p]);
        setReceiveModal(false);
        setRForm({ productId: "", qty: "", batchNo: "", notes: "", date: new Date().toISOString().slice(0, 10) });
        setError("");
      }
    });
  }

  function submitDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!dForm.productId) { setError("Select a product"); return; }
    if (!dForm.qty || Number(dForm.qty) <= 0) { setError("Enter a valid quantity"); return; }
    const fd = new FormData();
    Object.entries(dForm).forEach(([k, v]) => fd.append(k, v));
    fd.append("recordedById", userId);
    startTransition(async () => {
      const res = await dispatchToOffice(fd);
      if (res.error) { setError(res.error); return; }
      if (res.record) {
        setMovements(p => [res.record! as Movement, ...p]);
        setDispatchModal(false);
        setDForm({ productId: "", qty: "", notes: "", date: new Date().toISOString().slice(0, 10) });
        setError("");
      }
    });
  }

  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const [y, m] = selectedMonth.split("-");
  const monthLabel = `${MONTHS[Number(m) - 1]} ${y}`;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Inventory — {monthLabel}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage product stock: receive from company, dispatch to office
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => { setError(""); setReceiveModal(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" /> Receive Stock
          </button>
          <button
            type="button"
            onClick={() => { setError(""); setDispatchModal(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors"
          >
            <ArrowUpFromLine className="w-3.5 h-3.5" /> Dispatch to Office
          </button>
        </div>
      </div>

      {/* View toggle */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {(["stock", "history"] as const).map(v => (
          <button
            type="button"
            key={v}
            onClick={() => setView(v)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${view === v ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            {v === "stock" ? "Current Stock" : "Movement History"}
          </button>
        ))}
      </div>

      {/* Stock levels view */}
      {view === "stock" && (
        <div className="space-y-2">
          {stockLevels.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] py-16 text-center">
              <Boxes className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No inventory recorded yet</p>
              <p className="text-xs mt-1 text-slate-400 dark:text-slate-500">Click &quot;Receive Stock&quot; to log the first product arrival</p>
            </div>
          ) : (
            <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Current Stock Levels (All Time)</p>
                <p className="text-[11px] mt-0.5 text-slate-500 dark:text-slate-400">Net available = total received − dispatched to office</p>
              </div>
              {/* Mobile Vertical Cards (< 768px) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {stockLevels.map((s) => (
                  <div key={`mob-gkl-${s.id}`} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{s.name}</span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md border font-bold font-mono tabular-nums text-xs ${s.available > 0 ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"}`}>
                        {s.available} avail
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><p className="text-[10px] uppercase font-semibold text-slate-400 dark:text-slate-500">Received</p><p className="font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">{s.received}</p></div>
                      <div><p className="text-[10px] uppercase font-semibold text-slate-400 dark:text-slate-500">Dispatched</p><p className="font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{s.dispatched}</p></div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                    {["Product", "Total Received", "Dispatched to Office", "Net Available"].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stockLevels.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60">
                            <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          </div>
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{s.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <TrendingDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span className="font-bold font-mono tabular-nums text-sm text-blue-600 dark:text-blue-400">{s.received}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="font-bold font-mono tabular-nums text-sm text-emerald-600 dark:text-emerald-400">{s.dispatched}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border font-bold font-mono tabular-nums text-sm ${s.available > 0 ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"}`}>
                          {s.available}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Movement history view — grouped by day */}
      {view === "history" && (
        <div className="space-y-3">
          {filteredMovements.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] py-16 text-center">
              <Calendar className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">No movements in {monthLabel}</p>
            </div>
          ) : (
            (() => {
              // Group by day
              const byDay = new Map<string, Movement[]>();
              filteredMovements.forEach(m => {
                const day = new Date(m.date).toLocaleDateString("en-CA");
                if (!byDay.has(day)) byDay.set(day, []);
                byDay.get(day)!.push(m);
              });
              return Array.from(byDay.entries()).map(([day, items]) => {
                const dayLabel = new Date(day + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
                const received   = items.filter(m => m.moveType === "RECEIVED").reduce((a, m) => a + m.qty, 0);
                const dispatched = items.filter(m => m.moveType === "DISPATCHED").reduce((a, m) => a + m.qty, 0);
                return (
                  <div key={day} className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
                    <div className="flex items-center justify-between flex-wrap gap-2 px-4 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">{dayLabel}</span>
                        <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60">
                          {items.length} movement{items.length > 1 ? "s" : ""}
                        </span>
                      </div>
                      <div className="flex gap-3 text-[11px] font-mono tabular-nums font-semibold">
                        {received   > 0 && <span className="text-blue-600 dark:text-blue-400">↓ Received: {received}</span>}
                        {dispatched > 0 && <span className="text-emerald-600 dark:text-emerald-400">↑ Dispatched: {dispatched}</span>}
                      </div>
                    </div>
                    {/* Mobile Vertical List (< 768px) */}
                    <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {items.map((m) => (
                        <div key={`mob-gkm-${m.id}`} className="p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{m.product.name}</span>
                            <span className={`font-bold font-mono tabular-nums text-sm ${m.moveType === "RECEIVED" ? "text-blue-600 dark:text-blue-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                              {m.moveType === "RECEIVED" ? "+" : "-"}{m.qty}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{m.moveType === "RECEIVED" ? "↓ Received" : "↑ To Office"} · {m.recordedBy.name}</span>
                            <span className="font-mono tabular-nums">{new Date(m.date).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
                          </div>
                          {(m.batchNo || m.notes) && <p className="text-[11px] text-slate-500 dark:text-slate-400">{[m.batchNo, m.notes].filter(Boolean).join(" · ")}</p>}
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                          {["Product", "Type", "Qty", "Batch / Ref", "Notes", "Recorded By", "Time"].map(h => (
                            <th key={h} className="px-4 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {items.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <Package className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                                <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{m.product.name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${m.moveType === "RECEIVED" ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"}`}>
                                {m.moveType === "RECEIVED" ? "↓ Received" : "↑ To Office"}
                              </span>
                            </td>
                            <td className={`px-4 py-2.5 font-bold font-mono tabular-nums text-sm ${m.moveType === "RECEIVED" ? "text-blue-600 dark:text-blue-400" : "text-emerald-600 dark:text-emerald-400"}`}>{m.qty}</td>
                            <td className="px-4 py-2.5 text-xs font-mono text-slate-500 dark:text-slate-400">{m.batchNo || "—"}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{m.notes || "—"}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">{m.recordedBy.name}</td>
                            <td className="px-4 py-2.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {new Date(m.date).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  </div>
                );
              });
            })()
          )}
        </div>
      )}

      {/* ── Modal: Receive Stock ── */}
      <Modal open={receiveModal} onClose={() => setReceiveModal(false)} title="Receive Stock at Godown">
        <form onSubmit={submitReceive} className="space-y-4">
          {error && <ErrorBanner msg={error} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Product *</FieldLabel>
              <select value={rForm.productId} onChange={e => setRForm({ ...rForm, productId: e.target.value })} className="input">
                <option value="">Choose product…</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel>Date *</FieldLabel>
              <CalendarPicker value={rForm.date} onChange={d => setRForm({ ...rForm, date: d })} clearable={false} className="w-full" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Quantity *</FieldLabel>
              <input type="number" min="1" value={rForm.qty} onChange={e => setRForm({ ...rForm, qty: e.target.value })} placeholder="0" className="input text-center text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <FieldLabel>Batch / Ref No/HSN No.</FieldLabel>
              <input value={rForm.batchNo} onChange={e => setRForm({ ...rForm, batchNo: e.target.value })} placeholder="e.g., LOT-001" className="input font-mono" />
            </div>
          </div>
          <div>
            <FieldLabel>Notes (optional)</FieldLabel>
            <textarea value={rForm.notes} onChange={e => setRForm({ ...rForm, notes: e.target.value })} rows={2} className="input resize-none" placeholder="Any remarks…" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setReceiveModal(false)} className="btn btn-secondary">Cancel</button>
            <button type="submit" disabled={isPending} className="btn btn-primary">{isPending ? "Saving…" : "Record Receipt"}</button>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Dispatch to Office ── */}
      <Modal open={dispatchModal} onClose={() => setDispatchModal(false)} title="Dispatch Products to Office">
        <form onSubmit={submitDispatch} className="space-y-4">
          {error && <ErrorBanner msg={error} />}
          {/* Stock quick-reference */}
          {stockLevels.length > 0 && (
            <div className="rounded-lg px-3 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
              <p className="text-[11px] font-semibold mb-1.5 text-emerald-700 dark:text-emerald-300">Available stock in godown:</p>
              <div className="flex flex-wrap gap-2">
                {stockLevels.map(s => (
                  <span key={s.id} className={`text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md border ${s.available > 0 ? "bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800" : "bg-rose-100/80 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800"}`}>
                    <span className="font-sans">{s.name}:</span> <strong>{s.available}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Product *</FieldLabel>
              <select value={dForm.productId} onChange={e => setDForm({ ...dForm, productId: e.target.value })} className="input">
                <option value="">Choose product…</option>
                {stockLevels.filter(s => s.available > 0).map(s => (
                  <option key={s.id} value={s.id}>{s.name} (avail: {s.available})</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Date *</FieldLabel>
              <CalendarPicker value={dForm.date} onChange={d => setDForm({ ...dForm, date: d })} clearable={false} className="w-full" />
            </div>
          </div>
          <div>
            <FieldLabel>Quantity to dispatch *</FieldLabel>
            <input type="number" min="1" value={dForm.qty} onChange={e => setDForm({ ...dForm, qty: e.target.value })} placeholder="0" className="input text-center text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <FieldLabel>Notes (optional)</FieldLabel>
            <textarea value={dForm.notes} onChange={e => setDForm({ ...dForm, notes: e.target.value })} rows={2} className="input resize-none" placeholder="e.g., Morning batch for office" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setDispatchModal(false)} className="btn btn-secondary">Cancel</button>
            <button type="submit" disabled={isPending} className="btn btn-primary">{isPending ? "Dispatching…" : "Dispatch to Office"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
