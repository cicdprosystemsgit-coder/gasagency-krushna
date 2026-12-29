"use client";

import { useState, useTransition } from "react";
import { Receipt, Plus, X, DollarSign, CreditCard, Smartphone, Banknote, Trash2, FileText } from "lucide-react";
import { createPaymentReceipt, deletePaymentReceipt } from "@/app/actions/payment-receipts";
import { PaymentReceiptSchema } from "@/lib/validation/transactions";
import { firstError } from "@/lib/validation/common";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { createCustomer } from "@/app/actions/customers";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, generateReceiptSlipPDF, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

type Customer = { id: string; name: string; phone: string; customerCode: string | null };
type ReceiptRecord = {
  id: string; receiptNo: string; amount: number; paymentMode: string;
  utrNo: string | null; date: string; notes: string | null;
  customer: { name: string; phone: string };
  collectedBy: { name: string };
};

const PAYMENT_ICONS: Record<string, React.ReactNode> = {
  CASH: <Banknote className="w-3.5 h-3.5" />,
  Cash: <Banknote className="w-3.5 h-3.5" />,
  PhonePe: <Smartphone className="w-3.5 h-3.5" />,
  GPay: <Smartphone className="w-3.5 h-3.5" />,
  Paytm: <Smartphone className="w-3.5 h-3.5" />,
  UPI: <Smartphone className="w-3.5 h-3.5" />,
  BANK_TRANSFER: <CreditCard className="w-3.5 h-3.5" />,
  CHEQUE: <FileText className="w-3.5 h-3.5" />,
};

const PAYMENT_COLORS: Record<string, { bg: string; color: string }> = {
  CASH:          { bg: "#DCFCE7", color: "#15803D" },
  Cash:          { bg: "#DCFCE7", color: "#15803D" },
  PhonePe:       { bg: "#DBEAFE", color: "#1D4ED8" },
  GPay:          { bg: "#DBEAFE", color: "#1D4ED8" },
  Paytm:         { bg: "#DBEAFE", color: "#1D4ED8" },
  UPI:           { bg: "#DBEAFE", color: "#1D4ED8" },
  BANK_TRANSFER: { bg: "#F5F3FF", color: "#7C3AED" },
  CHEQUE:        { bg: "#FEF9C3", color: "#854D0E" },
};

const getModeIcon = (mode: string) => {
  return PAYMENT_ICONS[mode] || PAYMENT_ICONS[mode.toUpperCase()] || <Smartphone className="w-3.5 h-3.5" />;
};

const getModeColor = (mode: string) => {
  return PAYMENT_COLORS[mode] || PAYMENT_COLORS[mode.toUpperCase()] || { bg: "#DBEAFE", color: "#1D4ED8" };
};

const getPaymentModeDisplay = (mode: string) => {
  if (mode === "CASH") return "Cash";
  return mode;
};

type Props = {
  receipts: ReceiptRecord[];
  customers: Customer[];
  role: string;
};

export function PaymentReceiptsClient({ receipts: initial, customers, role }: Props) {
  const [receipts, setReceipts] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [otherPaymentApp, setOtherPaymentApp] = useState("");
  const [form, setForm] = useState({
    customerId: "",
    amount: "",
    paymentMode: "CASH",
    utrNo: "",
    date: new Date().toISOString().split("T")[0],
    notes: "",
  });

  const [localCustomers, setLocalCustomers] = useState(customers);
  const [quickCustomerModal, setQuickCustomerModal] = useState(false);
  const [quickCustomerForm, setQuickCustomerForm] = useState({ name: "", phone: "", address: "", type: "DOMESTIC", email: "", customerCode: "" });
  const [quickError, setQuickError] = useState("");

  function handleQuickCustomerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setQuickError("");
    if (!quickCustomerForm.name.trim()) { setQuickError("Name is required"); return; }
    if (!quickCustomerForm.phone.trim()) { setQuickError("Phone is required"); return; }

    const fd = new FormData();
    fd.append("name", quickCustomerForm.name);
    fd.append("phone", quickCustomerForm.phone);
    if (quickCustomerForm.address) fd.append("address", quickCustomerForm.address);
    fd.append("type", quickCustomerForm.type);
    if (quickCustomerForm.email) fd.append("email", quickCustomerForm.email);
    if (quickCustomerForm.customerCode) fd.append("customerCode", quickCustomerForm.customerCode);

    startTransition(async () => {
      const res = await createCustomer(fd);
      if (res.error) { setQuickError(res.error); return; }
      if (res.customer) {
        const newCust = {
          id: (res.customer as any).id,
          name: (res.customer as any).name,
          phone: (res.customer as any).phone,
          customerCode: (res.customer as any).customerCode
        };
        setLocalCustomers(prev => [...prev, newCust]);
        setForm(prev => ({ ...prev, customerId: newCust.id }));
        setQuickCustomerModal(false);
        setQuickCustomerForm({ name: "", phone: "", address: "", type: "DOMESTIC", email: "", customerCode: "" });
      }
    });
  }

  const filteredReceipts = receipts.filter((r) => {
    const rDate = new Date(r.date);
    rDate.setHours(0, 0, 0, 0);
    if (dateFrom && rDate < new Date(dateFrom)) return false;
    if (dateTo && rDate > new Date(dateTo)) return false;
    return true;
  });

  const totalAmount = filteredReceipts.reduce((s, r) => s + r.amount, 0);

  const handleSubmit = () => {
    if (!form.customerId || !form.amount || !form.date) {
      setError("Customer, amount and date are required");
      return;
    }
    const finalPaymentMode = form.paymentMode === "Others" ? otherPaymentApp.trim() : form.paymentMode;
    if (form.paymentMode === "Others" && !otherPaymentApp.trim()) {
      setError("Please specify the payment app name");
      return;
    }

    const parsed = PaymentReceiptSchema.safeParse({
      customerId: form.customerId,
      amount: form.amount,
      paymentMode: finalPaymentMode,
      utrNo: form.utrNo || undefined,
      date: form.date,
      notes: form.notes || undefined,
    });
    if (!parsed.success) {
      setError(firstError(parsed.error));
      return;
    }

    startTransition(async () => {
      const result = await createPaymentReceipt({
        customerId: form.customerId,
        amount: Number(form.amount),
        paymentMode: finalPaymentMode,
        utrNo: form.utrNo || undefined,
        date: form.date,
        notes: form.notes || undefined,
      });
      if ("error" in result && result.error) {
        setError(result.error);
      } else if ("receipt" in result && result.receipt) {
        setReceipts((prev) => [result.receipt as unknown as ReceiptRecord, ...prev]);
        setShowForm(false);
        setForm({ customerId: "", amount: "", paymentMode: "CASH", utrNo: "", date: new Date().toISOString().split("T")[0], notes: "" });
        setOtherPaymentApp("");
        setError(null);
      }
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      await deletePaymentReceipt(id);
      setReceipts((prev) => prev.filter((r) => r.id !== id));
    });
  };

  const handlePrintReceipt = async (r: ReceiptRecord) => {
    const agency = await getClientAgencyHeader();
    await generateReceiptSlipPDF({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      receiptNo: r.receiptNo,
      date: formatDate(new Date(r.date)),
      customerName: r.customer?.name ?? "Customer",
      customerPhone: r.customer?.phone,
      amount: r.amount,
      paymentMode: getPaymentModeDisplay(r.paymentMode),
      utrNo: r.utrNo,
      collectedBy: r.collectedBy?.name ?? "Staff",
      notes: r.notes,
    });
  };

  const handleExportRegisterPDF = async () => {
    const agency = await getClientAgencyHeader();
    const period = dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Dates";
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Payment Receipts Register",
      subtitle: `Period: ${period}`,
      filename: `Payment_Receipts_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Receipts", value: pdfInt(filteredReceipts.length), tone: "info" },
        { label: "Total Collected", value: pdfCurrency(totalAmount), tone: "positive" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Receipt No", "Date", "Customer", "Phone", "Mode", "UTR / Ref", "Collected By", "Amount"]],
          body: filteredReceipts.map((r) => [
            r.receiptNo,
            formatDate(new Date(r.date)),
            r.customer?.name ?? "-",
            r.customer?.phone ?? "-",
            getPaymentModeDisplay(r.paymentMode),
            r.utrNo ?? "-",
            r.collectedBy?.name ?? "-",
            pdfCurrency(r.amount),
          ]),
          foot: [["TOTAL", "", `${pdfInt(filteredReceipts.length)} receipts`, "", "", "", "", pdfCurrency(totalAmount)]],
          columnStyles: { 7: { halign: "right", fontStyle: "bold" } },
        },
      ],
      signatures: ["Cashier", "Verified By"],
    });
  };

  const handleExportRegisterExcel = async () => {
    const period = dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Dates";
    await exportSheetsToExcel(`Payment_Receipts_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Payment Receipts",
        title: "Customer Payment Receipts Register",
        subtitle: `Period: ${period}`,
        orientation: "landscape",
        kpis: [
          { label: "Total Receipts", value: filteredReceipts.length, type: "int" },
          { label: "Total Collected", value: totalAmount, type: "currency" },
        ],
        columns: [
          { header: "Receipt No", key: "receiptNo", type: "text" },
          { header: "Date", key: "date", type: "date" },
          { header: "Customer", key: "customer", type: "text", width: 24 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Payment Mode", key: "mode", type: "text" },
          { header: "UTR / Ref", key: "utr", type: "text" },
          { header: "Collected By", key: "collectedBy", type: "text" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          { header: "Notes", key: "notes", type: "text", wrap: true, width: 26 },
        ],
        rows: filteredReceipts.map((r) => ({
          receiptNo: r.receiptNo,
          date: formatDate(new Date(r.date)),
          customer: r.customer?.name ?? "",
          phone: r.customer?.phone ?? "",
          mode: getPaymentModeDisplay(r.paymentMode),
          utr: r.utrNo ?? "",
          collectedBy: r.collectedBy?.name ?? "",
          amount: r.amount,
          notes: r.notes ?? "",
        })),
      },
    ]);
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Payment Receipts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Track and generate customer payment receipts</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} />
          <ExportActions
            onExportPDF={handleExportRegisterPDF}
            onExportExcel={handleExportRegisterExcel}
            disabled={filteredReceipts.length === 0}
          />
          <button type="button" onClick={() => setShowForm(true)} className="btn btn-primary flex items-center gap-1.5 text-xs">
            <Plus className="w-3.5 h-3.5" /> New Receipt
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border-t-2 border-t-emerald-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Total Collected</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatCurrency(totalAmount)}</p>
        </div>
        <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Total Receipts</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">{filteredReceipts.length}</p>
        </div>
        {["CASH", "UPI"].map((mode) => (
          <div key={mode} className={`rounded-lg border-t-2 ${mode === "CASH" ? "border-t-teal-600" : "border-t-violet-600"} border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">{mode} Collected</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(
                mode === "CASH"
                  ? filteredReceipts.filter((r) => r.paymentMode.toUpperCase() === "CASH").reduce((s, r) => s + r.amount, 0)
                  : filteredReceipts.filter((r) => r.paymentMode.toUpperCase() !== "CASH" && r.paymentMode.toUpperCase() !== "BANK_TRANSFER" && r.paymentMode.toUpperCase() !== "CHEQUE").reduce((s, r) => s + r.amount, 0)
              )}
            </p>
          </div>
        ))}
      </div>

      {/* New Receipt Form */}
      {showForm && (
        <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">New Payment Receipt</p>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 sm:p-5">
            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Customer *</label>
                <div className="flex gap-2">
                  <select className="input flex-1" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
                    <option value="">Select customer…</option>
                    {localCustomers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} {c.customerCode ? `(${c.customerCode})` : ""}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => { setQuickError(""); setQuickCustomerModal(true); }}
                    className="px-3 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-950 rounded-md flex items-center justify-center transition-colors font-bold text-base"
                    title="Add new customer"
                  >
                    +
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Amount (₹) *</label>
                <input className="input font-mono tabular-nums" type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Payment Mode *</label>
                <select className="input" value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>
                  <option value="CASH">Cash</option>
                  <option value="PhonePe">PhonePe</option>
                  <option value="GPay">GPay</option>
                  <option value="Paytm">Paytm</option>
                  <option value="Others">Others</option>
                </select>
              </div>
              {form.paymentMode === "Others" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Specify Payment App *</label>
                  <input
                    className="input"
                    type="text"
                    required
                    value={otherPaymentApp}
                    onChange={(e) => setOtherPaymentApp(e.target.value)}
                    placeholder="Enter payment app name..."
                  />
                </div>
              )}
              <div className="flex flex-col gap-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Date *</label>
                <CalendarPicker value={form.date} onChange={(val) => setForm({ ...form, date: val })} />
              </div>
              {form.paymentMode !== "CASH" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">UTR / Reference No</label>
                  <input className="input font-mono" value={form.utrNo} onChange={(e) => setForm({ ...form, utrNo: e.target.value })} placeholder="Transaction reference…" />
                </div>
              )}
              <div className={form.paymentMode !== "CASH" ? "" : "sm:col-span-2"}>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Notes</label>
                <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional note…" />
              </div>
            </div>
            {error && <p className="text-xs font-medium mb-3 text-rose-600 dark:text-rose-400">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={handleSubmit} disabled={isPending} className="btn btn-primary text-xs">
                {isPending ? "Saving…" : "Create Receipt"}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary text-xs">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-900 dark:text-white">All Receipts</p>
        </div>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filteredReceipts.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              No receipts found for the selected date range.
            </div>
          ) : filteredReceipts.map((r) => {
            const modeCfg = getModeColor(r.paymentMode);
            return (
              <div key={`mob-rec-${r.id}`} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">{r.receiptNo}</p>
                    <p className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 truncate">{r.customer?.name ?? "—"}</p>
                    {r.customer?.phone && <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{r.customer.phone}</p>}
                  </div>
                  <span className="font-bold font-mono tabular-nums text-sm text-emerald-600 dark:text-emerald-400 shrink-0">{formatCurrency(r.amount)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold w-fit" style={{ background: modeCfg.bg, color: modeCfg.color }}>
                    {getModeIcon(r.paymentMode)} {getPaymentModeDisplay(r.paymentMode)}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">{formatDate(new Date(r.date))} · <span className="font-sans">{r.collectedBy?.name ?? "—"}</span></span>
                </div>
                <div className="flex items-center justify-between">
                  {r.utrNo ? <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">UTR: {r.utrNo}</span> : <span />}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handlePrintReceipt(r)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-semibold"
                      title="Download Receipt PDF"
                    >
                      <FileText className="w-3 h-3" /> Receipt
                    </button>
                    {role === "ADMIN" && (
                      <button type="button" onClick={() => handleDelete(r.id)} className="text-slate-400 hover:text-rose-500 p-1" title="Delete receipt">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
              {["Receipt No", "Customer", "Amount", "Mode", "Date", "Collected By", "UTR"].map((h) => (
                <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
              ))}
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredReceipts.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                  No receipts found for the selected date range.
                </td>
              </tr>
            ) : filteredReceipts.map((r) => {
              const modeCfg = getModeColor(r.paymentMode);
              return (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">{r.receiptNo}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-medium text-[13px] text-slate-900 dark:text-slate-100">{r.customer?.name ?? "—"}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{r.customer?.phone ?? ""}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold font-mono tabular-nums text-sm text-emerald-600 dark:text-emerald-400">{formatCurrency(r.amount)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold w-fit" style={{ background: modeCfg.bg, color: modeCfg.color }}>
                      {getModeIcon(r.paymentMode)} {getPaymentModeDisplay(r.paymentMode)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(new Date(r.date))}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{r.collectedBy?.name ?? "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 font-mono">{r.utrNo ?? "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handlePrintReceipt(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold transition-colors"
                        title="Download Receipt PDF"
                      >
                        <FileText className="w-3 h-3" /> Receipt PDF
                      </button>
                      {role === "ADMIN" && (
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          className="text-slate-400 hover:text-rose-500 transition-colors"
                          title="Delete receipt"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      <Modal open={quickCustomerModal} onClose={() => setQuickCustomerModal(false)} title="Quick Add Customer" size="sm">
        <form onSubmit={handleQuickCustomerSubmit} className="space-y-4">
          {quickError && <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{quickError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Name *</label>
            <input
              type="text"
              required
              value={quickCustomerForm.name}
              onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, name: e.target.value })}
              placeholder="e.g. John Doe"
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Phone Number *</label>
            <input
              type="tel"
              required
              value={quickCustomerForm.phone}
              onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, phone: e.target.value })}
              placeholder="e.g. 9876543210"
              className="input font-mono tabular-nums"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Customer Type</label>
              <select
                value={quickCustomerForm.type}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, type: e.target.value })}
                className="input"
              >
                <option value="DOMESTIC">Domestic</option>
                <option value="COMMERCIAL">Commercial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Customer Code</label>
              <input
                type="text"
                value={quickCustomerForm.customerCode}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, customerCode: e.target.value })}
                placeholder="Optional"
                className="input font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Address</label>
            <textarea
              value={quickCustomerForm.address}
              onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, address: e.target.value })}
              placeholder="Optional address details"
              rows={2}
              className="input resize-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setQuickCustomerModal(false)}
              className="btn btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="btn btn-primary text-xs"
            >
              {isPending ? "Adding..." : "Add Customer"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
