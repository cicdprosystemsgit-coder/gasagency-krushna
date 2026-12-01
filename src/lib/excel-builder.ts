import ExcelJS from "exceljs";

export type ExcelColumnType = "text" | "number" | "currency" | "int" | "date" | "percent";

export interface ExcelColumnSpec {
  header: string;
  key: string;
  type?: ExcelColumnType;
  width?: number;
  align?: "left" | "center" | "right";
  wrap?: boolean;
  sumTotal?: boolean;
}

export interface ExcelTableBlock {
  sectionTitle?: string;
  columns: ExcelColumnSpec[];
  rows: Record<string, string | number | boolean | null | undefined>[];
  totalsRow?: Record<string, string | number>;
}

export interface ExcelKpiSpec {
  label: string;
  value: string | number;
  type?: "text" | "currency" | "int" | "number";
}

export interface ExcelSheetSpec {
  name: string;
  title: string;
  subtitle?: string;
  orientation?: "portrait" | "landscape";
  kpis?: ExcelKpiSpec[];
  /** Single-table convenience props */
  columns?: ExcelColumnSpec[];
  rows?: Record<string, string | number | boolean | null | undefined>[];
  totalsRow?: Record<string, string | number>;
  /** Multi-table layout per sheet (overrides columns/rows when provided) */
  sections?: ExcelTableBlock[];
}

export interface ExcelWorkbookCustomization {
  headerBgHex?: string;
  showTitleBanner?: boolean;
  showKpis?: boolean;
  showTotals?: boolean;
  zebraStripes?: boolean;
  showBorders?: boolean;
  freezeHeader?: boolean;
  fitToWidth?: boolean;
  orientationOverride?: "portrait" | "landscape";
  /** Map of sheet index -> column keys to exclude */
  excludedColumnKeys?: Record<number, string[]>;
  /** Sheet indexes to exclude */
  excludedSheetIndexes?: number[];
}

export interface ExcelWorkbookSpec {
  filename: string;
  agencyName: string;
  agencySubtitle?: string;
  sheets: ExcelSheetSpec[];
  customization?: ExcelWorkbookCustomization;
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  let clean = raw.replace(/[*?:/\\[\]]/g, " ").replace(/\s+/g, " ").trim() || "Sheet";
  clean = clean.slice(0, 31);
  let candidate = clean;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n++}`;
    candidate = clean.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function colNumberToLetter(col: number): string {
  let letter = "";
  let n = col;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

const NUM_FORMATS: Record<ExcelColumnType, string | undefined> = {
  text: undefined,
  date: undefined,
  int: '#,##0;-#,##0;"0"',
  number: '#,##0.##;-#,##0.##;"0"',
  currency: '"₹"#,##0.00;-"₹"#,##0.00;"-"',
  percent: '0.0"%"',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF0F172A" } },
  bottom: { style: "double", color: { argb: "FF0F172A" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

export async function buildExcelWorkbookBase64(
  spec: ExcelWorkbookSpec
): Promise<{ base64: string; filename: string }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = spec.agencyName || "Gas Agency";
  wb.created = new Date();
  const usedNames = new Set<string>();
  const generatedLabel = new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const cust = spec.customization ?? {};
  const bannerBg = cust.headerBgHex || "FF0F172A";
  const tableHeaderBg = cust.headerBgHex && cust.headerBgHex !== "FF0F172A" ? cust.headerBgHex : "FF1E293B";
  const showTitleBanner = cust.showTitleBanner ?? true;
  const showKpis = cust.showKpis ?? true;
  const showTotals = cust.showTotals ?? true;
  const zebraStripes = cust.zebraStripes ?? true;
  const showBorders = cust.showBorders ?? true;
  const freezeHeader = cust.freezeHeader ?? true;
  const fitToWidth = cust.fitToWidth ?? true;
  const excludedSheets = new Set(cust.excludedSheetIndexes ?? []);

  for (let sheetIdx = 0; sheetIdx < spec.sheets.length; sheetIdx++) {
    if (excludedSheets.has(sheetIdx)) continue;
    const sheet = spec.sheets[sheetIdx];
    const hiddenKeys = new Set(cust.excludedColumnKeys?.[sheetIdx] ?? []);

    const wsName = sanitizeSheetName(sheet.name, usedNames);
    const ws = wb.addWorksheet(wsName);

    const rawBlocks: ExcelTableBlock[] =
      sheet.sections && sheet.sections.length > 0
        ? sheet.sections
        : sheet.columns
        ? [{ columns: sheet.columns, rows: sheet.rows ?? [], totalsRow: sheet.totalsRow }]
        : [];

    const blocks = rawBlocks
      .map((b) => ({
        ...b,
        columns: b.columns.filter((c) => !hiddenKeys.has(c.key)),
      }))
      .filter((b) => b.columns.length > 0);

    const maxCols = Math.max(
      4,
      ...blocks.map((b) => b.columns.length),
      showKpis && sheet.kpis ? Math.min(sheet.kpis.length * 2, 8) : 0
    );
    const lastColLetter = colNumberToLetter(maxCols);

    let currentRow = 1;

    // ── Row 1 & 2: Agency Title Banner ──────────────────────────────────────
    if (showTitleBanner) {
      ws.mergeCells(`A1:${lastColLetter}1`);
      const r1 = ws.getRow(1);
      r1.getCell(1).value = (spec.agencyName || "Gas Agency").toUpperCase();
      r1.getCell(1).font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      r1.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: bannerBg } };
      r1.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      r1.height = 26;

      ws.mergeCells(`A2:${lastColLetter}2`);
      const r2 = ws.getRow(2);
      const subParts = [sheet.title, sheet.subtitle, spec.agencySubtitle, `Generated: ${generatedLabel}`].filter(Boolean);
      r2.getCell(1).value = subParts.join("  |  ");
      r2.getCell(1).font = { name: "Calibri", size: 9.5, bold: false, color: { argb: "FF334155" } };
      r2.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      r2.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      r2.height = 19;
      currentRow = 4;
    }

    // ── Optional KPI Summary Strip ──────────────────────────────────────────
    if (showKpis && sheet.kpis && sheet.kpis.length > 0) {
      const kpiLabelRow = ws.getRow(currentRow);
      const kpiValRow = ws.getRow(currentRow + 1);
      kpiLabelRow.height = 16;
      kpiValRow.height = 20;

      sheet.kpis.forEach((kpi, idx) => {
        const colIdx = idx + 1;
        const lblCell = kpiLabelRow.getCell(colIdx);
        lblCell.value = kpi.label;
        lblCell.font = { name: "Calibri", size: 8.5, bold: true, color: { argb: "FF64748B" } };
        lblCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        if (showBorders) lblCell.border = THIN_BORDER;
        lblCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

        const valCell = kpiValRow.getCell(colIdx);
        valCell.value = kpi.value;
        valCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF0F172A" } };
        valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
        if (showBorders) valCell.border = THIN_BORDER;
        if (kpi.type && NUM_FORMATS[kpi.type]) {
          valCell.numFmt = NUM_FORMATS[kpi.type]!;
          valCell.alignment = { vertical: "middle", horizontal: "right" };
        } else {
          valCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
        }
      });
      currentRow += 3;
    }

    const colWidths: number[] = Array(maxCols).fill(12);
    let primaryHeaderRowIdx: number | null = null;

    // ── Render Table Blocks ─────────────────────────────────────────────────
    for (const block of blocks) {
      if (block.sectionTitle) {
        const secRow = ws.getRow(currentRow);
        ws.mergeCells(currentRow, 1, currentRow, Math.max(block.columns.length, 1));
        secRow.getCell(1).value = block.sectionTitle;
        secRow.getCell(1).font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF0F172A" } };
        secRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
        secRow.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
        secRow.height = 21;
        currentRow += 1;
      }

      const headerRowIdx = currentRow;
      if (primaryHeaderRowIdx === null) {
        primaryHeaderRowIdx = headerRowIdx;
      }

      const headerRow = ws.getRow(headerRowIdx);
      headerRow.height = 24;
      block.columns.forEach((col, cIdx) => {
        const cell = headerRow.getCell(cIdx + 1);
        cell.value = col.header;
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tableHeaderBg } };
        if (showBorders) cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: "middle",
          horizontal: col.align ?? (["number", "currency", "int", "percent"].includes(col.type ?? "text") ? "right" : "left"),
          wrapText: true,
        };
        colWidths[cIdx] = Math.max(colWidths[cIdx], col.width ?? col.header.length + 4);
      });
      currentRow += 1;

      const dataStartRow = currentRow;
      block.rows.forEach((rowData, rIdx) => {
        const row = ws.getRow(currentRow);
        row.height = 19;
        const isEven = zebraStripes && rIdx % 2 === 1;

        block.columns.forEach((col, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          const raw = rowData[col.key];
          const isNumericCol = col.type === "currency" || col.type === "int" || col.type === "number" || col.type === "percent";

          if (raw === null || raw === undefined || raw === "") {
            cell.value = isNumericCol ? 0 : "";
          } else if (isNumericCol && typeof raw === "string" && !isNaN(Number(raw.replace(/,/g, "")))) {
            cell.value = Number(raw.replace(/,/g, ""));
          } else {
            cell.value = raw;
          }

          if (col.type && NUM_FORMATS[col.type]) {
            cell.numFmt = NUM_FORMATS[col.type]!;
          }

          cell.font = { name: "Calibri", size: 10, color: { argb: "FF1E293B" } };
          if (isEven) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          if (showBorders) cell.border = THIN_BORDER;
          cell.alignment = {
            vertical: "middle",
            horizontal: col.align ?? (isNumericCol ? "right" : "left"),
            wrapText: Boolean(col.wrap),
          };

          const textLen = String(cell.value ?? "").length + (col.type === "currency" ? 6 : 3);
          colWidths[cIdx] = Math.max(colWidths[cIdx], col.width ?? Math.min(textLen, 42));
        });
        currentRow += 1;
      });
      const dataEndRow = currentRow - 1;

      const hasSums = showTotals && (block.columns.some((c) => c.sumTotal) || Boolean(block.totalsRow));
      if (hasSums && block.rows.length > 0) {
        const tRow = ws.getRow(currentRow);
        tRow.height = 22;

        block.columns.forEach((col, cIdx) => {
          const cell = tRow.getCell(cIdx + 1);
          const override = block.totalsRow?.[col.key];
          if (override !== undefined) {
            cell.value = override;
          } else if (col.sumTotal) {
            const colLetter = colNumberToLetter(cIdx + 1);
            cell.value = { formula: `SUM(${colLetter}${dataStartRow}:${colLetter}${dataEndRow})` };
          } else if (cIdx === 0 && !block.totalsRow) {
            cell.value = "TOTAL";
          } else {
            cell.value = "";
          }

          if (col.type && NUM_FORMATS[col.type] && (col.sumTotal || typeof override === "number")) {
            cell.numFmt = NUM_FORMATS[col.type]!;
          }

          cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
          if (showBorders) cell.border = TOTAL_BORDER;
          const isNumericCol = col.type === "currency" || col.type === "int" || col.type === "number" || col.type === "percent";
          cell.alignment = {
            vertical: "middle",
            horizontal: col.align ?? (isNumericCol ? "right" : "left"),
          };
        });
        currentRow += 2;
      } else {
        currentRow += 1;
      }
    }

    // Apply computed column widths
    for (let c = 0; c < maxCols; c++) {
      ws.getColumn(c + 1).width = Math.min(Math.max(colWidths[c] ?? 12, 10), 46);
    }

    // Freeze primary header if single-table sheet
    if (freezeHeader && blocks.length === 1 && primaryHeaderRowIdx !== null) {
      ws.views = [{ state: "frozen", ySplit: primaryHeaderRowIdx }];
    }

    // Print-Ready Excel Page Setup (A4, Fit all columns to 1 page wide)
    ws.pageSetup = {
      paperSize: 9, // A4
      orientation: cust.orientationOverride ?? sheet.orientation ?? (maxCols > 6 ? "landscape" : "portrait"),
      fitToPage: fitToWidth,
      fitToWidth: fitToWidth ? 1 : 0,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.25,
        footer: 0.25,
      },
      ...(blocks.length === 1 && primaryHeaderRowIdx
        ? { printTitlesRow: `1:${primaryHeaderRowIdx}` }
        : {}),
    };

    ws.headerFooter = {
      oddFooter: `&L${(spec.agencyName || "Gas Agency").replace(/&/g, "&&")}&CPage &P of &N&RGenerated ${new Date().toLocaleDateString("en-IN")}`,
    };
  }

  const buffer = await wb.xlsx.writeBuffer();
  const base64 = Buffer.from(buffer).toString("base64");
  return { base64, filename: spec.filename };
}

