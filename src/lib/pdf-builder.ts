/* eslint-disable @typescript-eslint/no-explicit-any */

import { openPdfBlobPreview, openPdfBuilderPreview } from "@/lib/export-preview-bridge";

export type PdfOrientation = "portrait" | "landscape";
export type PdfFormat = "a4" | "a5" | "letter";
export type PdfTone = "neutral" | "positive" | "negative" | "warning" | "info";
export type PdfFontDensity = "compact" | "standard" | "comfortable";
export type PdfHeaderStyle = "classic" | "banner";

export interface PdfKpiItem {
  label: string;
  value: string;
  tone?: PdfTone;
}

export interface PdfColumnStyle {
  halign?: "left" | "center" | "right";
  cellWidth?: number | "auto" | "wrap";
  fontStyle?: "normal" | "bold" | "italic";
}

export type PdfSection =
  | {
      kind: "table";
      heading?: string;
      head: string[][];
      body: (string | number)[][];
      foot?: (string | number)[][];
      columnStyles?: Record<number, PdfColumnStyle>;
      headColor?: [number, number, number];
      fontSize?: number;
      pageBreakBefore?: boolean;
    }
  | {
      kind: "keyValue";
      heading?: string;
      pairs: { label: string; value: string; highlight?: boolean }[];
      columns?: 2 | 3;
      pageBreakBefore?: boolean;
    }
  | {
      kind: "note";
      text: string;
      tone?: "info" | "warning" | "neutral";
    };

export interface PdfReportOptions {
  agencyName?: string;
  agencySubtitle?: string;
  title: string;
  subtitle?: string;
  filename: string;
  orientation?: PdfOrientation;
  format?: PdfFormat;
  accentColor?: [number, number, number];
  kpis?: PdfKpiItem[];
  sections: PdfSection[];
  signatures?: string[];
  outputMode?: "download" | "base64" | "bloburl";
  /** Set true when downloading/rendering from inside the Preview Modal */
  skipPreview?: boolean;
  /** Customization properties editable in the PDF Preview Studio */
  fontDensity?: PdfFontDensity;
  headerStyle?: PdfHeaderStyle;
  showKpis?: boolean;
  showSignatures?: boolean;
  showNotes?: boolean;
  footerNote?: string;
  hiddenColumnIndexes?: Record<number, number[]>;
}

/**
 * Normalizes text so standard jsPDF Helvetica fonts never render garbled glyphs
 * for Rupee symbols or Unicode scripts (e.g., bilingual Marathi bracket labels).
 */
export function pdfSafeText(input: unknown): string {
  if (input === null || input === undefined) return "";
  let s = String(input);
  // Strip parenthetical non-ASCII bilingual subtitles such as "(सुरुवातीचा माल)"
  s = s.replace(/\s*\([^)]*[^\x00-\x7F][^)]*\)/g, "");
  s = s
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "*")
    .replace(/Rs\.\s+/g, "Rs. ");
  // Strip any remaining characters outside printable Latin-1 / ASCII
  s = s.replace(/[^\x20-\x7E\n\r]/g, "").replace(/\s{2,}/g, " ").trim();
  return s;
}

export function pdfCurrency(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return "Rs. 0.00";
  const formatted = Math.abs(num).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

export function pdfInt(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString("en-IN");
}

const TONE_PALETTE: Record<PdfTone, { bg: [number, number, number]; border: [number, number, number]; text: [number, number, number] }> = {
  neutral: { bg: [248, 250, 252], border: [226, 232, 240], text: [15, 23, 42] },
  positive: { bg: [236, 253, 245], border: [167, 243, 208], text: [4, 120, 87] },
  negative: { bg: [254, 242, 242], border: [254, 202, 202], text: [185, 28, 28] },
  warning: { bg: [255, 251, 235], border: [253, 230, 138], text: [180, 83, 9] },
  info: { bg: [239, 246, 255], border: [191, 219, 254], text: [29, 78, 216] },
};

async function loadJsPdf() {
  const { jsPDF } = await import("jspdf");
  const autoTableMod = await import("jspdf-autotable");
  const autoTable = (autoTableMod as any).default || autoTableMod;
  return { jsPDF, autoTable };
}

export async function buildPdfReport(
  options: PdfReportOptions
): Promise<{ base64?: string; blobUrl?: string; filename: string }> {
  if (
    typeof window !== "undefined" &&
    !options.skipPreview &&
    (!options.outputMode || options.outputMode === "download")
  ) {
    if (openPdfBuilderPreview(options)) {
      return { filename: options.filename };
    }
  }

  const { jsPDF, autoTable } = await loadJsPdf();
  const orientation = options.orientation ?? "portrait";
  const format = options.format ?? "a4";
  const marginX = 12;
  const doc = new jsPDF({ orientation, unit: "mm", format });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - marginX * 2;
  const accent = options.accentColor ?? [15, 23, 42];
  const headerStyle = options.headerStyle ?? "classic";
  const showKpis = options.showKpis ?? true;
  const showSignatures = (options.showSignatures ?? true) && Boolean(options.signatures && options.signatures.length > 0);
  const showNotes = options.showNotes ?? true;
  const fontDelta = options.fontDensity === "compact" ? -0.8 : options.fontDensity === "comfortable" ? 0.8 : 0;
  const padDelta = options.fontDensity === "compact" ? -0.45 : options.fontDensity === "comfortable" ? 0.55 : 0;
  const agencyName = pdfSafeText(options.agencyName || "Gas Agency").toUpperCase();
  const agencySub = pdfSafeText(options.agencySubtitle || "");
  const title = pdfSafeText(options.title);
  const subtitle = pdfSafeText(options.subtitle || "");
  const generatedStr = new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const bottomReserve = showSignatures ? 24 : 14;

  // ── Page 1 Header Banner ──────────────────────────────────────────────────
  let y = 10;
  if (headerStyle === "banner") {
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 0, pageW, 25, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text(agencyName, marginX, 10.5);

    doc.setFontSize(11);
    doc.text(title, pageW - marginX, 10.5, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(226, 232, 240);
    doc.text(agencySub || "LPG Distributor Operations & Accounting", marginX, 16);
    if (subtitle) {
      doc.text(subtitle, pageW - marginX, 16, { align: "right" });
    }
    doc.setFontSize(7);
    doc.text(`Generated: ${pdfSafeText(generatedStr)}`, pageW - marginX, 21, { align: "right" });
    y = 30;
  } else {
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 0, pageW, 2.5, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(agencyName, marginX, y);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(accent[0], accent[1], accent[2]);
    doc.text(title, pageW - marginX, y, { align: "right" });

    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(agencySub || "LPG Distributor Operations & Accounting", marginX, y);
    if (subtitle) {
      doc.text(subtitle, pageW - marginX, y, { align: "right" });
    }

    y += 4;
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Generated: ${pdfSafeText(generatedStr)}`, pageW - marginX, y, { align: "right" });

    y += 2.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, pageW - marginX, y);
    y += 5;
  }

  // ── Optional KPI Cards Strip ──────────────────────────────────────────────
  if (showKpis && options.kpis && options.kpis.length > 0) {
    const gap = 3;
    const maxPerRow = orientation === "landscape" ? 5 : 4;
    const cols = Math.min(options.kpis.length, maxPerRow);
    const cardW = (contentW - gap * (cols - 1)) / cols;
    const cardH = 14;

    for (let i = 0; i < options.kpis.length; i += cols) {
      const rowItems = options.kpis.slice(i, i + cols);
      rowItems.forEach((kpi, idx) => {
        const x = marginX + idx * (cardW + gap);
        const pal = TONE_PALETTE[kpi.tone ?? "neutral"];
        doc.setFillColor(...pal.bg);
        doc.setDrawColor(...pal.border);
        doc.setLineWidth(0.25);
        doc.roundedRect(x, y, cardW, cardH, 1.5, 1.5, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(pdfSafeText(kpi.label).toUpperCase(), x + 2.5, y + 4.8);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(...pal.text);
        doc.text(pdfSafeText(kpi.value), x + 2.5, y + 10.8);
      });
      y += cardH + 4;
    }
  }

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - bottomReserve - 4) {
      doc.addPage();
      y = 20;
    }
  };

  // ── Render Sections ───────────────────────────────────────────────────────
  let tableIdx = 0;
  for (const section of options.sections) {
    if ("pageBreakBefore" in section && section.pageBreakBefore) {
      doc.addPage();
      y = 20;
    }

    if (section.kind === "note") {
      if (!showNotes) continue;
      ensureSpace(12);
      const pal = TONE_PALETTE[section.tone === "warning" ? "warning" : section.tone === "info" ? "info" : "neutral"];
      const lines = doc.splitTextToSize(pdfSafeText(section.text), contentW - 6);
      const boxH = Math.max(8, lines.length * 4 + 4);
      doc.setFillColor(...pal.bg);
      doc.setDrawColor(...pal.border);
      doc.roundedRect(marginX, y, contentW, boxH, 1.5, 1.5, "FD");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...pal.text);
      doc.text(lines, marginX + 3, y + 5);
      y += boxH + 4;
      continue;
    }

    if (section.kind === "keyValue") {
      const cols = section.columns ?? 2;
      const rows = Math.ceil(section.pairs.length / cols);
      ensureSpace(12 + rows * 6);
      if (section.heading) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(pdfSafeText(section.heading), marginX, y);
        y += 4;
      }

      const cellW = contentW / cols;
      const kvBody: any[] = [];
      for (let r = 0; r < rows; r++) {
        const rowCells: string[] = [];
        for (let c = 0; c < cols; c++) {
          const item = section.pairs[r * cols + c];
          rowCells.push(item ? pdfSafeText(item.label) : "");
          rowCells.push(item ? pdfSafeText(item.value) : "");
        }
        kvBody.push(rowCells);
      }

      const colStyles: Record<number, any> = {};
      for (let c = 0; c < cols; c++) {
        colStyles[c * 2] = { cellWidth: cellW * 0.44, fontStyle: "bold", textColor: [71, 85, 105], fillColor: [248, 250, 252] };
        colStyles[c * 2 + 1] = { cellWidth: cellW * 0.56, textColor: [15, 23, 42] };
      }

      autoTable(doc, {
        startY: y,
        margin: { top: 20, left: marginX, right: marginX, bottom: bottomReserve },
        body: kvBody,
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
        columnStyles: colStyles,
      });
      y = ((doc as any).lastAutoTable?.finalY ?? y) + 5;
      continue;
    }

    // Table section
    const thisTableIdx = tableIdx++;
    const hiddenSet = new Set(options.hiddenColumnIndexes?.[thisTableIdx] ?? []);
    const totalCols = section.head[0]?.length ?? 0;
    const keptCols = Array.from({ length: totalCols }, (_, i) => i).filter((i) => !hiddenSet.has(i));
    if (keptCols.length === 0) continue;

    ensureSpace(18);
    if (section.heading) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafeText(section.heading), marginX, y);
      y += 3.5;
    }

    const filterRow = (r: (string | number)[]) => keptCols.map((idx) => pdfSafeText(r[idx] ?? ""));
    const head = section.head.map(filterRow);
    const body = section.body.map(filterRow);
    const foot = section.foot ? section.foot.map(filterRow) : undefined;
    const baseFontSize = section.fontSize ?? (orientation === "landscape" ? 7.5 : 8);
    const fontSize = Math.max(5.8, baseFontSize + fontDelta);
    const cellPadding = Math.max(1.1, (orientation === "landscape" ? 1.8 : 2.2) + padDelta);
    const remappedColStyles: Record<number, any> = {};
    if (section.columnStyles) {
      keptCols.forEach((origIdx, newIdx) => {
        if (section.columnStyles![origIdx]) {
          remappedColStyles[newIdx] = section.columnStyles![origIdx];
        }
      });
    }

    autoTable(doc, {
      startY: y,
      margin: { top: 20, left: marginX, right: marginX, bottom: bottomReserve },
      head,
      body,
      foot,
      showFoot: foot ? "lastPage" : undefined,
      theme: "grid",
      styles: {
        fontSize,
        cellPadding,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: section.headColor ?? accent,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: Math.max(fontSize - 0.3, 6.2),
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: "bold",
      },
      columnStyles: remappedColStyles,
    });

    y = ((doc as any).lastAutoTable?.finalY ?? y) + 6;
  }

  // ── Custom Footer Note & Signature Strip on Last Page ─────────────────────
  if (options.footerNote && options.footerNote.trim()) {
    ensureSpace(12);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(`Remarks: ${pdfSafeText(options.footerNote)}`, contentW);
    doc.text(noteLines, marginX, y);
  }

  if (showSignatures && options.signatures) {
    if (y > pageH - 26) {
      doc.addPage();
    }
    const sigY = pageH - 18;
    const count = options.signatures.length;
    const slotW = contentW / count;
    options.signatures.forEach((label, idx) => {
      const centerX = marginX + idx * slotW + slotW / 2;
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.line(centerX - 24, sigY - 4, centerX + 24, sigY - 4);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(pdfSafeText(label), centerX, sigY, { align: "center" });
    });
  }

  // ── Continuation Headers & Footers on All Pages ───────────────────────────
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFillColor(accent[0], accent[1], accent[2]);
      doc.rect(0, 0, pageW, 2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(agencyName, marginX, 11);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${title}${subtitle ? ` | ${subtitle}` : ""}`, pageW - marginX, 11, { align: "right" });
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, 14, pageW - marginX, 14);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 10, pageW - marginX, pageH - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`${agencyName} - Confidential Operational Record`, marginX, pageH - 6);
    doc.text(`Page ${i} of ${pageCount}`, pageW - marginX, pageH - 6, { align: "right" });
  }

  if (options.outputMode === "base64") {
    const ab = doc.output("arraybuffer") as ArrayBuffer;
    const base64 = Buffer.from(ab).toString("base64");
    return { base64, filename: options.filename };
  }

  if (options.outputMode === "bloburl") {
    const blob = doc.output("blob");
    const blobUrl = URL.createObjectURL(blob);
    return { blobUrl, filename: options.filename };
  }

  if (typeof window !== "undefined") {
    const { deliverExportFile, MIME_PDF } = await import("@/lib/download-client");
    await deliverExportFile({
      filename: options.filename,
      mime: MIME_PDF,
      fileType: "pdf",
      blob: doc.output("blob"),
    });
    return { filename: options.filename };
  }

  doc.save(options.filename);
  return { filename: options.filename };
}

// ── Payment Receipt Slip (A5 Portrait) ──────────────────────────────────────
export interface ReceiptSlipPDFData {
  agencyName: string;
  agencySubtitle?: string;
  receiptNo: string;
  date: string;
  customerName: string;
  customerPhone?: string;
  amount: number;
  paymentMode: string;
  utrNo?: string | null;
  collectedBy: string;
  notes?: string | null;
}

function amountToWords(num: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const twoDigits = (n: number): string => {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]} ${ones[n % 10]}`.trim();
  };
  const threeDigits = (n: number): string => {
    if (n === 0) return "";
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? `${ones[h]} Hundred ` : ""}${twoDigits(rem)}`.trim();
  };

  const whole = Math.floor(Math.abs(num));
  if (whole === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const cr = Math.floor(whole / 10000000);
  const lk = Math.floor((whole % 10000000) / 100000);
  const th = Math.floor((whole % 100000) / 1000);
  const rm = whole % 1000;
  if (cr) parts.push(`${twoDigits(cr)} Crore`);
  if (lk) parts.push(`${twoDigits(lk)} Lakh`);
  if (th) parts.push(`${twoDigits(th)} Thousand`);
  if (rm) parts.push(threeDigits(rm));
  return `${parts.join(" ")} Rupees Only`;
}

export async function generateReceiptSlipPDF(data: ReceiptSlipPDFData): Promise<void> {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
  const pageW = 148;
  const pageH = 210;

  // Outer & inner frames
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.9);
  doc.rect(5, 5, pageW - 10, pageH - 10);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.rect(7.5, 7.5, pageW - 15, pageH - 15);

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafeText(data.agencyName || "Gas Agency").toUpperCase(), pageW / 2, 17, { align: "center" });

  if (data.agencySubtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(data.agencySubtitle), pageW / 2, 22, { align: "center" });
  }

  // Banner
  doc.setFillColor(16, 185, 129);
  doc.rect(11, 26, pageW - 22, 8.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text("PAYMENT RECEIPT", pageW / 2, 31.6, { align: "center" });

  // Receipt No & Date
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Receipt No: ${pdfSafeText(data.receiptNo)}`, 12, 42);
  doc.text(`Date: ${pdfSafeText(data.date)}`, pageW - 12, 42, { align: "right" });
  doc.setDrawColor(203, 213, 225);
  doc.line(11, 45, pageW - 11, 45);

  // Amount highlight box
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(12, 50, pageW - 24, 18, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(4, 120, 87);
  doc.text("AMOUNT RECEIVED", 16, 56);
  doc.setFontSize(15);
  doc.text(pdfCurrency(data.amount), 16, 63.5);

  // Details
  const fields: [string, string][] = [
    ["Received From", pdfSafeText(data.customerName)],
    ["Phone", pdfSafeText(data.customerPhone || "-")],
    ["Payment Mode", pdfSafeText(data.paymentMode)],
    ["UTR / Reference", pdfSafeText(data.utrNo || "-")],
    ["Collected By", pdfSafeText(data.collectedBy)],
    ["In Words", amountToWords(data.amount)],
    ["Notes / Remarks", pdfSafeText(data.notes || "-")],
  ];

  let y = 78;
  fields.forEach(([label, val]) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${label}:`, 12, y);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(val, 84);
    doc.text(wrapped, 48, y);
    y += Math.max(8, wrapped.length * 4.5 + 3.5);
  });

  // Signatures
  doc.setDrawColor(148, 163, 184);
  doc.line(14, 184, 56, 184);
  doc.line(pageW - 56, 184, pageW - 14, 184);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Customer Signature", 35, 189, { align: "center" });
  doc.text("Authorized Receiver", pageW - 35, 189, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text("System generated receipt.", pageW / 2, 198, { align: "center" });

  const filename = `Receipt_${pdfSafeText(data.receiptNo)}.pdf`;
  if (typeof window !== "undefined") {
    const blob = doc.output("blob");
    if (openPdfBlobPreview({ filename, title: `Payment Receipt #${pdfSafeText(data.receiptNo)}`, blob })) {
      return;
    }
  }
  doc.save(filename);
}

