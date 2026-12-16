"use client";

import { useState, useTransition, useRef } from "react";
import { Download, Upload, FileSpreadsheet, Users, Truck, DollarSign, CreditCard, CheckCircle2, AlertTriangle, X, FileText, Package, Landmark, Receipt, Wallet } from "lucide-react";
import { getExportExcelSpec, exportToPDF, importCustomersFromExcel, importOpeningStockFromExcel, type ExportType, type PdfExportType } from "@/app/actions/export";
import { exportSheetsToExcel } from "@/lib/download-client";
import { openPdfBase64Preview } from "@/lib/export-preview-bridge";
import { DateRangePicker } from "@/components/ui/DateRangePicker";

const EXPORTS: { type: ExportType; label: string; desc: string; icon: React.ReactNode; color: string }[] = [
  { type: "customers",        label: "Customers",        desc: "All customers with outstanding balance",  icon: <Users className="w-5 h-5" />,       color: "#2563EB" },
  { type: "employees",        label: "Employees",        desc: "Staff list with bank and role details",   icon: <Users className="w-5 h-5" />,       color: "#7C3AED" },
  { type: "deliveries",       label: "Deliveries",       desc: "Delivery records with cash collected",    icon: <Truck className="w-5 h-5" />,       color: "#16A34A" },
  { type: "expenses",         label: "Expenses",         desc: "Expense ledger by category",              icon: <DollarSign className="w-5 h-5" />,  color: "#D97706" },
  { type: "credit-ledger",    label: "Credit Ledger",    desc: "Full udhari and payment history",         icon: <CreditCard className="w-5 h-5" />,  color: "#DC2626" },
  { type: "company-payments", label: "Company Payments", desc: "Oil company COGS & UTR ledger",           icon: <Landmark className="w-5 h-5" />,    color: "#B91C1C" },
  { type: "commercial-sales", label: "Commercial Sales", desc: "Commercial cylinder sales & balances",    icon: <Package className="w-5 h-5" />,     color: "#0891B2" },
  { type: "payment-receipts", label: "Payment Receipts", desc: "Customer payment receipt register",       icon: <Receipt className="w-5 h-5" />,     color: "#059669" },
  { type: "salaries",         label: "Salary Drawings",  desc: "Monthly payroll & advance drawings",      icon: <Wallet className="w-5 h-5" />,      color: "#4F46E5" },
];

const PDF_EXPORTS: { type: PdfExportType; label: string; desc: string; color: string }[] = [
  { type: "deliveries",       label: "Deliveries PDF",       desc: "Date-range delivery report",     color: "#16A34A" },
  { type: "expenses",         label: "Expenses PDF",         desc: "Date-range expense report",      color: "#D97706" },
  { type: "credit-ledger",    label: "Credit Ledger PDF",    desc: "Udhari & payment statement PDF", color: "#DC2626" },
  { type: "company-payments", label: "Company Payments PDF", desc: "Oil company COGS ledger PDF",    color: "#B91C1C" },
  { type: "commercial-sales", label: "Commercial Sales PDF", desc: "Commercial sales report PDF",    color: "#0891B2" },
  { type: "payment-receipts", label: "Payment Receipts PDF", desc: "Receipts register PDF",          color: "#059669" },
];

export function ExportPageClient() {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isPending, startTransition] = useTransition();
  const [activeExport, setActiveExport] = useState<string | null>(null);

  // Customer import
  const [importResult, setImportResult] = useState<{ imported?: number; errors?: string[] } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const customerFileRef = useRef<HTMLInputElement>(null);

  // Opening stock import
  const [stockResult, setStockResult] = useState<{ imported?: number; errors?: string[] } | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);
  const stockFileRef = useRef<HTMLInputElement>(null);

  const handleExcelExport = (type: ExportType) => {
    setActiveExport(type);
    startTransition(async () => {
      const spec = await getExportExcelSpec(type, { from: fromDate || undefined, to: toDate || undefined });
      setActiveExport(null);
      if ("error" in spec) { alert(spec.error); return; }
      await exportSheetsToExcel(spec.filename, spec.sheets);
    });
  };

  const handlePdfExport = (type: PdfExportType) => {
    setActiveExport(`pdf-${type}`);
    startTransition(async () => {
      const result = await exportToPDF(type, { from: fromDate || undefined, to: toDate || undefined });
      setActiveExport(null);
      if ("error" in result) { alert(result.error); return; }
      openPdfBase64Preview({
        filename: result.filename,
        title: PDF_EXPORTS.find((x) => x.type === type)?.label || "PDF Report",
        base64: result.base64,
      });
    });
  };

  const handleCustomerImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = (reader.result as string).split(",")[1] ?? (reader.result as string);
      startTransition(async () => {
        const res = await importCustomersFromExcel(b64);
        if ("error" in res) { setImportError(res.error); return; }
        setImportResult(res); setImportError(null);
        if (customerFileRef.current) customerFileRef.current.value = "";
      });
    };
    reader.readAsDataURL(file);
  };

  const handleStockImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = (reader.result as string).split(",")[1] ?? (reader.result as string);
      startTransition(async () => {
        const res = await importOpeningStockFromExcel(b64);
        if ("error" in res) { setStockError(res.error); return; }
        setStockResult(res); setStockError(null);
        if (stockFileRef.current) stockFileRef.current.value = "";
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5">
        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Data Export &amp; Import</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Export reports to Excel or PDF, or import data in bulk</p>
      </div>

      {/* Date filter */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">Date Range Filter (applies to Deliveries &amp; Expenses)</p>
        <div className="flex items-center gap-3 flex-wrap">
          <DateRangePicker
            dateFrom={fromDate}
            dateTo={toDate}
            onChange={(from, to) => {
              setFromDate(from);
              setToDate(to);
            }}
          />
          {(fromDate || toDate) && (
            <button type="button" onClick={() => { setFromDate(""); setToDate(""); }} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer">
              <X className="w-3.5 h-3.5" /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Excel exports */}
      <div>
        <p className="text-[11px] font-semibold mb-2.5 uppercase tracking-wider text-slate-500 dark:text-slate-400">Excel (.xlsx)</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {EXPORTS.map((ex) => (
            <div key={ex.type} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col">
              <div className="flex items-center gap-3 mb-3.5">
                <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: ex.color + "18", color: ex.color }}>
                  {ex.icon}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{ex.label}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{ex.desc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleExcelExport(ex.type)}
                disabled={isPending && activeExport === ex.type}
                className="mt-auto btn flex items-center justify-center gap-2 text-xs font-semibold rounded-md disabled:opacity-50"
                style={{ background: ex.color, color: "#FFFFFF" }}
              >
                {isPending && activeExport === ex.type
                  ? <><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Generating…</>
                  : <><Download className="w-3.5 h-3.5" />Export .xlsx</>}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* PDF exports */}
      <div>
        <p className="text-[11px] font-semibold mb-2.5 uppercase tracking-wider text-slate-500 dark:text-slate-400">PDF Reports</p>
        <div className="grid sm:grid-cols-2 gap-3.5">
          {PDF_EXPORTS.map((ex) => (
            <div key={ex.type} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: ex.color + "18", color: ex.color }}>
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{ex.label}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{ex.desc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handlePdfExport(ex.type)}
                disabled={isPending && activeExport === `pdf-${ex.type}`}
                className="btn w-full sm:w-auto flex items-center justify-center gap-2 text-xs font-semibold rounded-md shrink-0 disabled:opacity-50"
                style={{ background: ex.color, color: "#FFFFFF" }}
              >
                {isPending && activeExport === `pdf-${ex.type}`
                  ? <><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Generating…</>
                  : <><Download className="w-3.5 h-3.5" />Export PDF</>}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Import section */}
      <div className="grid sm:grid-cols-2 gap-3.5">
        {/* Customer import */}
        <div className="rounded-lg border-t-2 border-t-emerald-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <div className="flex items-center gap-2.5 mb-4">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Import Customers</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Bulk-add customers from Excel</p>
            </div>
          </div>
          <div className="mb-4 p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Columns:</p>
            <div className="flex gap-1.5 flex-wrap">
              {["A: Name", "B: Phone", "C: Type (DOMESTIC/COMMERCIAL)", "D: Address"].map((col) => (
                <span key={col} className="text-[11px] px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">{col}</span>
              ))}
            </div>
          </div>
          <input ref={customerFileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleCustomerImport} />
          <button type="button" onClick={() => customerFileRef.current?.click()} disabled={isPending} className="btn btn-primary flex items-center gap-2 text-xs">
            <Upload className="w-3.5 h-3.5" />{isPending ? "Importing…" : "Choose Excel File"}
          </button>
          <ImportResult result={importResult} error={importError} label="customer" />
        </div>

        {/* Opening stock import */}
        <div className="rounded-lg border-t-2 border-t-violet-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <div className="flex items-center gap-2.5 mb-4">
            <Package className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Import Opening Stock</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Bulk-load initial cylinder stock for a new agency</p>
            </div>
          </div>
          <div className="mb-4 p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Columns:</p>
            <div className="flex gap-1.5 flex-wrap">
              {["A: Product Name (exact)", "B: Quantity", "C: Date (optional)", "D: Notes (optional)"].map((col) => (
                <span key={col} className="text-[11px] px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">{col}</span>
              ))}
            </div>
          </div>
          <input ref={stockFileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleStockImport} />
          <button type="button" onClick={() => stockFileRef.current?.click()} disabled={isPending} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white transition-colors">
            <Upload className="w-3.5 h-3.5" />{isPending ? "Importing…" : "Choose Excel File"}
          </button>
          <ImportResult result={stockResult} error={stockError} label="product" />
        </div>
      </div>
    </div>
  );
}

function ImportResult({ result, error, label }: { result: { imported?: number; errors?: string[] } | null; error: string | null; label: string }) {
  return (
    <>
      {result && (
        <div className="mt-4 p-4 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
              {result.imported} {label}{result.imported !== 1 ? "s" : ""} imported
            </p>
          </div>
          {result.errors && result.errors.length > 0 && (
            <div>
              <p className="text-xs font-medium mb-1 text-amber-700 dark:text-amber-300 font-mono tabular-nums">{result.errors.length} row{result.errors.length !== 1 ? "s" : ""} skipped:</p>
              <ul className="space-y-0.5">
                {result.errors.map((err, i) => <li key={i} className="text-xs text-amber-800 dark:text-amber-300/90">• {err}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
      {error && (
        <div className="mt-4 p-3 rounded-md flex items-start gap-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>
        </div>
      )}
    </>
  );
}
