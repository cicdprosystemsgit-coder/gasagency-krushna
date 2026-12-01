"use client";

import { getAgencyExportHeaderAction, generateExcelWorkbookAction, type AgencyHeaderMeta } from "@/app/actions/excel-export";
import type { ExcelSheetSpec, ExcelWorkbookCustomization } from "@/lib/excel-builder";
import { emitDownloadStatus, openExcelSheetsPreview } from "@/lib/export-preview-bridge";

export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const MIME_PDF = "application/pdf";

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return Boolean(w.Capacitor?.isNativePlatform?.() || w.GasAgencyDownloader);
}

export function isMobileDevice(): boolean {
  if (typeof window === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || isCapacitorNative();
}

export function getDownloadLocationMessage(): string {
  if (typeof window === "undefined") return "Saved to Downloads folder";
  if (isCapacitorNative()) {
    return "Saved to Device Storage → Downloads / GasAgency folder (check Android notification or Files app)";
  }
  if (/Android/i.test(navigator.userAgent)) {
    return "Saved to Device Storage → Downloads folder (open Files app or Chrome ⋮ → Downloads)";
  }
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return "Saved to Files app → Downloads (or tap Share / Open below)";
  }
  return "Saved to your computer's Downloads folder (press Ctrl+J in browser to view)";
}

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
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read file bytes"));
    reader.readAsDataURL(blob);
  });
}

export async function shareExportFile(params: {
  base64: string;
  mime: string;
  filename: string;
}): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.share) return false;
  try {
    const byteChars = atob(params.base64);
    const bytes = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      bytes[i] = byteChars.charCodeAt(i);
    }
    const file = new File([bytes], params.filename, { type: params.mime });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({
      title: params.filename,
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Universal export file delivery with:
 * - Animated progress notifications
 * - Server HTTPS Content-Disposition attachment fallback for mobile browsers & Android DownloadManager
 * - Native Capacitor Android JavaScript bridge when running in updated APK
 * - Completion notification stating exact download folder location
 */
export async function deliverExportFile(params: {
  filename: string;
  mime: string;
  fileType: "pdf" | "excel";
  base64?: string;
  blob?: Blob;
}): Promise<void> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { filename, mime, fileType } = params;

  try {
    emitDownloadStatus({
      id,
      status: "downloading",
      fileType,
      filename,
      progress: 20,
      stageLabel: fileType === "pdf" ? "Generating PDF document..." : "Packaging Excel workbook...",
    });

    let base64 = params.base64;
    if (!base64 && params.blob) {
      base64 = await blobToBase64(params.blob);
    }
    if (!base64) {
      throw new Error("No file data generated");
    }

    emitDownloadStatus({
      id,
      status: "downloading",
      fileType,
      filename,
      progress: 55,
      stageLabel: "Preparing secure download link...",
    });

    // Register short-lived HTTPS download URL so mobile browsers / Android DownloadManager
    // always get real Content-Disposition: attachment headers instead of blocked blob: URLs.
    let fullUrl: string | undefined;
    try {
      const resp = await fetch("/api/exports/file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64, filename, mime }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { url?: string };
        if (data.url) {
          fullUrl = new URL(data.url, window.location.origin).toString();
        }
      }
    } catch {
      // Fall back to direct blob/bridge download below
    }

    emitDownloadStatus({
      id,
      status: "downloading",
      fileType,
      filename,
      progress: 85,
      stageLabel: "Saving file to your device...",
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = window as any;
    if (win.GasAgencyDownloader?.saveBase64File) {
      const ok = win.GasAgencyDownloader.saveBase64File(base64, filename, mime);
      if (!ok && fullUrl) {
        window.location.assign(fullUrl);
      }
    } else if (isMobileDevice() && fullUrl) {
      // Trigger native Android DownloadManager / Chrome mobile attachment download
      const link = document.createElement("a");
      link.href = fullUrl;
      link.download = filename;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      downloadBase64File(base64, filename, mime);
    }

    emitDownloadStatus({
      id,
      status: "success",
      fileType,
      filename,
      progress: 100,
      stageLabel: "Download Complete!",
      locationText: getDownloadLocationMessage(),
      downloadUrl: fullUrl,
      shareFile: { base64, mime, filename },
    });
  } catch (err) {
    emitDownloadStatus({
      id,
      status: "error",
      fileType,
      filename,
      progress: 0,
      stageLabel: "Download Failed",
      errorMessage: err instanceof Error ? err.message : "Could not save file",
    });
    throw err;
  }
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
  await deliverExportFile({
    filename: res.filename,
    mime: MIME_XLSX,
    fileType: "excel",
    base64: res.base64,
  });
}
