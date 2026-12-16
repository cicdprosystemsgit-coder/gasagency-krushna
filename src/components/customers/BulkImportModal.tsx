"use client";

import { useState, useRef, useTransition } from "react";
import { Modal } from "@/components/ui/Modal";
import {
  Upload,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  X,
  FileCheck,
  Check,
} from "lucide-react";
import { useRouter } from "next/navigation";

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function BulkImportModal({ open, onClose, onSuccess }: BulkImportModalProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    percent: number;
    message: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    totalRows: number;
    insertedCount: number;
    updatedCount?: number;
    sample?: Array<{
      name: string;
      customerCode: string;
      phone: string;
      address: string | null;
      areaRoute: string | null;
      type: string;
    }>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [, startTransition] = useTransition();

  function resetState() {
    setFile(null);
    setError(null);
    setResult(null);
    setLoading(false);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleClose() {
    resetState();
    onClose();
  }

  function handleFileSelect(selectedFile: File) {
    setError(null);
    setResult(null);
    const validExtensions = [".xlsx", ".xls", ".csv"];
    const ext = selectedFile.name.substring(selectedFile.name.lastIndexOf(".")).toLowerCase();
    if (!validExtensions.includes(ext)) {
      setError("Please select a valid Excel (.xlsx, .xls) or CSV (.csv) file.");
      return;
    }
    setFile(selectedFile);
  }

  async function handleUpload() {
    if (!file) {
      setError("Please select an Excel or CSV file to upload.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    setUploadProgress({ percent: 0, message: "Preparing file upload..." });

    try {
      // 512 KB per chunk guarantees each HTTP request is well under any Nginx 1MB or 10MB limits
      const CHUNK_SIZE = 512 * 1024;
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      let finalData: {
        totalRows: number;
        insertedCount: number;
        updatedCount?: number;
        sample?: Array<{
          name: string;
          customerCode: string;
          phone: string;
          address: string | null;
          areaRoute: string | null;
          type: string;
        }>;
      } | null = null;

      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const chunkBlob = file.slice(start, end);
        const isLastChunk = i === totalChunks - 1;
        const percent = Math.round(((i + 1) / totalChunks) * 100);

        setUploadProgress({
          percent,
          message: isLastChunk
            ? "Upload complete! Processing customer records..."
            : `Uploading part ${i + 1} of ${totalChunks} (${percent}%)...`,
        });

        const formData = new FormData();
        formData.append("chunk", chunkBlob, file.name);
        formData.append("uploadId", uploadId);
        formData.append("chunkIndex", String(i));
        formData.append("totalChunks", String(totalChunks));
        formData.append("fileName", file.name);

        const response = await fetch("/api/admin/customers/bulk-import", {
          method: "POST",
          body: formData,
        });

        if (response.status === 413) {
          throw new Error("File chunk was rejected by the server (HTTP 413). Please check server Nginx configuration.");
        }

        let data: {
          error?: string;
          totalRows?: number;
          insertedCount?: number;
          updatedCount?: number;
          sample?: Array<{
            name: string;
            customerCode: string;
            phone: string;
            address: string | null;
            areaRoute: string | null;
            type: string;
          }>;
        };

        const text = await response.text();
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error(
            !response.ok
              ? `Server returned error (${response.status}): ${response.statusText || "Upload failed"}`
              : "Invalid response received from server."
          );
        }

        if (!response.ok || data.error) {
          throw new Error(data.error || `Upload part ${i + 1} failed`);
        }

        if (isLastChunk) {
          finalData = {
            totalRows: data.totalRows || 0,
            insertedCount: data.insertedCount || 0,
            updatedCount: data.updatedCount || 0,
            sample: data.sample || [],
          };
        }
      }

      if (!finalData) {
        throw new Error("Import completed but no response data was returned.");
      }

      setResult(finalData);

      startTransition(() => {
        router.refresh();
        if (onSuccess) onSuccess();
      });
    } catch (err: unknown) {
      console.error("Upload error:", err);
      const msg = err instanceof Error ? err.message : "An unexpected error occurred during import.";
      setError(msg);
    } finally {
      setLoading(false);
      setUploadProgress(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Bulk Import Customers"
      subtitle="Upload Excel (.xlsx) or CSV containing customer data"
      size="lg"
    >
      <div className="space-y-4">
        {/* Template download banner */}
        <div className="flex items-center justify-between gap-2 flex-wrap p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 text-blue-900 dark:text-blue-200 text-xs">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Need a reference template? Download our sample format.</span>
          </div>
          <a
            href="/api/admin/customers/template"
            download
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white font-semibold text-xs hover:bg-blue-700 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Sample Template
          </a>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Import Failed</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
        )}

        {/* Success Alert */}
        {result && (
          <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span className="font-semibold text-sm">Customer Data Processed Successfully!</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-200 dark:border-emerald-800/60 text-xs">
              <div className="bg-white/90 dark:bg-slate-900/80 p-2.5 rounded-md border border-emerald-100 dark:border-emerald-800/50">
                <span className="text-slate-500 dark:text-slate-400 block">Total Read</span>
                <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">{result.totalRows.toLocaleString()}</span>
              </div>
              <div className="bg-white/90 dark:bg-slate-900/80 p-2.5 rounded-md border border-emerald-100 dark:border-emerald-800/50">
                <span className="text-emerald-600 dark:text-emerald-400 block">New Inserted</span>
                <span className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{result.insertedCount.toLocaleString()}</span>
              </div>
              <div className="bg-white/90 dark:bg-slate-900/80 p-2.5 rounded-md border border-emerald-100 dark:border-emerald-800/50">
                <span className="text-blue-600 dark:text-blue-400 block">Updated / Fixed</span>
                <span className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">{(result.updatedCount || 0).toLocaleString()}</span>
              </div>
            </div>

            {/* Preview of successfully parsed fields */}
            {result.sample && result.sample.length > 0 && (
              <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/60">
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 mb-1.5">Sample Parsed Data Preview:</p>
                <div className="max-h-[140px] overflow-y-auto rounded-md border border-emerald-200 dark:border-emerald-800/60 bg-white dark:bg-slate-900 text-[11px]">
                  {/* Mobile Vertical Cards (< 768px) */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {result.sample.map((s, idx) => (
                      <div key={`mob-imp-${idx}`} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-100 truncate">{s.name}</p>
                          <p className="text-[10px] font-mono text-blue-600 dark:text-blue-400">{s.customerCode} · {s.areaRoute || "—"}</p>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${s.type === "DOMESTIC" ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300" : "bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"}`}>
                          {s.type}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block">
                  <table className="w-full text-left">
                    <thead className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 sticky top-0 border-b border-emerald-200 dark:border-emerald-800/60">
                      <tr>
                        <th className="px-2.5 py-1.5 font-semibold">Consumer No</th>
                        <th className="px-2.5 py-1.5 font-semibold">Customer Name</th>
                        <th className="px-2.5 py-1.5 font-semibold">Area / Route</th>
                        <th className="px-2.5 py-1.5 font-semibold">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.sample.map((s, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-1 font-mono text-blue-600 dark:text-blue-400">{s.customerCode}</td>
                          <td className="px-2.5 py-1 font-medium text-slate-800 dark:text-slate-100">{s.name}</td>
                          <td className="px-2.5 py-1 text-amber-700 dark:text-amber-300">{s.areaRoute || "—"}</td>
                          <td className="px-2.5 py-1">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.type === "DOMESTIC" ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300" : "bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"}`}>
                              {s.type}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dropzone */}
        {!result && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                handleFileSelect(e.dataTransfer.files[0]);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer border-2 border-dashed rounded-lg p-6 text-center transition-all ${
              isDragging
                ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/20"
                : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 bg-slate-50/30 dark:bg-slate-900/40"
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleFileSelect(e.target.files[0]);
                }
              }}
              accept=".xlsx,.xls,.csv"
              className="hidden"
            />
            <div className="flex flex-col items-center justify-center space-y-2">
              <div className="w-12 h-12 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Click to browse or drag &amp; drop your Excel file
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Supports .xlsx, .xls, and .csv files (e.g. 32,000+ rows)</p>
              </div>
            </div>
          </div>
        )}

        {/* Selected file preview pill */}
        {file && !result && (
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <FileCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="truncate">
                <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{file.name}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-slate-500 dark:text-slate-400 text-[11px] font-mono tabular-nums">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                  {file.size > 2 * 1024 * 1024 && file.name.endsWith(".xlsx") && (
                    <span className="text-[10px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-1.5 py-0.5 rounded font-medium">
                      💡 Tip: Saving as .csv makes uploads 10x faster
                    </span>
                  )}
                </div>
              </div>
            </div>
            {!loading && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  resetState();
                }}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Real-time Chunked Upload Progress */}
        {loading && uploadProgress && (
          <div className="p-3.5 rounded-lg bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs space-y-2">
            <div className="flex items-center justify-between font-semibold text-blue-900 dark:text-blue-200">
              <span className="flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                {uploadProgress.message}
              </span>
              <span className="text-blue-700 dark:text-blue-300 font-mono tabular-nums font-bold">{uploadProgress.percent}%</span>
            </div>
            <div className="w-full bg-blue-200/70 dark:bg-blue-900/50 rounded-full h-2 overflow-hidden">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Helpful Column Mapping Tips */}
        <div className="bg-slate-50 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
          <p className="font-semibold text-slate-700 dark:text-slate-200">Supported Columns &amp; Recognition:</p>
          <ul className="list-disc list-inside space-y-0.5 text-slate-500 dark:text-slate-400">
            <li><strong>Sr No</strong> (Column A) &bull; <strong>Consumer Number</strong> (Column B) &bull; <strong>Customer Name</strong> (Column C)</li>
            <li><strong>Address</strong> (Column D) &bull; <strong>Area / Route</strong> (Column E) &bull; <strong>Customer Type</strong> (Column F) &bull; <strong>Mobile Number</strong> (Column G)</li>
            <li>Re-uploading the file will automatically update and fix any previous imports with matching Consumer Numbers.</li>
          </ul>
        </div>

        {/* Modal Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
          >
            {result ? "Close" : "Cancel"}
          </button>

          {!result && (
            <button
              type="button"
              onClick={handleUpload}
              disabled={!file || loading}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Importing Records...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  Start Import
                </>
              )}
            </button>
          )}

          {result && (
            <button
              type="button"
              onClick={resetState}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 rounded-md hover:bg-blue-100 dark:hover:bg-blue-950/50 transition cursor-pointer"
            >
              Import Another File
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
