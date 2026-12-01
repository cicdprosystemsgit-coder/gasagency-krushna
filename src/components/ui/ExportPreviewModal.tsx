"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Download,
  Printer,
  RotateCcw,
  FileText,
  FileSpreadsheet,
  SlidersHorizontal,
  Check,
  Loader2,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildPdfReport,
  pdfSafeText,
  type PdfFormat,
  type PdfFontDensity,
  type PdfHeaderStyle,
  type PdfOrientation,
  type PdfReportOptions,
} from "@/lib/pdf-builder";
import type { ExcelSheetSpec, ExcelTableBlock, ExcelWorkbookCustomization } from "@/lib/excel-builder";
import { generateExcelWorkbookAction } from "@/app/actions/excel-export";
import {
  deliverExportFile,
  getClientAgencyHeader,
  isMobileDevice,
  MIME_PDF,
  MIME_XLSX,
} from "@/lib/download-client";
import type { ExportPreviewRequest } from "@/lib/export-preview-bridge";

const PDF_ACCENTS: { label: string; rgb: [number, number, number]; hex: string }[] = [
  { label: "Slate Dark", rgb: [15, 23, 42], hex: "#0F172A" },
  { label: "Royal Blue", rgb: [29, 78, 216], hex: "#1D4ED8" },
  { label: "Indigo", rgb: [67, 56, 202], hex: "#4338CA" },
  { label: "Emerald", rgb: [4, 120, 87], hex: "#047857" },
  { label: "Crimson", rgb: [185, 28, 28], hex: "#B91C1C" },
];

const EXCEL_THEMES: { label: string; argb: string; hex: string }[] = [
  { label: "Slate Dark", argb: "FF0F172A", hex: "#0F172A" },
  { label: "Royal Blue", argb: "FF1D4ED8", hex: "#1D4ED8" },
  { label: "Indigo", argb: "FF4338CA", hex: "#4338CA" },
  { label: "Emerald", argb: "FF047857", hex: "#047857" },
  { label: "Crimson", argb: "FF991B1B", hex: "#991B1B" },
];

interface Props {
  request: ExportPreviewRequest | null;
  onClose: () => void;
}

export function ExportPreviewModal({ request, onClose }: Props) {
  if (!request) return null;

  if (request.kind === "pdf-builder") {
    return <PdfBuilderStudio key={request.options.filename + request.options.title} initialOptions={request.options} onClose={onClose} />;
  }
  if (request.kind === "pdf-blob") {
    return <PdfBlobPreview request={request} onClose={onClose} />;
  }
  return (
    <ExcelBuilderStudio
      key={request.filename}
      initialFilename={request.filename}
      initialSheets={request.sheets}
      initialCustomization={request.customization}
      onClose={onClose}
    />
  );
}

// â”€â”€ 1. Fixed-Template PDF Preview â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function PdfBlobPreview({
  request,
  onClose,
}: {
  request: Extract<ExportPreviewRequest, { kind: "pdf-blob" }>;
  onClose: () => void;
}) {
  const [filename, setFilename] = useState(request.filename);
  const [isDownloading, setIsDownloading] = useState(false);
  const [mobileView] = useState(() => isMobileDevice());
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setFilename(request.filename);
    return () => {
      if (request.revokeOnClose) {
        URL.revokeObjectURL(request.blobUrl);
      }
    };
  }, [request]);

  async function handleDownload() {
    setIsDownloading(true);
    try {
      const cleanName = filename.trim().endsWith(".pdf") ? filename.trim() : `${filename.trim() || "document"}.pdf`;
      let blob = request.blob;
      if (!blob) {
        const resp = await fetch(request.blobUrl);
        blob = await resp.blob();
      }
      await deliverExportFile({
        filename: cleanName,
        mime: MIME_PDF,
        fileType: "pdf",
        blob,
      });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download PDF");
    } finally {
      setIsDownloading(false);
    }
  }

  function handlePrint() {
    iframeRef.current?.contentWindow?.focus();
    iframeRef.current?.contentWindow?.print();
  }

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-zinc-800 w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                PDF Document Preview â€” {request.title}
              </h2>
              <p className="text-[11px] text-slate-500">Review document or rename file before downloading</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 w-44 sm:w-48 font-mono"
              aria-label="PDF Filename"
            />
            {!mobileView && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
            >
              {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {isDownloading ? "Saving..." : "Download PDF"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
              aria-label="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-200/70 p-2 sm:p-4 overflow-auto flex items-center justify-center">
          {mobileView ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-md p-6 max-w-md w-full text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-100">
                <FileText className="w-8 h-8" />
              </div>
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase tracking-wider mb-2">
                  PDF Ready
                </span>
                <h3 className="text-base font-bold text-slate-900">{request.title}</h3>
                <p className="text-xs font-mono text-slate-500 mt-1 break-all">{filename}</p>
                {request.blob && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Size: {(request.blob.size / 1024).toFixed(1)} KB
                  </p>
                )}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tap <strong>Download PDF</strong> below to save this document directly to your phone&apos;s{" "}
                <strong>Downloads</strong> folder with progress &amp; folder notification.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                disabled={isDownloading}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
              >
                {isDownloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {isDownloading ? "Preparing & Downloading..." : "Download PDF to Phone"}
              </button>
            </div>
          ) : (
            <iframe ref={iframeRef} src={request.blobUrl} title={request.title} className="w-full h-full rounded-xl border border-slate-300 bg-white" />
          )}
        </div>
      </div>
    </div>
  );
}

// â”€â”€ 2. Full Live PDF Customization Studio â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function PdfBuilderStudio({
  initialOptions,
  onClose,
}: {
  initialOptions: PdfReportOptions;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialOptions.title);
  const [subtitle, setSubtitle] = useState(initialOptions.subtitle || "");
  const [filename, setFilename] = useState(initialOptions.filename);
  const [orientation, setOrientation] = useState<PdfOrientation>(initialOptions.orientation ?? "portrait");
  const [format, setFormat] = useState<PdfFormat>(initialOptions.format ?? "a4");
  const [fontDensity, setFontDensity] = useState<PdfFontDensity>(initialOptions.fontDensity ?? "standard");
  const [headerStyle, setHeaderStyle] = useState<PdfHeaderStyle>(initialOptions.headerStyle ?? "classic");
  const [accentColor, setAccentColor] = useState<[number, number, number]>(initialOptions.accentColor ?? [15, 23, 42]);
  const [showKpis, setShowKpis] = useState(initialOptions.showKpis ?? true);
  const [showNotes, setShowNotes] = useState(initialOptions.showNotes ?? true);
  const [showSignatures, setShowSignatures] = useState(initialOptions.showSignatures ?? true);
  const [signaturesText, setSignaturesText] = useState((initialOptions.signatures ?? ["Prepared By", "Verified By"]).join(", "));
  const [footerNote, setFooterNote] = useState(initialOptions.footerNote ?? "");
  const [hiddenCols, setHiddenCols] = useState<Record<number, number[]>>(initialOptions.hiddenColumnIndexes ?? {});
  const [showCustomizer, setShowCustomizer] = useState(true);

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [previewTab, setPreviewTab] = useState<"sheet" | "frame">(() => (isMobileDevice() ? "sheet" : "frame"));
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const tableSections = useMemo(
    () =>
      initialOptions.sections
        .map((s) => (s.kind === "table" ? s : null))
        .filter((s): s is Extract<PdfReportOptions["sections"][number], { kind: "table" }> => Boolean(s)),
    [initialOptions.sections]
  );

  const mergedOptions = useMemo<PdfReportOptions>(() => {
    const sigs = signaturesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      ...initialOptions,
      title: title || initialOptions.title,
      subtitle,
      filename: filename.trim().endsWith(".pdf") ? filename.trim() : `${filename.trim() || "report"}.pdf`,
      orientation,
      format,
      fontDensity,
      headerStyle,
      accentColor,
      showKpis,
      showNotes,
      showSignatures,
      signatures: showSignatures ? (sigs.length > 0 ? sigs : ["Prepared By", "Verified By"]) : [],
      footerNote,
      hiddenColumnIndexes: hiddenCols,
    };
  }, [
    initialOptions,
    title,
    subtitle,
    filename,
    orientation,
    format,
    fontDensity,
    headerStyle,
    accentColor,
    showKpis,
    showNotes,
    showSignatures,
    signaturesText,
    footerNote,
    hiddenCols,
  ]);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setIsRendering(true);

    const timer = setTimeout(async () => {
      try {
        const res = await buildPdfReport({
          ...mergedOptions,
          outputMode: "bloburl",
          skipPreview: true,
        });
        if (!cancelled && res.blobUrl) {
          createdUrl = res.blobUrl;
          setBlobUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return res.blobUrl!;
          });
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Failed to render PDF preview");
        }
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [mergedOptions]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleToggleCol(tblIdx: number, colIdx: number, totalCols: number) {
    setHiddenCols((prev) => {
      const cur = prev[tblIdx] ?? [];
      const isHidden = cur.includes(colIdx);
      if (!isHidden && cur.length >= totalCols - 1) {
        toast.info("At least one column must remain visible");
        return prev;
      }
      return {
        ...prev,
        [tblIdx]: isHidden ? cur.filter((c) => c !== colIdx) : [...cur, colIdx],
      };
    });
  }

  function handleReset() {
    setTitle(initialOptions.title);
    setSubtitle(initialOptions.subtitle || "");
    setFilename(initialOptions.filename);
    setOrientation(initialOptions.orientation ?? "portrait");
    setFormat(initialOptions.format ?? "a4");
    setFontDensity(initialOptions.fontDensity ?? "standard");
    setHeaderStyle(initialOptions.headerStyle ?? "classic");
    setAccentColor(initialOptions.accentColor ?? [15, 23, 42]);
    setShowKpis(initialOptions.showKpis ?? true);
    setShowNotes(initialOptions.showNotes ?? true);
    setShowSignatures(initialOptions.showSignatures ?? true);
    setSignaturesText((initialOptions.signatures ?? ["Prepared By", "Verified By"]).join(", "));
    setFooterNote(initialOptions.footerNote ?? "");
    setHiddenCols(initialOptions.hiddenColumnIndexes ?? {});
  }

  async function handleDownload() {
    setIsDownloading(true);
    try {
      await buildPdfReport({
        ...mergedOptions,
        outputMode: "download",
        skipPreview: true,
      });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download PDF");
    } finally {
      setIsDownloading(false);
    }
  }

  function handlePrint() {
    iframeRef.current?.contentWindow?.focus();
    iframeRef.current?.contentWindow?.print();
  }

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-zinc-800 w-full max-w-7xl h-[93vh] flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                PDF Preview &amp; Customization Studio
              </h2>
              <p className="text-[11px] text-slate-500">
                Customize orientation, paper size, theme, columns, headers &amp; signatures before downloading
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setPreviewTab("sheet")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                  previewTab === "sheet" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Visual Sheet
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab("frame")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                  previewTab === "frame" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                PDF Frame
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomizer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showCustomizer ? "Hide Customize" : "Customize"}
            </button>
            {previewTab === "frame" && (
              <button
                type="button"
                onClick={handlePrint}
                disabled={!blobUrl || isRendering}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
            >
              {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {isDownloading ? "Downloading..." : "Download PDF"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
              aria-label="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Live Visual Sheet or Native PDF Iframe */}
          <div className="flex-1 bg-slate-200/70 p-2 sm:p-3 relative overflow-auto min-h-[45vh]">
            {previewTab === "frame" ? (
              <>
                {isRendering && (
                  <div className="absolute inset-0 z-10 bg-slate-900/15 backdrop-blur-[1px] flex items-center justify-center">
                    <div className="px-4 py-2.5 rounded-xl bg-white shadow-lg border border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <Loader2 className="w-4 h-4 animate-spin text-rose-600" /> Updating PDF preview...
                    </div>
                  </div>
                )}
                {blobUrl ? (
                  <iframe
                    ref={iframeRef}
                    src={blobUrl}
                    title="Live PDF Preview"
                    className="w-full h-full rounded-xl border border-slate-300 bg-white"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                    Preparing PDF preview...
                  </div>
                )}
              </>
            ) : (
              <PdfVisualSheetPreview options={mergedOptions} />
            )}
          </div>

          {/* Right Customization Sidebar */}
          {showCustomizer && (
            <aside className="w-full lg:w-88 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-y-auto p-4 space-y-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">PDF Customization</span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>

              {/* Document Title, Subtitle & Filename */}
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Filename</label>
                  <input
                    type="text"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Report Title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subtitle / Period</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Layout & Paper */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">Orientation</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["portrait", "landscape"] as const).map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => setOrientation(o)}
                        className={`py-1.5 rounded-lg text-xs font-semibold capitalize border transition ${
                          orientation === o ? "bg-slate-900 text-white border-slate-900" : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Paper Size</label>
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value as PdfFormat)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="a4">A4</option>
                      <option value="a5">A5</option>
                      <option value="letter">Letter</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Text Density</label>
                    <select
                      value={fontDensity}
                      onChange={(e) => setFontDensity(e.target.value as PdfFontDensity)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="compact">Compact</option>
                      <option value="standard">Standard</option>
                      <option value="comfortable">Comfortable</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">Header Banner Style</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ["classic", "Classic Line"],
                        ["banner", "Full Banner"],
                      ] as const
                    ).map(([st, lbl]) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setHeaderStyle(st)}
                        className={`py-1.5 rounded-lg text-xs font-semibold border transition ${
                          headerStyle === st ? "bg-slate-900 text-white border-slate-900" : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">Accent Theme</label>
                  <div className="flex items-center gap-2">
                    {PDF_ACCENTS.map((c) => {
                      const active = c.rgb.every((v, idx) => v === accentColor[idx]);
                      return (
                        <button
                          key={c.label}
                          type="button"
                          title={c.label}
                          onClick={() => setAccentColor(c.rgb)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center border-2 transition ${
                            active ? "border-slate-900 scale-110" : "border-transparent"
                          }`}
                          style={{ backgroundColor: c.hex }}
                        >
                          {active && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Section Visibility & Signatures */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-600">Document Elements</p>
                {initialOptions.kpis && initialOptions.kpis.length > 0 && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={showKpis} onChange={(e) => setShowKpis(e.target.checked)} className="rounded" />
                    Show KPI Summary Cards
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} className="rounded" />
                  Show Audit Notes
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={showSignatures} onChange={(e) => setShowSignatures(e.target.checked)} className="rounded" />
                  Show Signature Footer Strip
                </label>
                {showSignatures && (
                  <input
                    type="text"
                    value={signaturesText}
                    onChange={(e) => setSignaturesText(e.target.value)}
                    placeholder="Prepared By, Verified By, Admin"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1 mt-2">Custom Footer Remark</label>
                  <input
                    type="text"
                    value={footerNote}
                    onChange={(e) => setFooterNote(e.target.value)}
                    placeholder="Optional custom note at bottom..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Table Columns Toggle */}
              {tableSections.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-600">Visible Table Columns</p>
                  {tableSections.map((sec, tblIdx) => {
                    const headers = sec.head[0] ?? [];
                    const hidden = hiddenCols[tblIdx] ?? [];
                    return (
                      <div key={tblIdx} className="space-y-1.5">
                        {sec.heading && <p className="text-[10px] font-bold text-slate-500 uppercase">{sec.heading}</p>}
                        <div className="flex flex-wrap gap-1.5">
                          {headers.map((h, cIdx) => {
                            const visible = !hidden.includes(cIdx);
                            return (
                              <button
                                key={cIdx}
                                type="button"
                                onClick={() => handleToggleCol(tblIdx, cIdx, headers.length)}
                                className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition ${
                                  visible
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-slate-50 text-slate-400 border-slate-200 line-through"
                                }`}
                              >
                                {h || `Col ${cIdx + 1}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
// â”€â”€ 3. Interactive Excel Preview & Customization Studio â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function ExcelBuilderStudio({
  initialFilename,
  initialSheets,
  initialCustomization,
  onClose,
}: {
  initialFilename: string;
  initialSheets: ExcelSheetSpec[];
  initialCustomization?: ExcelWorkbookCustomization;
  onClose: () => void;
}) {
  const [filename, setFilename] = useState(initialFilename);
  const [sheets, setSheets] = useState<ExcelSheetSpec[]>(() =>
    initialSheets.map((s) => ({ ...s }))
  );
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [excludedSheets, setExcludedSheets] = useState<number[]>(initialCustomization?.excludedSheetIndexes ?? []);
  const [excludedColKeys, setExcludedColKeys] = useState<Record<number, string[]>>(initialCustomization?.excludedColumnKeys ?? {});
  const [headerBgHex, setHeaderBgHex] = useState(initialCustomization?.headerBgHex ?? "FF0F172A");
  const [orientationOverride, setOrientationOverride] = useState<"portrait" | "landscape">(
    initialCustomization?.orientationOverride ?? initialSheets[0]?.orientation ?? "landscape"
  );
  const [showTitleBanner, setShowTitleBanner] = useState(initialCustomization?.showTitleBanner ?? true);
  const [showKpis, setShowKpis] = useState(initialCustomization?.showKpis ?? true);
  const [showTotals, setShowTotals] = useState(initialCustomization?.showTotals ?? true);
  const [zebraStripes, setZebraStripes] = useState(initialCustomization?.zebraStripes ?? true);
  const [showBorders, setShowBorders] = useState(initialCustomization?.showBorders ?? true);
  const [freezeHeader, setFreezeHeader] = useState(initialCustomization?.freezeHeader ?? true);
  const [fitToWidth, setFitToWidth] = useState(initialCustomization?.fitToWidth ?? true);
  const [showCustomizer, setShowCustomizer] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [agencyName, setAgencyName] = useState("Gas Agency");
  const [agencySub, setAgencySub] = useState("");

  useEffect(() => {
    getClientAgencyHeader().then((meta) => {
      setAgencyName(meta.name);
      setAgencySub(meta.subtitle);
    });
  }, []);

  const activeSheet = sheets[activeSheetIdx] ?? sheets[0];
  const themeObj = EXCEL_THEMES.find((t) => t.argb === headerBgHex) ?? EXCEL_THEMES[0];

  const blocks: ExcelTableBlock[] = useMemo(() => {
    if (!activeSheet) return [];
    const raw =
      activeSheet.sections && activeSheet.sections.length > 0
        ? activeSheet.sections
        : activeSheet.columns
        ? [{ columns: activeSheet.columns, rows: activeSheet.rows ?? [], totalsRow: activeSheet.totalsRow }]
        : [];
    const hidden = new Set(excludedColKeys[activeSheetIdx] ?? []);
    return raw.map((b) => ({
      ...b,
      columns: b.columns.filter((c) => !hidden.has(c.key)),
    }));
  }, [activeSheet, activeSheetIdx, excludedColKeys]);

  const allSheetColumns = useMemo(() => {
    if (!activeSheet) return [];
    const raw =
      activeSheet.sections && activeSheet.sections.length > 0
        ? activeSheet.sections
        : activeSheet.columns
        ? [{ columns: activeSheet.columns }]
        : [];
    const seen = new Set<string>();
    const list: { key: string; header: string }[] = [];
    raw.forEach((b) =>
      b.columns.forEach((c) => {
        if (!seen.has(c.key)) {
          seen.add(c.key);
          list.push({ key: c.key, header: c.header });
        }
      })
    );
    return list;
  }, [activeSheet]);

  function toggleColumn(key: string) {
    setExcludedColKeys((prev) => {
      const cur = prev[activeSheetIdx] ?? [];
      const isHidden = cur.includes(key);
      if (!isHidden && cur.length >= allSheetColumns.length - 1) {
        toast.info("At least one column must remain visible");
        return prev;
      }
      return {
        ...prev,
        [activeSheetIdx]: isHidden ? cur.filter((k) => k !== key) : [...cur, key],
      };
    });
  }

  function toggleSheetIncluded(idx: number) {
    setExcludedSheets((prev) => {
      const isExcluded = prev.includes(idx);
      if (!isExcluded && prev.length >= sheets.length - 1) {
        toast.info("Workbook must include at least one sheet");
        return prev;
      }
      return isExcluded ? prev.filter((i) => i !== idx) : [...prev, idx];
    });
  }

  function updateActiveSheetField(field: "title" | "subtitle", val: string) {
    setSheets((prev) => prev.map((s, idx) => (idx === activeSheetIdx ? { ...s, [field]: val } : s)));
  }

  function handleReset() {
    setFilename(initialFilename);
    setSheets(initialSheets.map((s) => ({ ...s })));
    setExcludedSheets([]);
    setExcludedColKeys({});
    setHeaderBgHex("FF0F172A");
    setOrientationOverride(initialSheets[0]?.orientation ?? "landscape");
    setShowTitleBanner(true);
    setShowKpis(true);
    setShowTotals(true);
    setZebraStripes(true);
    setShowBorders(true);
    setFreezeHeader(true);
    setFitToWidth(true);
  }

  async function handleDownload() {
    setIsDownloading(true);
    try {
      const cleanName = filename.trim().endsWith(".xlsx") ? filename.trim() : `${filename.trim() || "export"}.xlsx`;
      const res = await generateExcelWorkbookAction({
        filename: cleanName,
        sheets,
        customization: {
          headerBgHex,
          showTitleBanner,
          showKpis,
          showTotals,
          zebraStripes,
          showBorders,
          freezeHeader,
          fitToWidth,
          orientationOverride,
          excludedColumnKeys: excludedColKeys,
          excludedSheetIndexes: excludedSheets,
        },
      });
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      await deliverExportFile({
        filename: res.filename,
        mime: MIME_XLSX,
        fileType: "excel",
        base64: res.base64,
      });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to build Excel workbook");
    } finally {
      setIsDownloading(false);
    }
  }

  const fmtCell = (val: unknown, type?: string) => {
    if (val === null || val === undefined || val === "") return type && ["int", "number", "currency"].includes(type) ? "0" : "";
    const num = Number(val);
    if (type === "currency" && Number.isFinite(num)) {
      return `â‚¹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (type === "int" && Number.isFinite(num)) return Math.round(num).toLocaleString("en-IN");
    if (type === "number" && Number.isFinite(num)) return num.toLocaleString("en-IN", { maximumFractionDigits: 2 });
    if (type === "percent" && Number.isFinite(num)) return `${num.toFixed(1)}%`;
    return String(val);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-zinc-800 w-full max-w-7xl h-[93vh] flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                Excel Preview &amp; Print-Layout Studio (.xlsx)
              </h2>
              <p className="text-[11px] text-slate-500">
                Preview sheets, customize columns, print orientation, colors &amp; SUM formulas before downloading
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCustomizer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showCustomizer ? "Hide Customize" : "Customize"}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
            >
              {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download .xlsx
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
              aria-label="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sheet Tabs */}
        <div className="px-4 py-2 border-b border-slate-200 bg-slate-100/70 flex items-center gap-2 overflow-x-auto">
          {sheets.map((s, idx) => {
            const isExcluded = excludedSheets.includes(idx);
            const active = idx === activeSheetIdx;
            return (
              <div
                key={idx}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer shrink-0 ${
                  active
                    ? "bg-white text-slate-900 border-slate-300 shadow-2xs"
                    : isExcluded
                    ? "bg-slate-100 text-slate-400 border-transparent line-through"
                    : "bg-transparent text-slate-600 border-transparent hover:bg-white/70"
                }`}
              >
                {sheets.length > 1 && (
                  <input
                    type="checkbox"
                    checked={!isExcluded}
                    onChange={() => toggleSheetIncluded(idx)}
                    title={isExcluded ? "Include sheet" : "Exclude sheet"}
                    className="rounded"
                  />
                )}
                <button type="button" onClick={() => setActiveSheetIdx(idx)}>
                  {s.name}
                </button>
              </div>
            );
          })}
          <span className="ml-auto text-[11px] font-medium text-slate-500 whitespace-nowrap">
            Print: {orientationOverride.toUpperCase()} {fitToWidth ? "â€¢ Fit 1 Page Wide" : ""}
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive Spreadsheet Preview */}
          <div className="flex-1 bg-slate-100 p-3 sm:p-5 overflow-auto">
            <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden min-w-[600px]">
              {showTitleBanner && activeSheet && (
                <div>
                  <div className="px-4 py-2.5 text-white font-bold text-sm tracking-wide uppercase" style={{ backgroundColor: themeObj.hex }}>
                    {agencyName}
                  </div>
                  <div className="px-4 py-1.5 bg-slate-100 text-slate-700 text-xs font-medium border-b border-slate-200">
                    {[activeSheet.title, activeSheet.subtitle, agencySub].filter(Boolean).join("  |  ")}
                  </div>
                </div>
              )}

              {showKpis && activeSheet?.kpis && activeSheet.kpis.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-50/70 border-b border-slate-200">
                  {activeSheet.kpis.map((k, idx) => (
                    <div key={idx} className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase text-slate-400">{k.label}</p>
                      <p className="text-sm font-bold text-slate-900 mt-0.5">{fmtCell(k.value, k.type)}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="p-3 space-y-5">
                {blocks.map((block, bIdx) => {
                  const previewRows = block.rows.slice(0, 150);
                  const hasSums = showTotals && (block.columns.some((c) => c.sumTotal) || Boolean(block.totalsRow));
                  return (
                    <div key={bIdx} className="space-y-1.5">
                      {block.sectionTitle && (
                        <div className="px-3 py-1.5 bg-slate-200 text-slate-900 font-bold text-xs rounded-t-lg">
                          {block.sectionTitle}
                        </div>
                      )}
                      <div className="overflow-x-auto">
                        <table className={`w-full text-xs ${showBorders ? "border-collapse" : ""}`}>
                          <thead>
                            <tr>
                              {block.columns.map((col) => {
                                const isNum = ["currency", "int", "number", "percent"].includes(col.type ?? "text");
                                return (
                                  <th
                                    key={col.key}
                                    className={`px-3 py-2 font-bold text-white whitespace-nowrap ${
                                      isNum ? "text-right" : "text-left"
                                    } ${showBorders ? "border border-slate-300" : ""}`}
                                    style={{ backgroundColor: themeObj.hex }}
                                  >
                                    {col.header}
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody>
                            {previewRows.length === 0 ? (
                              <tr>
                                <td colSpan={Math.max(block.columns.length, 1)} className="px-3 py-6 text-center text-slate-400">
                                  No rows in this section
                                </td>
                              </tr>
                            ) : (
                              previewRows.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={zebraStripes && rIdx % 2 === 1 ? "bg-slate-50" : "bg-white"}
                                >
                                  {block.columns.map((col) => {
                                    const isNum = ["currency", "int", "number", "percent"].includes(col.type ?? "text");
                                    return (
                                      <td
                                        key={col.key}
                                        className={`px-3 py-1.5 text-slate-800 ${
                                          isNum ? "text-right font-mono" : "text-left"
                                        } ${showBorders ? "border border-slate-200" : ""}`}
                                      >
                                        {fmtCell(row[col.key], col.type)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))
                            )}
                          </tbody>
                          {hasSums && block.rows.length > 0 && (
                            <tfoot>
                              <tr className="bg-slate-200 font-bold text-slate-900">
                                {block.columns.map((col, cIdx) => {
                                  const isNum = ["currency", "int", "number", "percent"].includes(col.type ?? "text");
                                  const override = block.totalsRow?.[col.key];
                                  let display = "";
                                  if (override !== undefined) {
                                    display = fmtCell(override, col.type);
                                  } else if (col.sumTotal) {
                                    const sum = block.rows.reduce((acc, r) => acc + (Number(r[col.key]) || 0), 0);
                                    display = fmtCell(sum, col.type);
                                  } else if (cIdx === 0 && !block.totalsRow) {
                                    display = "TOTAL";
                                  }
                                  return (
                                    <td
                                      key={col.key}
                                      className={`px-3 py-2 ${isNum ? "text-right font-mono" : "text-left"} ${
                                        showBorders ? "border border-slate-300" : ""
                                      }`}
                                    >
                                      {display}
                                    </td>
                                  );
                                })}
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                      {block.rows.length > 150 && (
                        <p className="text-[11px] text-slate-500 italic px-1">
                          Showing first 150 of {block.rows.length} rows in preview â€” all {block.rows.length} rows will be exported in `.xlsx`.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Customization Sidebar */}
          {showCustomizer && activeSheet && (
            <aside className="w-full lg:w-88 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-y-auto p-4 space-y-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Excel Customization</span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Workbook Filename</label>
                  <input
                    type="text"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sheet Title</label>
                  <input
                    type="text"
                    value={activeSheet.title}
                    onChange={(e) => updateActiveSheetField("title", e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sheet Subtitle / Filter</label>
                  <input
                    type="text"
                    value={activeSheet.subtitle || ""}
                    onChange={(e) => updateActiveSheetField("subtitle", e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Print Setup & Theme */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">Excel Print Orientation</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["portrait", "landscape"] as const).map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => setOrientationOverride(o)}
                        className={`py-1.5 rounded-lg text-xs font-semibold capitalize border transition ${
                          orientationOverride === o ? "bg-slate-900 text-white border-slate-900" : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">Header Theme Color</label>
                  <div className="flex items-center gap-2">
                    {EXCEL_THEMES.map((t) => {
                      const active = t.argb === headerBgHex;
                      return (
                        <button
                          key={t.argb}
                          type="button"
                          title={t.label}
                          onClick={() => setHeaderBgHex(t.argb)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center border-2 transition ${
                            active ? "border-slate-900 scale-110" : "border-transparent"
                          }`}
                          style={{ backgroundColor: t.hex }}
                        >
                          {active && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-600">Formatting &amp; Print Options</p>
                {[
                  { label: "Agency Header Banner", val: showTitleBanner, set: setShowTitleBanner },
                  { label: "KPI Summary Strip", val: showKpis, set: setShowKpis },
                  { label: "Dynamic =SUM() Totals Row", val: showTotals, set: setShowTotals },
                  { label: "Alternating Zebra Shading", val: zebraStripes, set: setZebraStripes },
                  { label: "Grid Cell Borders", val: showBorders, set: setShowBorders },
                  { label: "Freeze Table Header Row", val: freezeHeader, set: setFreezeHeader },
                  { label: "Fit Columns to 1 Page Wide (Print)", val: fitToWidth, set: setFitToWidth },
                ].map((opt) => (
                  <label key={opt.label} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={opt.val}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="rounded"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>

              {/* Column Visibility */}
              {allSheetColumns.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-600">
                    Visible Columns ({activeSheet.name})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {allSheetColumns.map((col) => {
                      const visible = !(excludedColKeys[activeSheetIdx] ?? []).includes(col.key);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          onClick={() => toggleColumn(col.key)}
                          className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition ${
                            visible
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-50 text-slate-400 border-slate-200 line-through"
                          }`}
                        >
                          {col.header}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

// â”€â”€ 4. Mobile-Friendly Visual Paper Sheet Preview â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function PdfVisualSheetPreview({ options }: { options: PdfReportOptions }) {
  const accentRgb = options.accentColor ?? [15, 23, 42];
  const accentHex = `rgb(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]})`;
  const isBanner = options.headerStyle === "banner";
  const showKpis = options.showKpis ?? true;
  const showNotes = options.showNotes ?? true;
  const showSignatures = (options.showSignatures ?? true) && Boolean(options.signatures && options.signatures.length > 0);
  const textSize =
    options.fontDensity === "compact"
      ? "text-[10px]"
      : options.fontDensity === "comfortable"
      ? "text-xs"
      : "text-[11px]";

  const toneMap: Record<string, string> = {
    neutral: "bg-slate-50 border-slate-200 text-slate-900",
    positive: "bg-emerald-50 border-emerald-200 text-emerald-800",
    negative: "bg-rose-50 border-rose-200 text-rose-800",
    warning: "bg-amber-50 border-amber-200 text-amber-800",
    info: "bg-blue-50 border-blue-200 text-blue-800",
  };

  let tblIdx = 0;

  return (
    <div
      className={`mx-auto bg-white rounded-xl border border-slate-300 shadow-md overflow-hidden ${
        options.orientation === "landscape" ? "max-w-4xl" : "max-w-2xl"
      }`}
    >
      {/* Top Header */}
      {isBanner ? (
        <div className="p-4 text-white" style={{ backgroundColor: accentHex }}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wide">
                {pdfSafeText(options.agencyName || "Gas Agency")}
              </h3>
              <p className="text-[11px] opacity-85">
                {pdfSafeText(options.agencySubtitle || "LPG Distributor Operations & Accounting")}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-bold">{pdfSafeText(options.title)}</p>
              {options.subtitle && <p className="text-[11px] opacity-85">{pdfSafeText(options.subtitle)}</p>}
            </div>
          </div>
        </div>
      ) : (
        <div>
          <div className="h-1.5 w-full" style={{ backgroundColor: accentHex }} />
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div>
              <h3 className="text-sm font-extrabold uppercase text-slate-900">
                {pdfSafeText(options.agencyName || "Gas Agency")}
              </h3>
              <p className="text-[11px] text-slate-500">
                {pdfSafeText(options.agencySubtitle || "LPG Distributor Operations & Accounting")}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-bold" style={{ color: accentHex }}>
                {pdfSafeText(options.title)}
              </p>
              {options.subtitle && <p className="text-[11px] text-slate-500">{pdfSafeText(options.subtitle)}</p>}
            </div>
          </div>
        </div>
      )}

      <div className="p-4 space-y-4">
        {/* KPI Cards */}
        {showKpis && options.kpis && options.kpis.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {options.kpis.map((k, idx) => (
              <div key={idx} className={`rounded-lg border px-2.5 py-2 ${toneMap[k.tone ?? "neutral"]}`}>
                <p className="text-[9px] font-bold uppercase opacity-75">{pdfSafeText(k.label)}</p>
                <p className="text-xs font-extrabold mt-0.5">{pdfSafeText(k.value)}</p>
              </div>
            ))}
          </div>
        )}

        {/* Sections */}
        {options.sections.map((section, sIdx) => {
          if (section.kind === "note") {
            if (!showNotes) return null;
            return (
              <div
                key={sIdx}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  section.tone === "warning"
                    ? "bg-amber-50 border-amber-200 text-amber-800"
                    : section.tone === "info"
                    ? "bg-blue-50 border-blue-200 text-blue-800"
                    : "bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                {pdfSafeText(section.text)}
              </div>
            );
          }

          if (section.kind === "keyValue") {
            return (
              <div key={sIdx} className="space-y-1.5">
                {section.heading && <p className="text-xs font-bold text-slate-900">{pdfSafeText(section.heading)}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-200 rounded-lg overflow-hidden">
                  {section.pairs.map((p, pIdx) => (
                    <div key={pIdx} className="flex border-b border-slate-100 last:border-b-0 text-[11px]">
                      <span className="w-2/5 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-600 border-r border-slate-100">
                        {pdfSafeText(p.label)}
                      </span>
                      <span className="w-3/5 px-2.5 py-1.5 text-slate-900">{pdfSafeText(p.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          const currentTbl = tblIdx++;
          const hiddenSet = new Set(options.hiddenColumnIndexes?.[currentTbl] ?? []);
          const totalCols = section.head[0]?.length ?? 0;
          const keptCols = Array.from({ length: totalCols }, (_, i) => i).filter((i) => !hiddenSet.has(i));
          if (keptCols.length === 0) return null;

          return (
            <div key={sIdx} className="space-y-1.5">
              {section.heading && <p className="text-xs font-bold text-slate-900">{pdfSafeText(section.heading)}</p>}
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className={`w-full border-collapse ${textSize}`}>
                  <thead>
                    {section.head.map((row, rIdx) => (
                      <tr key={rIdx} style={{ backgroundColor: section.headColor ? `rgb(${section.headColor.join(",")})` : accentHex }}>
                        {keptCols.map((cIdx) => (
                          <th
                            key={cIdx}
                            className={`px-2 py-1.5 font-bold text-white whitespace-nowrap border border-white/15 ${
                              section.columnStyles?.[cIdx]?.halign === "right" ? "text-right" : "text-left"
                            }`}
                          >
                            {pdfSafeText(row[cIdx] ?? "")}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {section.body.slice(0, 120).map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                        {keptCols.map((cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-2 py-1.5 text-slate-800 border-t border-slate-200 ${
                              section.columnStyles?.[cIdx]?.halign === "right" ? "text-right font-mono" : "text-left"
                            } ${section.columnStyles?.[cIdx]?.fontStyle === "bold" ? "font-bold" : ""}`}
                          >
                            {pdfSafeText(row[cIdx] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {section.foot && (
                    <tfoot>
                      {section.foot.map((row, rIdx) => (
                        <tr key={rIdx} className="bg-slate-100 font-bold text-slate-900 border-t border-slate-300">
                          {keptCols.map((cIdx) => (
                            <td
                              key={cIdx}
                              className={`px-2 py-1.5 ${
                                section.columnStyles?.[cIdx]?.halign === "right" ? "text-right font-mono" : "text-left"
                              }`}
                            >
                              {pdfSafeText(row[cIdx] ?? "")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tfoot>
                  )}
                </table>
              </div>
              {section.body.length > 120 && (
                <p className="text-[10px] text-slate-400 italic">
                  Showing 120 of {section.body.length} rows in preview â€” all rows are included in the downloaded PDF.
                </p>
              )}
            </div>
          );
        })}

        {options.footerNote && options.footerNote.trim() && (
          <p className="text-[11px] italic text-slate-600 pt-1">Remarks: {pdfSafeText(options.footerNote)}</p>
        )}

        {showSignatures && options.signatures && (
          <div
            className="grid gap-4 pt-6 border-t border-slate-200 text-center"
            style={{ gridTemplateColumns: `repeat(${Math.min(options.signatures.length, 4)}, minmax(0, 1fr))` }}
          >
            {options.signatures.map((sig, i) => (
              <div key={i} className="pt-4 border-t border-slate-300 text-[10px] font-bold text-slate-600">
                {pdfSafeText(sig)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


