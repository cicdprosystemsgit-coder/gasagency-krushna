import type { PdfReportOptions } from "@/lib/pdf-builder";
import type { ExcelSheetSpec, ExcelWorkbookCustomization } from "@/lib/excel-builder";

export type ExportPreviewRequest =
  | {
      kind: "pdf-builder";
      options: PdfReportOptions;
    }
  | {
      kind: "pdf-blob";
      filename: string;
      title: string;
      blobUrl: string;
      blob?: Blob;
      revokeOnClose?: boolean;
    }
  | {
      kind: "excel-sheets";
      filename: string;
      sheets: ExcelSheetSpec[];
      customization?: ExcelWorkbookCustomization;
    };

export interface DownloadNotificationState {
  id: string;
  status: "downloading" | "success" | "error";
  fileType: "pdf" | "excel";
  filename: string;
  progress: number;
  stageLabel: string;
  locationText?: string;
  downloadUrl?: string;
  shareFile?: {
    base64: string;
    mime: string;
    filename: string;
  };
  errorMessage?: string;
}

type PreviewListener = (req: ExportPreviewRequest) => void;
type DownloadStatusListener = (state: DownloadNotificationState | null) => void;

let activeListener: PreviewListener | null = null;
let downloadStatusListener: DownloadStatusListener | null = null;

export function registerExportPreviewListener(listener: PreviewListener | null) {
  activeListener = listener;
}

export function registerDownloadStatusListener(listener: DownloadStatusListener | null) {
  downloadStatusListener = listener;
}

export function emitDownloadStatus(state: DownloadNotificationState | null) {
  if (downloadStatusListener) {
    downloadStatusListener(state);
  }
}

export function hasExportPreviewListener(): boolean {
  return activeListener !== null;
}

export function openPdfBuilderPreview(options: PdfReportOptions): boolean {
  if (!activeListener) return false;
  activeListener({ kind: "pdf-builder", options });
  return true;
}

export function openPdfBlobPreview(payload: {
  filename: string;
  title?: string;
  blob: Blob;
}): boolean {
  if (!activeListener) return false;
  const blobUrl = URL.createObjectURL(payload.blob);
  activeListener({
    kind: "pdf-blob",
    filename: payload.filename,
    title: payload.title || payload.filename,
    blobUrl,
    blob: payload.blob,
    revokeOnClose: true,
  });
  return true;
}

export function openPdfBase64Preview(payload: {
  filename: string;
  title?: string;
  base64: string;
}): boolean {
  if (!activeListener) return false;
  const byteChars = atob(payload.base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/pdf" });
  return openPdfBlobPreview({
    filename: payload.filename,
    title: payload.title,
    blob,
  });
}

export function openExcelSheetsPreview(payload: {
  filename: string;
  sheets: ExcelSheetSpec[];
  customization?: ExcelWorkbookCustomization;
}): boolean {
  if (!activeListener) return false;
  activeListener({
    kind: "excel-sheets",
    filename: payload.filename,
    sheets: payload.sheets,
    customization: payload.customization,
  });
  return true;
}

