"use client";
import { useState, useTransition, useEffect, useCallback } from "react";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { Package, ArrowDownToLine, ArrowUpFromLine, Pencil, Trash2, Plus, Boxes, Calendar, TrendingUp, TrendingDown, Navigation, FileText } from "lucide-react";
import { receiveGodownStock, dispatchToOffice, updateGodownMovement, deleteGodownMovement } from "@/app/actions/godown-inventory";
import { useGodownGps } from "@/hooks/useGodownGps";
import { LocationStatusCard } from "@/components/ui/GpsStatusBox";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

interface Movement {
  id: string; date: Date | string; moveType: "RECEIVED" | "DISPATCHED";
  qty: number; batchNo: string | null; invoiceNo: string | null; invoiceDate: Date | string | null; notes: string | null;
  product: { id: string; name: string }; recordedBy: { name: string };
  recordLat?: number | null; recordLng?: number | null; recordAccuracy?: number | null;
}
interface Product { id: string; name: string; }

function computeStock(movements: Movement[]) {
  const map: Record<string, { name: string; received: number; dispatched: number }> = {};
  movements.forEach(m => {
    if (!map[m.product.id]) map[m.product.id] = { name: m.product.name, received: 0, dispatched: 0 };
    if (m.moveType === "RECEIVED") map[m.product.id].received += m.qty;
    if (m.moveType === "DISPATCHED") map[m.product.id].dispatched += m.qty;
  });
  return Object.entries(map).map(([id, v]) => ({ id, ...v, available: v.received - v.dispatched }));
}

// Helper to get current datetime string in local timezone (YYYY-MM-DDTHH:mm)
function getLocalDateTimeString(d: Date = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

const blankForm = () => ({ productId: "", qty: "", batchNo: "", invoiceNo: "", invoiceDate: "", notes: "", date: getLocalDateTimeString() });

export function GodownInventoryClient({ initialMovements, products, userId }: {
  initialMovements: Movement[]; products: Product[]; userId: string;
}) {
  const [movements, setMovements] = useState(initialMovements);
  const [view, setView] = useState<"stock" | "history">("stock");
  const [modalType, setModalType] = useState<"receive" | "dispatch" | "edit" | null>(null);
  const [editTarget, setEditTarget] = useState<Movement | null>(null);
  const [form, setForm] = useState(blankForm());
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();

  const stock = computeStock(movements);

  const gps = useGodownGps();

  // Location is NOT auto-captured — user must tap the "Get My Location" button.
  // GPS resets when modal closes so each new modal open starts fresh in idle state.

  // Real-time date refresh: whenever a new/receive/dispatch modal opens, reset to current date
  function openReceive() {
    setForm(blankForm());
    setError(""); setEditTarget(null);
    gps.resetGps(); // Reset so idle CTA is shown fresh
    setModalType("receive");
  }
  function openDispatch() {
    setForm(blankForm());
    setError(""); setEditTarget(null);
    gps.resetGps(); // Reset so idle CTA is shown fresh
    setModalType("dispatch");
  }
  function openEdit(m: Movement) {
    setEditTarget(m);
    setForm({
      productId: m.product.id,
      qty: String(m.qty),
      batchNo: m.batchNo ?? "",
      invoiceNo: m.invoiceNo ?? "",
      invoiceDate: m.invoiceDate ? new Date(m.invoiceDate).toISOString().slice(0, 10) : "",
      notes: m.notes ?? "",
      date: getLocalDateTimeString(new Date(m.date)),
    });
    setError(""); setModalType("edit");
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.qty || Number(form.qty) <= 0) { setError("Enter a valid quantity"); return; }
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    fd.append("recordedById", userId);

    if (modalType === "receive" || modalType === "dispatch") {
      if (gps.gps.lat !== null) fd.append("recordLat", String(gps.gps.lat));
      if (gps.gps.lng !== null) fd.append("recordLng", String(gps.gps.lng));
      if (gps.gps.accuracy !== null) fd.append("recordAccuracy", String(gps.gps.accuracy));
    }

    startTransition(async () => {
      if (modalType === "edit" && editTarget) {
        const res = await updateGodownMovement(editTarget.id, fd);
        if (res.error) { setError(res.error); return; }
        setMovements(p => p.map(m => m.id === editTarget.id ? {
          ...m,
          qty: Number(form.qty),
          batchNo: form.batchNo || null,
          invoiceNo: form.invoiceNo || null,
          invoiceDate: form.invoiceDate ? new Date(form.invoiceDate) : null,
          notes: form.notes || null,
          date: new Date(form.date),
        } : m));
      } else if (modalType === "receive") {
        if (!form.productId) { setError("Select a product"); return; }
        const res = await receiveGodownStock(fd);
        if (res.error) { setError(res.error); return; }
        if (res.record) setMovements(p => [res.record! as Movement, ...p]);
      } else if (modalType === "dispatch") {
        if (!form.productId) { setError("Select a product"); return; }
        const res = await dispatchToOffice(fd);
        if (res.error) { setError(res.error); return; }
        if (res.record) setMovements(p => [res.record! as Movement, ...p]);
      }
      setModalType(null); setError("");
    });
  }

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Delete Movement Record?",
      message: "Are you sure you want to delete this stock movement record? This will adjust your stock balance.",
      confirmText: "Delete Record",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await deleteGodownMovement(id);
      if (res.error) { setError(res.error); return; }
      setMovements(p => p.filter(m => m.id !== id));
    });
  }

  const dispatchableProducts = stock.filter(s => s.available > 0);
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const fmtDate = (d: Date | string) => { const dt = new Date(d); return `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`; };
  const fmtTime = (d: Date | string) => new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  async function handleExportPDF() {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Godown Inventory Stock & Movement Log",
      subtitle: `Total Products: ${stock.length} | Movements: ${movements.length}`,
      filename: `Godown_Inventory_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Products Tracked", value: pdfInt(stock.length), tone: "info" },
        { label: "Total Received", value: pdfInt(movements.filter(m => m.moveType === "RECEIVED").reduce((a, m) => a + m.qty, 0)), tone: "positive" },
        { label: "Total Dispatched", value: pdfInt(movements.filter(m => m.moveType === "DISPATCHED").reduce((a, m) => a + m.qty, 0)), tone: "warning" },
        { label: "Net Available", value: pdfInt(stock.reduce((a, s) => a + s.available, 0)), tone: "neutral" },
      ],
      sections: [
        {
          kind: "table",
          heading: "1. Current Stock Levels",
          head: [["Product", "Total Received", "Dispatched to Office", "Available Stock"]],
          body: stock.map((s) => [s.name, pdfInt(s.received), pdfInt(s.dispatched), pdfInt(s.available)]),
          foot: [[
            "TOTAL",
            pdfInt(stock.reduce((a, s) => a + s.received, 0)),
            pdfInt(stock.reduce((a, s) => a + s.dispatched, 0)),
            pdfInt(stock.reduce((a, s) => a + s.available, 0)),
          ]],
          columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold" } },
        },
        ...(movements.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "2. Movement History (Recent 100)",
                head: [["Date", "Type", "Product", "Qty", "Batch / Invoice", "Recorded By", "Notes"]],
                body: movements.slice(0, 100).map((m) => [
                  fmtDate(m.date),
                  m.moveType,
                  m.product.name,
                  pdfInt(m.qty),
                  m.invoiceNo || m.batchNo || "-",
                  m.recordedBy.name,
                  m.notes || "-",
                ]),
                columnStyles: { 3: { halign: "right" as const, fontStyle: "bold" as const } },
              },
            ]
          : []),
      ],
      signatures: ["Godown Keeper", "Manager Verification"],
    });
  }

  async function handleExportExcel() {
    await exportSheetsToExcel(`Godown_Inventory_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Stock Levels",
        title: "Godown Current Stock Levels",
        orientation: "portrait",
        columns: [
          { header: "Product", key: "name", type: "text", width: 26 },
          { header: "Total Received", key: "received", type: "int", sumTotal: true },
          { header: "Dispatched to Office", key: "dispatched", type: "int", sumTotal: true },
          { header: "Available Stock", key: "available", type: "int", sumTotal: true },
        ],
        rows: stock,
      },
      {
        name: "Movement History",
        title: "Godown Stock Movements",
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "text" },
          { header: "Type", key: "moveType", type: "text" },
          { header: "Product", key: "productName", type: "text", width: 24 },
          { header: "Qty", key: "qty", type: "int", sumTotal: true },
          { header: "Batch No", key: "batchNo", type: "text" },
          { header: "Invoice No", key: "invoiceNo", type: "text" },
          { header: "Recorded By", key: "recordedBy", type: "text" },
          { header: "Notes", key: "notes", type: "text", wrap: true, width: 28 },
        ],
        rows: movements.map((m) => ({
          date: fmtDate(m.date),
          moveType: m.moveType,
          productName: m.product.name,
          qty: m.qty,
          batchNo: m.batchNo ?? "",
          invoiceNo: m.invoiceNo ?? "",
          recordedBy: m.recordedBy.name,
          notes: m.notes ?? "",
        })),
      },
    ]);
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-white">Godown Inventory</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Manage product stock — receive from company, dispatch to office</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <ExportActions onExportPDF={handleExportPDF} onExportExcel={handleExportExcel} />
          <button type="button" onClick={openReceive} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors">
            <ArrowDownToLine className="w-3.5 h-3.5" /> Receive Stock
          </button>
          <button
            type="button"
            onClick={openDispatch}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors"
          >
            <ArrowUpFromLine className="w-3.5 h-3.5" /> Dispatch to Office
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: "Products Tracked", value: stock.length, icon: <Boxes className="w-4 h-4" />, accentCls: "border-t-blue-600", iconCls: "bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200/70 dark:border-blue-800/60", valCls: "text-blue-600 dark:text-blue-400" },
          { label: "Total Received", value: movements.filter(m => m.moveType === "RECEIVED").reduce((a, m) => a + m.qty, 0), icon: <TrendingDown className="w-4 h-4" />, accentCls: "border-t-emerald-600", iconCls: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/60", valCls: "text-emerald-600 dark:text-emerald-400" },
          { label: "Total Dispatched", value: movements.filter(m => m.moveType === "DISPATCHED").reduce((a, m) => a + m.qty, 0), icon: <TrendingUp className="w-4 h-4" />, accentCls: "border-t-violet-600", iconCls: "bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 border-violet-200/70 dark:border-violet-800/60", valCls: "text-violet-600 dark:text-violet-400" },
        ].map(k => (
          <div key={k.label} className={`rounded-lg border-t-2 ${k.accentCls} border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex items-center gap-3`}>
            <div className={`w-9 h-9 rounded-md border flex items-center justify-center shrink-0 ${k.iconCls}`}>{k.icon}</div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{k.label}</p>
              <p className={`text-xl font-bold font-mono tabular-nums leading-tight mt-0.5 ${k.valCls}`}>{k.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* View toggle */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {([["stock", "Stock Levels"], ["history", "Movement History"]] as const).map(([v, label]) => (
          <button
            type="button"
            key={v}
            onClick={() => setView(v)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${view === v ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Stock levels */}
      {view === "stock" && (
        stock.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] py-16 text-center">
            <Boxes className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">No inventory yet — click &quot;Receive Stock&quot; to begin</p>
          </div>
        ) : (
          <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Current Stock — All Products</p>
              <p className="text-[11px] mt-0.5 text-slate-500 dark:text-slate-400">Net available = total received − dispatched to office</p>
            </div>
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {stock.map((s) => (
                <div key={`mob-stk-${s.id}`} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60">
                        <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      </div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{s.name}</span>
                    </div>
                    <span className={`inline-flex px-2 py-0.5 rounded-md border font-bold font-mono tabular-nums text-xs shrink-0 ${s.available > 0 ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"}`}>
                      {s.available} avail
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><p className="text-[10px] uppercase font-semibold text-slate-400 dark:text-slate-500">Received</p><p className="font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">{s.received}</p></div>
                    <div><p className="text-[10px] uppercase font-semibold text-slate-400 dark:text-slate-500">Dispatched</p><p className="font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">{s.dispatched}</p></div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                  {["Product", "Total Received", "Dispatched to Office", "Net Available"].map(h => (
                    <th key={h} className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stock.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-md flex items-center justify-center bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60">
                          <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{s.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 font-bold font-mono tabular-nums text-sm text-blue-600 dark:text-blue-400">{s.received}</td>
                    <td className="px-5 py-3 font-bold font-mono tabular-nums text-sm text-violet-600 dark:text-violet-400">{s.dispatched}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-md border font-bold font-mono tabular-nums text-sm ${s.available > 0 ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"}`}>
                        {s.available}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )
      )}

      {/* Movement history */}
      {view === "history" && (
        movements.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] py-16 text-center">
            <Calendar className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">No movements recorded yet</p>
          </div>
        ) : (
          <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">All Movements (<span className="font-mono tabular-nums">{movements.length}</span>)</p>
            </div>
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {movements.map((m) => (
                <div key={`mob-mov-${m.id}`} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{m.product.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{fmtDate(m.date)} · {fmtTime(m.date)}</p>
                    </div>
                    <span className={`font-bold font-mono tabular-nums text-sm shrink-0 ${m.moveType === "RECEIVED" ? "text-blue-600 dark:text-blue-400" : "text-violet-600 dark:text-violet-400"}`}>
                      {m.moveType === "RECEIVED" ? "+" : "-"}{m.qty}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${m.moveType === "RECEIVED" ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"}`}>
                      {m.moveType === "RECEIVED" ? "↓ Received" : "↑ To Office"}
                    </span>
                    <span className="font-mono">{m.invoiceNo ? `Inv: ${m.invoiceNo}` : m.batchNo ? `Batch: ${m.batchNo}` : ""}</span>
                  </div>
                  {m.notes && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{m.notes}</p>}
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                    {["Date & Time", "Product", "Type", "Qty", "Invoice", "Batch", "Notes", "By", "GPS", "Actions"].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium font-mono tabular-nums text-slate-900 dark:text-slate-100">{fmtDate(m.date)}</p>
                        <p className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{fmtTime(m.date)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Package className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{m.product.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${m.moveType === "RECEIVED" ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"}`}>
                          {m.moveType === "RECEIVED" ? "↓ Received" : "↑ To Office"}
                        </span>
                      </td>
                      <td className={`px-4 py-3 font-bold font-mono tabular-nums text-sm ${m.moveType === "RECEIVED" ? "text-blue-600 dark:text-blue-400" : "text-violet-600 dark:text-violet-400"}`}>{m.qty}</td>
                      <td className="px-4 py-3">
                        {m.invoiceNo ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 w-fit">{m.invoiceNo}</span>
                            {m.invoiceDate && <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{fmtDate(m.invoiceDate)}</span>}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">{m.batchNo || "—"}</td>
                      <td className="px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">{m.notes || "—"}</td>
                      <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">{m.recordedBy.name}</td>
                      <td className="px-4 py-3">
                        {m.recordLat && m.recordLng ? (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${m.recordLat},${m.recordLng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 rounded px-1.5 py-0.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors inline-flex items-center gap-0.5 whitespace-nowrap"
                            title="Movement Geolocation"
                          >
                            Map <Navigation className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            title="Edit"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m.id)}
                            title="Delete"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        )
      )}

      {/* Modal */}
      <Modal
        open={modalType !== null}
        onClose={() => { setModalType(null); setError(""); }}
        title={modalType === "receive" ? "Receive Stock at Godown" : modalType === "dispatch" ? "Dispatch Products to Office" : "Edit Movement"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="text-xs font-medium px-3 py-2.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">{error}</div>}

          {(modalType === "receive" || modalType === "dispatch") && (
            <LocationStatusCard
              location={{
                lat: gps.gps.lat,
                lng: gps.gps.lng,
                accuracy: gps.gps.accuracy,
                status: gps.gps.loading ? "loading" : gps.gps.lat !== null ? "success" : gps.gps.error ? "denied" : "idle",
                error: gps.gps.error,
                hint: gps.gps.hint ?? null,
              }}
              onCapture={gps.captureGps}
              showWhenIdle
              label="Record Location"
            />
          )}

          {/* Stock hint for dispatch */}
          {modalType === "dispatch" && stock.length > 0 && (
            <div className="rounded-lg px-3 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
              <p className="text-[11px] font-semibold mb-1.5 text-emerald-700 dark:text-emerald-300">Available in godown:</p>
              <div className="flex flex-wrap gap-2">
                {stock.map(s => (
                  <span key={s.id} className={`text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md border ${s.available > 0 ? "bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800" : "bg-rose-100/80 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800"}`}>
                    <span className="font-sans">{s.name}:</span> <strong>{s.available}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Product + Date row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {modalType !== "edit" && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product *</label>
                <CustomSelect
                  value={form.productId}
                  onChange={(val) => setForm({ ...form, productId: val })}
                  options={(modalType === "dispatch"
                    ? dispatchableProducts.map((s) => ({ value: s.id, label: `${s.name} (avail: ${s.available})` }))
                    : products.map((p) => ({ value: p.id, label: p.name }))
                  )}
                  placeholder="Select Product..."
                  size="sm"
                />
              </div>
            )}
            {modalType === "edit" && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product</label>
                <input value={editTarget?.product.name} disabled className="input opacity-60" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Date &amp; Time *</label>
              <input type="datetime-local" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className="input font-mono tabular-nums" />
            </div>
          </div>

          {/* Quantity + Batch row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Quantity *</label>
              <input
                type="number"
                min="1"
                value={form.qty}
                onChange={e => setForm({ ...form, qty: e.target.value })}
                placeholder="0"
                className={`input text-center text-lg font-bold font-mono tabular-nums ${modalType === "dispatch" ? "text-violet-600 dark:text-violet-400" : "text-blue-600 dark:text-blue-400"}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Batch / Ref No / HSN No.</label>
              <input value={form.batchNo} onChange={e => setForm({ ...form, batchNo: e.target.value })} placeholder="e.g., LOT-001" className="input font-mono" />
            </div>
          </div>

          {/* Invoice No + Invoice Date row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <FileText className="w-3 h-3" /> Invoice No.
              </label>
              <input value={form.invoiceNo} onChange={e => setForm({ ...form, invoiceNo: e.target.value })}
                placeholder="e.g., INV-2024-001" className="input text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Invoice Issue Date</label>
              <CalendarPicker value={form.invoiceDate} onChange={d => setForm({ ...form, invoiceDate: d })} className="w-full" />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Notes</label>
            <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} className="input resize-none" placeholder="Optional remarks…" />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => { setModalType(null); setError(""); }} className="btn btn-secondary">Cancel</button>
            <button type="submit" disabled={isPending} className="btn btn-primary">
              {isPending ? "Saving…" : modalType === "edit" ? "Update" : modalType === "receive" ? "Record Receipt" : "Dispatch"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
