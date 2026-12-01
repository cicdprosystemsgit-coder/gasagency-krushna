"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FolderDown,
  Share2,
  X,
  AlertCircle,
} from "lucide-react";
import {
  registerDownloadStatusListener,
  type DownloadNotificationState,
} from "@/lib/export-preview-bridge";
import { shareExportFile } from "@/lib/download-client";
import { toast } from "sonner";

export function DownloadStatusOverlay() {
  const [status, setStatus] = useState<DownloadNotificationState | null>(null);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    registerDownloadStatusListener((next) => {
      setStatus(next);
    });
    return () => registerDownloadStatusListener(null);
  }, []);

  useEffect(() => {
    if (!status || status.status === "downloading" || hovered) return;
    const timer = setTimeout(() => {
      setStatus(null);
    }, 12000);
    return () => clearTimeout(timer);
  }, [status, hovered]);

  const canShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    Boolean(status?.shareFile);

  async function handleShare() {
    if (!status?.shareFile) return;
    const shared = await shareExportFile(status.shareFile);
    if (!shared) {
      toast.info("Direct file sharing not supported on this browser; use Download Again.");
    }
  }

  return (
    <AnimatePresence>
      {status && (
        <motion.div
          key={status.id}
          initial={{ opacity: 0, y: 28, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ type: "spring", stiffness: 360, damping: 28 }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[390px] z-[130] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-2xl overflow-hidden"
        >
          {/* Top Animated Accent Bar */}
          <div className="h-1.5 w-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <motion.div
              className={
                status.status === "error"
                  ? "h-full bg-rose-500"
                  : status.fileType === "pdf"
                  ? "h-full bg-gradient-to-r from-rose-500 via-pink-500 to-rose-600"
                  : "h-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600"
              }
              initial={{ width: "0%" }}
              animate={{ width: `${Math.max(5, status.progress)}%` }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            />
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-start gap-3">
              {/* Animated Icon */}
              <div className="relative shrink-0">
                {status.status === "downloading" ? (
                  <motion.div
                    animate={{ y: [0, -3, 0] }}
                    transition={{ repeat: Infinity, duration: 1.1, ease: "easeInOut" }}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      status.fileType === "pdf"
                        ? "bg-rose-100 text-rose-600"
                        : "bg-emerald-100 text-emerald-600"
                    }`}
                  >
                    {status.fileType === "pdf" ? (
                      <FileText className="w-5 h-5" />
                    ) : (
                      <FileSpreadsheet className="w-5 h-5" />
                    )}
                  </motion.div>
                ) : status.status === "success" ? (
                  <motion.div
                    initial={{ scale: 0.5, rotate: -15 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 400, damping: 18 }}
                    className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center"
                  >
                    <CheckCircle2 className="w-6 h-6" />
                  </motion.div>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                )}
              </div>

              {/* Title + Stage */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    {status.status === "downloading"
                      ? `${status.fileType === "pdf" ? "PDF" : "EXCEL"} Download (${status.progress}%)`
                      : status.status === "success"
                      ? "Saved to Device"
                      : "Download Error"}
                  </p>
                  <button
                    type="button"
                    onClick={() => setStatus(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    aria-label="Close download notification"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate mt-0.5">
                  {status.filename}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">{status.stageLabel}</p>
              </div>
            </div>

            {/* Download Location Notification Banner */}
            {status.status === "success" && status.locationText && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2 rounded-xl bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 p-2.5 text-[11px] text-slate-700 dark:text-zinc-200"
              >
                <FolderDown className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{status.locationText}</span>
              </motion.div>
            )}

            {status.status === "error" && status.errorMessage && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-[11px] text-rose-700">
                {status.errorMessage}
              </div>
            )}

            {/* Quick Action Buttons on Completion */}
            {status.status === "success" && (status.downloadUrl || canShare) && (
              <div className="flex items-center gap-2 pt-0.5">
                {status.downloadUrl && (
                  <a
                    href={status.downloadUrl}
                    download={status.filename}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Again
                  </a>
                )}
                {canShare && (
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share / Open
                  </button>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

