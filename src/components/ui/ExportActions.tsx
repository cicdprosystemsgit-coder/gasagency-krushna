"use client";

import { useState } from "react";
import { FileText, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface ExportActionsProps {
  onExportPDF?: () => Promise<void> | void;
  onExportExcel?: () => Promise<void> | void;
  pdfLabel?: string;
  excelLabel?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}

export function ExportActions({
  onExportPDF,
  onExportExcel,
  pdfLabel = "Export PDF",
  excelLabel = "Export Excel",
  size = "sm",
  disabled = false,
  className = "",
}: ExportActionsProps) {
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [loadingExcel, setLoadingExcel] = useState(false);

  const btnPadding = size === "sm" ? "px-3 py-1.5 text-xs" : "px-3.5 py-2 text-xs";

  async function handlePdf() {
    if (!onExportPDF || loadingPdf) return;
    setLoadingPdf(true);
    try {
      await onExportPDF();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    } finally {
      setLoadingPdf(false);
    }
  }

  async function handleExcel() {
    if (!onExportExcel || loadingExcel) return;
    setLoadingExcel(true);
    try {
      await onExportExcel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate Excel");
    } finally {
      setLoadingExcel(false);
    }
  }

  return (
    <div className={`inline-flex flex-wrap items-center gap-2 print:hidden ${className}`}>
      {onExportPDF && (
        <button
          type="button"
          onClick={handlePdf}
          disabled={disabled || loadingPdf}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold transition-colors disabled:opacity-50 ${btnPadding}`}
        >
          {loadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
          <span>{loadingPdf ? "Generating..." : pdfLabel}</span>
        </button>
      )}
      {onExportExcel && (
        <button
          type="button"
          onClick={handleExcel}
          disabled={disabled || loadingExcel}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold transition-colors disabled:opacity-50 ${btnPadding}`}
        >
          {loadingExcel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
          <span>{loadingExcel ? "Building..." : excelLabel}</span>
        </button>
      )}
    </div>
  );
}

