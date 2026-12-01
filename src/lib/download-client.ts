"use client";

import { getAgencyExportHeaderAction, generateExcelWorkbookAction, type AgencyHeaderMeta } from "@/app/actions/excel-export";
import type { ExcelSheetSpec, ExcelWorkbookCustomization } from "@/lib/excel-builder";
import { openExcelSheetsPreview } from "@/lib/export-preview-bridge";

export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const MIME_PDF = "application/pdf";

export function downloadBase64File(base64: string, filename: string, mime: string) {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

let cachedAgencyHeader: Promise<AgencyHeaderMeta> | null = null;

export function getClientAgencyHeader(): Promise<AgencyHeaderMeta> {
  if (!cachedAgencyHeader) {
    cachedAgencyHeader = getAgencyExportHeaderAction().catch(() => ({
      name: "Gas Agency",
      subtitle: "",
    }));
  }
  return cachedAgencyHeader;
}

export async function exportSheetsToExcel(
  filename: string,
  sheets: ExcelSheetSpec[],
  options?: { skipPreview?: boolean; customization?: ExcelWorkbookCustomization }
): Promise<void> {
  if (typeof window !== "undefined" && !options?.skipPreview) {
    if (openExcelSheetsPreview({ filename, sheets, customization: options?.customization })) {
      return;
    }
  }
  const res = await generateExcelWorkbookAction({
    filename,
    sheets,
    customization: options?.customization,
  });
  if ("error" in res) {
    throw new Error(res.error);
  }
  downloadBase64File(res.base64, res.filename, MIME_XLSX);
}

