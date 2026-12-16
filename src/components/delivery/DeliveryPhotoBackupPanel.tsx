/**
 * src/components/delivery/DeliveryPhotoBackupPanel.tsx
 *
 * Admin UI panel for:
 *  1. Selecting a date range for backup
 *  2. Previewing what will be backed up (per-day breakdown)
 *  3. Confirming and triggering the backup
 *  4. Live status display while backup is running
 *  5. Full backup history log
 */

"use client";

import { useState, useEffect, useCallback } from "react";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import {
  CloudUpload,
  CheckCircle2,
  XCircle,
  Loader2,
  Calendar,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  FolderArchive,
  Cloud,
  Eye,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Images,
  ExternalLink,
} from "lucide-react";
import { CylinderLoader } from "@/components/ui/CylinderLoader";

// ── Types ─────────────────────────────────────────────────────────────────────

interface BackupRecord {
  id: string;
  status: string; // RUNNING | COMPLETED | FAILED
  totalPhotos: number;
  copiedPhotos: number;
  skippedPhotos: number;
  failedPhotos: number;
  driveEnabled: boolean;
  driveCopiedPhotos: number;
  driveSkippedPhotos: number;
  driveFailedPhotos: number;
  s3Bucket: string | null;
  fromDate: string;
  toDate: string;
  startedAt: string;
  finishedAt: string | null;
  errorMessage: string | null;
  triggeredBy: { name: string; role: string };
}

interface PreviewDay {
  date: string; // YYYY-MM-DD
  deliveries: number;
  photos: number;
}

interface PreviewData {
  agencyName?: string | null;
  agencyFolder?: string;
  fromDate: string;
  toDate: string;
  totalDeliveries: number;
  totalPhotos: number;
  days: PreviewDay[];
}

type PanelStep = "select-dates" | "previewing" | "confirm" | "running" | "done";

// ── Utility ───────────────────────────────────────────────────────────────────

function todayISOLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function daysAgoISOLocal(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Component ─────────────────────────────────────────────────────────────────

export function DeliveryPhotoBackupPanel() {
  const [step, setStep] = useState<PanelStep>("select-dates");
  const [startDate, setStartDate] = useState<string>(daysAgoISOLocal(14));
  const [endDate, setEndDate] = useState<string>(todayISOLocal());
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [showHistory, setShowHistory] = useState(true);

  const [pollBackupId, setPollBackupId] = useState<string | null>(null);
  const [activeRunning, setActiveRunning] = useState<BackupRecord | null>(null);

  // ── History fetcher ───────────────────────────────────────────────────────

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/backup/delivery-photos");
      if (res.ok) {
        const data = await res.json();
        const list: BackupRecord[] = data.backups ?? [];
        setBackups(list);
        const running = list.find((b) => b.status === "RUNNING");
        if (running) {
          setPollBackupId(running.id);
          setActiveRunning(running);
          setStep("running");
        } else {
          setPollBackupId(null);
          if (step === "running") {
            setStep("done");
            setActiveRunning(list[0] ?? null);
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch backup history", err);
    } finally {
      setHistoryLoading(false);
    }
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Polling while a backup is RUNNING ────────────────────────────────────

  useEffect(() => {
    if (!pollBackupId) return;
    const interval = setInterval(async () => {
      const res = await fetch(`/api/backup/delivery-photos?id=${pollBackupId}`, {
        method: "HEAD",
      });
      const status = res.headers.get("X-Backup-Status");
      if (status && status !== "RUNNING") {
        clearInterval(interval);
        setPollBackupId(null);
        fetchHistory();
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [pollBackupId, fetchHistory]);

  // ── Step handlers ─────────────────────────────────────────────────────────

  async function handlePreview() {
    if (!startDate || !endDate) {
      setErrorMsg("Please select both a start date and end date.");
      return;
    }
    setErrorMsg(null);
    setStep("previewing");
    setPreviewData(null);
    try {
      const res = await fetch(
        `/api/backup/delivery-photos?preview=true&startDate=${startDate}&endDate=${endDate}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to fetch preview");
      setPreviewData(data as PreviewData);
      setStep("confirm");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Preview failed");
      setStep("select-dates");
    }
  }

  async function handleConfirmBackup() {
    setErrorMsg(null);
    setStep("running");
    try {
      const res = await fetch("/api/backup/delivery-photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startDate, endDate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to trigger backup");
      if (data.backupId) {
        setPollBackupId(data.backupId);
        fetchHistory();
      } else {
        setStep("done");
        fetchHistory();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Backup failed to start");
      setStep("select-dates");
    }
  }

  function handleReset() {
    setStep("select-dates");
    setPreviewData(null);
    setErrorMsg(null);
    setStartDate(daysAgoISOLocal(14));
    setEndDate(todayISOLocal());
    setActiveRunning(null);
  }

  const latestBackup = backups[0];
  const isRunning = step === "running" || !!pollBackupId;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* ── Header ────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white flex-shrink-0">
            <CloudUpload className="w-4.5 h-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">Dual Cloud Photo Backup</h3>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <ShieldCheck className="w-3 h-3" /> AWS S3 + Google Drive
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Archive delivery proof photos for a custom date range to your company S3 bucket and
              Google Drive. Each agency&apos;s data is isolated in its own folder.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => { setHistoryLoading(true); fetchHistory(); }}
          className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors self-start sm:self-auto cursor-pointer"
          title="Refresh"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">

        {/* ── Error Alert ──────────────────────────────────────────────── */}
        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Error</p>
              <p className="mt-0.5">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* STEP 1: Select Date Range                                     */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {(step === "select-dates") && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-4">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Select Backup Date Range
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
                  Backup Start Date
                </label>
                <CalendarPicker
                  value={startDate}
                  maxDate={endDate || undefined}
                  clearable={false}
                  onChange={setStartDate}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
                  Backup End Date
                </label>
                <CalendarPicker
                  value={endDate}
                  minDate={startDate || undefined}
                  clearable={false}
                  onChange={setEndDate}
                  className="w-full"
                />
              </div>
            </div>

            {/* Quick range presets */}
            <div className="flex flex-wrap gap-2">
              {[
                { label: "Last 7 days", days: 6 },
                { label: "Last 15 days", days: 14 },
                { label: "Last 30 days", days: 29 },
                { label: "Last 3 months", days: 89 },
              ].map(({ label, days }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => { setStartDate(daysAgoISOLocal(days)); setEndDate(todayISOLocal()); }}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handlePreview}
                disabled={!startDate || !endDate}
                className="flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 transition cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview Backup Data
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* STEP 1b: Previewing (loading)                                 */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {step === "previewing" && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30 p-6 flex flex-col items-center justify-center">
            <CylinderLoader size="md" color="blue" message="Scanning Delivery Photos" subtitle="Counting photos in selected date range…" />
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* STEP 2: Preview & Confirm                                     */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {step === "confirm" && previewData && (
          <div className="space-y-3">
            {/* Summary banner */}
            <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Images className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">Backup Preview</p>
                <span className="ml-auto font-mono tabular-nums text-xs text-amber-700 dark:text-amber-300 font-medium">
                  {fmtDate(previewData.fromDate)} → {fmtDate(previewData.toDate)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-amber-200/80 dark:border-amber-800/60 p-3 text-center">
                  <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">{previewData.totalDeliveries}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Deliveries with photos</p>
                </div>
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-amber-200/80 dark:border-amber-800/60 p-3 text-center">
                  <p className="font-mono tabular-nums text-2xl font-bold text-blue-600 dark:text-blue-400">{previewData.totalPhotos}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Total photos to archive</p>
                </div>
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-amber-200/80 dark:border-amber-800/60 p-3 text-center col-span-2 sm:col-span-1">
                  <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">{previewData.days.length}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Active days in range</p>
                </div>
              </div>

              {previewData.totalPhotos === 0 && (
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 text-xs">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  No photos found in this date range. Backup would complete with 0 files.
                </div>
              )}
            </div>

            {/* Per-day breakdown */}
            {previewData.days.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
                <div className="bg-slate-50 dark:bg-slate-900/80 px-3 py-2 border-b border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                    Date-wise Breakdown
                  </p>
                </div>
                <div className="max-h-52 overflow-y-auto">
                  {/* Mobile Vertical List (< 768px) */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {previewData.days.map((day) => (
                      <div key={`mob-bkd-${day.date}`} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">{fmtDate(day.date)}</p>
                          <p className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">{day.deliveries} deliveries</p>
                        </div>
                        <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">{day.photos} photos</span>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left">Date</th>
                        <th className="px-3 py-2 text-right">Deliveries</th>
                        <th className="px-3 py-2 text-right">Photos</th>
                        <th className="px-3 py-2 text-left">Folder</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previewData.days.map((day) => (
                        <tr key={day.date} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                          <td className="px-3 py-2 font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                            {fmtDate(day.date)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {day.deliveries}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                            {day.photos}
                          </td>
                          <td className="px-3 py-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            agencies/<span className="font-semibold text-blue-600 dark:text-blue-400">{previewData.agencyFolder || "agency_id"}</span>/backups/{day.date}/
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            )}

            {/* Important instructions */}
            <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Important — Before You Proceed
              </p>
              <ul className="list-disc list-inside space-y-1 text-amber-700 dark:text-amber-300 ml-1">
                <li>Photos will be copied from Cloudinary to S3 / Google Drive.</li>
                <li>Database URLs will be updated to point to S3 (if S3 is enabled).</li>
                <li>Cloudinary originals will be <strong>deleted</strong> after successful upload to free storage quota.</li>
                <li>Already-backed-up files will be skipped (idempotent — safe to re-run).</li>
                <li>This process may take several minutes for large date ranges.</li>
              </ul>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                ← Change Dates
              </button>
              <button
                type="button"
                onClick={handleConfirmBackup}
                className="flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                Confirm & Start Backup
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* STEP 3: Backup Running                                        */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {step === "running" && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">Backup in Progress</p>
                <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
                  Archiving photos to AWS S3 and Google Drive. This may take a few minutes.
                </p>
              </div>
            </div>
            {previewData && (
              <div className="bg-white dark:bg-[#0F172A] rounded-md border border-blue-200 dark:border-blue-800/70 p-3 text-xs text-slate-700 dark:text-slate-300">
                <p className="font-semibold text-slate-900 dark:text-white mb-1">Backup window</p>
                <p className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {fmtDate(previewData.fromDate)} → {fmtDate(previewData.toDate)}
                </p>
                <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                  <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">{previewData.totalPhotos}</span> photos
                  across {previewData.days.length} days queued for archival.
                </p>
              </div>
            )}
            <p className="text-[11px] text-blue-600 dark:text-blue-400">
              Please keep this tab open. The page will update automatically when the backup
              completes.
            </p>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* STEP 4: Done — latest backup result                           */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {step === "done" && latestBackup && (
          <div className="space-y-3">
            <div
              className={`rounded-lg border p-4 space-y-3 ${
                latestBackup.status === "COMPLETED"
                  ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30"
                  : "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {latestBackup.status === "COMPLETED" ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                  )}
                  <p
                    className={`text-sm font-semibold ${
                      latestBackup.status === "COMPLETED" ? "text-emerald-900 dark:text-emerald-200" : "text-rose-900 dark:text-rose-200"
                    }`}
                  >
                    Backup {latestBackup.status === "COMPLETED" ? "Completed" : "Failed"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Start New Backup →
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-slate-200 dark:border-slate-800 p-2.5 text-center">
                  <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">{latestBackup.totalPhotos}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Total Photos</p>
                </div>
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-slate-200 dark:border-slate-800 p-2.5 text-center">
                  <p className="font-mono tabular-nums text-lg font-bold text-emerald-600 dark:text-emerald-400">{latestBackup.copiedPhotos}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">S3 Copied</p>
                </div>
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-slate-200 dark:border-slate-800 p-2.5 text-center">
                  <p className="font-mono tabular-nums text-lg font-bold text-blue-600 dark:text-blue-400">{latestBackup.driveCopiedPhotos}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Drive Copied</p>
                </div>
                <div className="bg-white dark:bg-[#0F172A] rounded-md border border-slate-200 dark:border-slate-800 p-2.5 text-center">
                  <p
                    className={`font-mono tabular-nums text-lg font-bold ${
                      latestBackup.failedPhotos > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"
                    }`}
                  >
                    {latestBackup.failedPhotos}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Failed</p>
                </div>
              </div>

              {latestBackup.errorMessage && (
                <div className="flex items-start gap-2 p-2 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>{latestBackup.errorMessage}</span>
                </div>
              )}

              {/* Direct links to view photos in AWS S3 and Google Drive */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/60">
                {latestBackup.s3Bucket && (
                  <a
                    href={`https://s3.console.aws.amazon.com/s3/buckets/${latestBackup.s3Bucket}?region=ap-south-1&prefix=agencies/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition-colors border border-amber-300 dark:border-amber-700"
                  >
                    <Cloud className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Open AWS S3 Console <ExternalLink className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  </a>
                )}
                {latestBackup.driveEnabled && (
                  <a
                    href="https://drive.google.com/drive/u/0/search?q=GasAgency-Delivery-Backups"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-500/10 text-blue-800 dark:text-blue-300 hover:bg-blue-500/20 transition-colors border border-blue-300 dark:border-blue-700"
                  >
                    <FolderArchive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Open Google Drive <ExternalLink className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                  </a>
                )}
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1 ml-auto">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Secure proxy active — all preview &amp; full-res links unlocked
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Latest backup quick-stats (always visible if not running/confirm) */}
        {latestBackup &&
          !historyLoading &&
          step === "select-dates" && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                  Last Backup
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {fmtDateTime(latestBackup.startedAt)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                  Status
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  {latestBackup.status === "COMPLETED" && (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-300">Completed</span>
                    </>
                  )}
                  {latestBackup.status === "RUNNING" && (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                      <span className="text-blue-700 dark:text-blue-300">Running…</span>
                    </>
                  )}
                  {latestBackup.status === "FAILED" && (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span className="text-rose-700 dark:text-rose-300">Failed</span>
                    </>
                  )}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold flex items-center gap-1">
                  <Cloud className="w-3 h-3 text-amber-500" /> AWS S3
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                  {latestBackup.s3Bucket ? (
                    <>
                      <span>{latestBackup.copiedPhotos} copied</span>
                      {latestBackup.skippedPhotos > 0 && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                          {" "}
                          ({latestBackup.skippedPhotos} ex.)
                        </span>
                      )}
                      <a
                        href={`https://s3.console.aws.amazon.com/s3/buckets/${latestBackup.s3Bucket}?region=ap-south-1&prefix=agencies/`}
                        target="_blank"
                        rel="noreferrer"
                        title="Open AWS S3 Console"
                        className="text-amber-600 dark:text-amber-400 hover:text-amber-700 ml-1 inline-flex"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </>
                  ) : (
                    <span className="text-slate-400 font-sans font-normal">Not configured</span>
                  )}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold flex items-center gap-1">
                  <FolderArchive className="w-3 h-3 text-blue-500" /> Google Drive
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                  {latestBackup.driveEnabled ? (
                    <>
                      <span>{latestBackup.driveCopiedPhotos} copied</span>
                      {latestBackup.driveSkippedPhotos > 0 && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                          {" "}
                          ({latestBackup.driveSkippedPhotos} ex.)
                        </span>
                      )}
                      <a
                        href="https://drive.google.com/drive/u/0/search?q=GasAgency-Delivery-Backups"
                        target="_blank"
                        rel="noreferrer"
                        title="Open Google Drive Backups"
                        className="text-blue-600 dark:text-blue-400 hover:text-blue-700 ml-1 inline-flex"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </>
                  ) : (
                    <span className="text-slate-400 font-sans font-normal">Not configured</span>
                  )}
                </span>
              </div>
              <div className="col-span-2 md:col-span-1">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                  Triggered By
                </span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {latestBackup.triggeredBy?.name ?? "Admin"}
                </span>
              </div>
            </div>
          )}

        {/* ── Backup History Table ─────────────────────────────────────── */}
        {backups.length > 0 && !historyLoading && (
          <div>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              Recent Backup Logs
            </button>
            {showHistory && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden text-xs bg-white dark:bg-[#0F172A]">
                {/* Mobile Vertical Cards (< 768px) */}
                <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {backups.slice(0, 10).map((b) => (
                    <div key={`mob-bkl-${b.id}`} className="p-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{fmtDateTime(b.startedAt)}</span>
                        <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">{b.totalPhotos} photos</span>
                      </div>
                      <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        {new Date(b.fromDate).toLocaleDateString("en-IN", { month: "short", day: "numeric" })} – {new Date(b.toDate).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}
                        {b.s3Bucket ? ` · S3: ${b.copiedPhotos + b.skippedPhotos}` : ""}
                        {b.driveEnabled ? ` · Drive: ${b.driveCopiedPhotos + b.driveSkippedPhotos}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2">Started</th>
                      <th className="px-3 py-2">Window</th>
                      <th className="px-3 py-2">Photos</th>
                      <th className="px-3 py-2">AWS S3</th>
                      <th className="px-3 py-2">Drive</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {backups.slice(0, 10).map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                        <td className="px-3 py-2 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {fmtDateTime(b.startedAt)}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {new Date(b.fromDate).toLocaleDateString("en-IN", {
                              month: "short",
                              day: "numeric",
                            })}{" "}
                            –{" "}
                            {new Date(b.toDate).toLocaleDateString("en-IN", {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                          {b.totalPhotos}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {b.s3Bucket ? (
                            <>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {b.copiedPhotos + b.skippedPhotos}
                              </span>
                              <span className="text-slate-400 font-sans text-[10px]"> photos</span>
                            </>
                          ) : (
                            <span className="text-slate-400 text-[10px]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {b.driveEnabled ? (
                            <>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {b.driveCopiedPhotos + b.driveSkippedPhotos}
                              </span>
                              <span className="text-slate-400 font-sans text-[10px]"> photos</span>
                            </>
                          ) : (
                            <span className="text-slate-400 text-[10px]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {b.status === "COMPLETED" && (
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              COMPLETED
                            </span>
                          )}
                          {b.status === "RUNNING" && (
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              RUNNING
                            </span>
                          )}
                          {b.status === "FAILED" && (
                            <span
                              className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 cursor-help"
                              title={b.errorMessage ?? "Error"}
                            >
                              FAILED
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400 font-medium">
                          {b.triggeredBy?.name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </div>
        )}

        {historyLoading && (
          <div className="flex flex-col items-center justify-center py-6">
            <CylinderLoader size="sm" message="Loading backup history" subtitle="Fetching cloud sync logs..." />
          </div>
        )}
      </div>
    </div>
  );
}
