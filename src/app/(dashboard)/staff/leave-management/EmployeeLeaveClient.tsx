"use client";

import { useState, useTransition } from "react";
import { applyForLeave, cancelLeave } from "@/app/actions/leave";
import { formatDate, ROLE_LABELS } from "@/lib/utils";
import { computeLeaveDays } from "@/lib/validation/leave";
import {
  CalendarDays, Clock, CheckCircle2, XCircle, Plus,
  AlertTriangle, Trash2, FileText, CalendarRange,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LeaveRecord {
  id: string;
  leaveType: string;
  startDate: Date | string;
  endDate: Date | string;
  totalDays: number;
  reason: string;
  status: string;
  reviewNote: string | null;
  reviewedBy: { name: string } | null;
  reviewedAt: Date | string | null;
  createdAt: Date | string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const LEAVE_TYPES = [
  { value: "CASUAL",    label: "Casual Leave",    color: "bg-blue-100 text-blue-700" },
  { value: "SICK",      label: "Sick Leave",       color: "bg-red-100 text-red-700" },
  { value: "EARNED",    label: "Earned Leave",     color: "bg-green-100 text-green-700" },
  { value: "HALF_DAY",  label: "Half Day",         color: "bg-purple-100 text-purple-700" },
  { value: "EMERGENCY", label: "Emergency Leave",  color: "bg-orange-100 text-orange-700" },
  { value: "MATERNITY", label: "Maternity Leave",  color: "bg-pink-100 text-pink-700" },
  { value: "PATERNITY", label: "Paternity Leave",  color: "bg-indigo-100 text-indigo-700" },
  { value: "UNPAID",    label: "Unpaid Leave",     color: "bg-slate-100 text-slate-700" },
];

const STATUS_STYLES: Record<string, { chip: string; icon: React.ReactNode }> = {
  PENDING:  { chip: "bg-amber-100 text-amber-700",  icon: <Clock className="w-3 h-3" /> },
  APPROVED: { chip: "bg-green-100 text-green-700",  icon: <CheckCircle2 className="w-3 h-3" /> },
  REJECTED: { chip: "bg-red-100 text-red-700",      icon: <XCircle className="w-3 h-3" /> },
};

function leaveTypeLabel(type: string) {
  return LEAVE_TYPES.find((t) => t.value === type)?.label ?? type;
}
function leaveTypeColor(type: string) {
  return LEAVE_TYPES.find((t) => t.value === type)?.color ?? "bg-slate-100 text-slate-700";
}

// Same function the server uses to recompute totalDays (client copy is UX only).
function calculateDays(start: string, end: string, type: string): number {
  if (type === "HALF_DAY") return 0.5;
  if (!start || !end) return 0;
  return computeLeaveDays(new Date(start), new Date(end), type);
}

// ─── Component ────────────────────────────────────────────────────────────────

export function EmployeeLeaveClient({
  initialLeaves,
  employeeName,
}: {
  initialLeaves: LeaveRecord[];
  employeeName: string;
}) {
  const [leaves, setLeaves] = useState<LeaveRecord[]>(initialLeaves);
  const [showForm, setShowForm] = useState(false);
  const [viewLeave, setViewLeave] = useState<LeaveRecord | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Form state
  const [leaveType, setLeaveType] = useState("CASUAL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const days = calculateDays(startDate, endDate, leaveType);

  // Stats
  const pending  = leaves.filter((l) => l.status === "PENDING").length;
  const approved = leaves.filter((l) => l.status === "APPROVED").length;
  const rejected = leaves.filter((l) => l.status === "REJECTED").length;
  const totalDaysApproved = leaves
    .filter((l) => l.status === "APPROVED")
    .reduce((s, l) => s + l.totalDays, 0);

  function resetForm() {
    setLeaveType("CASUAL");
    setStartDate("");
    setEndDate("");
    setReason("");
    setError("");
  }

  function handleSubmit() {
    setError("");
    if (!startDate || !endDate) { setError("Please select start and end dates"); return; }
    if (!reason.trim()) { setError("Please enter a reason for your leave"); return; }
    if (days <= 0) { setError("End date must be on or after start date"); return; }

    startTransition(async () => {
      const result = await applyForLeave({ leaveType, startDate, endDate, totalDays: days, reason });
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      if (result.leave) {
        setLeaves((prev) => [result.leave as LeaveRecord, ...prev]);
        setSuccess("Leave request submitted successfully!");
        setShowForm(false);
        resetForm();
        setTimeout(() => setSuccess(""), 4000);
      }
    });
  }

  function handleCancel(id: string) {
    startTransition(async () => {
      const result = await cancelLeave(id);
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      setLeaves((prev) => prev.filter((l) => l.id !== id));
      setCancelId(null);
      setSuccess("Leave request cancelled.");
      setTimeout(() => setSuccess(""), 3000);
    });
  }

  const today = new Date().toISOString().split("T")[0];

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* ── Page header ──────────────────────────────────────────── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            Leave Management
          </h1>
          <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
            Apply for leave and track your request status
          </p>
        </div>
        <button
          onClick={() => { setShowForm(true); resetForm(); }}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Apply for Leave
        </button>
      </div>

      {/* Success banner */}
      {success && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{success}</p>
        </div>
      )}

      {/* ── Stats strip ──────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Pending",        val: pending,           accent: "#D97706", valCls: "text-amber-600 dark:text-amber-400" },
          { label: "Approved",       val: approved,          accent: "#10B981", valCls: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected",       val: rejected,          accent: "#E11D48", valCls: "text-rose-600 dark:text-rose-400" },
          { label: "Days Approved",  val: totalDaysApproved, accent: "#2563EB", valCls: "text-blue-600 dark:text-blue-400" },
        ].map(({ label, val, accent, valCls }) => (
          <div key={label} className="rounded-lg px-4 py-3.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-t-2"
            style={{ borderTopColor: accent }}>
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1 text-slate-500 dark:text-slate-400">{label}</p>
            <p className={`text-2xl font-bold font-mono tabular-nums leading-none ${valCls}`}>{val}</p>
          </div>
        ))}
      </div>

      {/* ── Apply form (inline collapsible) ──────────────────────── */}
      {showForm && (
        <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-blue-200 dark:border-blue-800/60 border-t-2"
          style={{ borderTopColor: "#2563EB" }}>
          <div className="flex items-center justify-between px-5 py-3 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-800/60">
            <div className="flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">New Leave Application</p>
            </div>
            <button onClick={() => setShowForm(false)} className="text-lg leading-none text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer">
              ×
            </button>
          </div>

          <div className="p-5 space-y-4">
            {error && (
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>
              </div>
            )}

            {/* Leave type */}
            <div>
              <label className="block text-xs font-semibold mb-2 text-slate-700 dark:text-slate-300">
                Leave Type *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {LEAVE_TYPES.map((t) => (
                  <button key={t.value}
                    onClick={() => {
                      setLeaveType(t.value);
                      if (t.value === "HALF_DAY") setEndDate(startDate);
                    }}
                    className={`px-3 py-2 rounded-md text-xs font-semibold text-left transition-all border cursor-pointer ${
                      leaveType === t.value
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dates row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Start Date *
                </label>
                <CalendarPicker
                  value={startDate}
                  allowFuture
                  minDate={today}
                  clearable={false}
                  onChange={(d) => {
                    setStartDate(d);
                    if (leaveType === "HALF_DAY") setEndDate(d);
                    if (endDate && d > endDate) setEndDate(d);
                  }}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  End Date *
                </label>
                <CalendarPicker
                  value={endDate}
                  allowFuture
                  minDate={startDate || today}
                  disabled={leaveType === "HALF_DAY"}
                  clearable={false}
                  onChange={setEndDate}
                  className="w-full"
                />
              </div>
              <div className="flex flex-col justify-end">
                <div className={`rounded-md px-4 py-2.5 text-center border ${
                  days > 0
                    ? "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/60"
                    : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                }`}>
                  <p className="text-[11px] font-medium mb-0.5 text-slate-500 dark:text-slate-400">Duration</p>
                  <p className={`text-lg font-bold font-mono tabular-nums ${days > 0 ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {days > 0 ? `${days} day${days !== 1 ? "s" : ""}` : "—"}
                  </p>
                </div>
              </div>
            </div>

            {/* Reason */}
            <div>
              <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                Reason *
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the reason for your leave request (minimum 10 characters)…"
                rows={3}
                className="w-full p-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
              <p className={`text-[11px] font-mono tabular-nums mt-1 ${reason.length < 10 && reason.length > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400 dark:text-slate-500"}`}>
                {reason.length}/500 characters
              </p>
            </div>

            {/* Submit row */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={handleSubmit}
                disabled={isPending || !startDate || !endDate || !reason.trim() || days <= 0}
                className="flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-all cursor-pointer">
                <CalendarDays className="w-3.5 h-3.5" />
                {isPending ? "Submitting…" : "Submit Leave Request"}
              </button>
              <button onClick={() => { setShowForm(false); resetForm(); }}
                className="px-4 py-2 rounded-md text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                Cancel
              </button>
              {days > 0 && (
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {leaveType === "HALF_DAY" ? "Half day" : `${days} day${days !== 1 ? "s" : ""}`} — {leaveTypeLabel(leaveType)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Leave history table ───────────────────────────────────── */}
      <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            My Leave Requests
          </p>
          <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">{leaves.length} requests</span>
        </div>

        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {leaves.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No leave requests yet</p>
              <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">
                Click &quot;Apply for Leave&quot; to submit your first request
              </p>
            </div>
          ) : leaves.map((leave) => {
            const st = STATUS_STYLES[leave.status] ?? STATUS_STYLES.PENDING;
            return (
              <div key={`mob-${leave.id}`} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${leaveTypeColor(leave.leaveType)}`}>
                    {leaveTypeLabel(leave.leaveType)}
                  </span>
                  <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md font-semibold ${st.chip}`}>
                    {st.icon} {leave.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">From</p>
                    <p className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200 mt-0.5">{formatDate(leave.startDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">To</p>
                    <p className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200 mt-0.5">{formatDate(leave.endDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Days</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">{leave.totalDays} day{leave.totalDays !== 1 ? "s" : ""}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Reviewed By</p>
                    <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                      {leave.reviewedBy ? leave.reviewedBy.name : "—"}
                    </p>
                  </div>
                </div>

                {leave.reason && (
                  <div className="text-xs">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Reason</p>
                    <p className="text-slate-700 dark:text-slate-300 mt-0.5 break-words">{leave.reason}</p>
                  </div>
                )}

                {leave.status === "REJECTED" && leave.reviewNote && (
                  <div className="text-xs px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 font-medium">
                    Rejection note: {leave.reviewNote}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => setViewLeave(leave)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> Details
                  </button>
                  {leave.status === "PENDING" && (
                    <button
                      onClick={() => setCancelId(leave.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table (>= 768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Type</th>
                <th>From</th>
                <th>To</th>
                <th>Days</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Reviewed By</th>
                <th className="text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {leaves.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center">
                    <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No leave requests yet</p>
                    <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">
                      Click &quot;Apply for Leave&quot; to submit your first request
                    </p>
                  </td>
                </tr>
              ) : leaves.map((leave) => {
                const st = STATUS_STYLES[leave.status] ?? STATUS_STYLES.PENDING;
                return (
                  <tr key={leave.id}>
                    <td>
                      <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${leaveTypeColor(leave.leaveType)}`}>
                        {leaveTypeLabel(leave.leaveType)}
                      </span>
                    </td>
                    <td className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatDate(leave.startDate)}</td>
                    <td className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatDate(leave.endDate)}</td>
                    <td>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {leave.totalDays}
                      </span>
                    </td>
                    <td style={{ maxWidth: 200 }}>
                      <p className="text-xs truncate text-slate-600 dark:text-slate-300">{leave.reason}</p>
                    </td>
                    <td>
                      <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md font-semibold ${st.chip}`}>
                        {st.icon} {leave.status}
                      </span>
                      {leave.status === "REJECTED" && leave.reviewNote && (
                        <p className="text-[11px] mt-0.5 font-medium text-rose-600 dark:text-rose-400">
                          {leave.reviewNote}
                        </p>
                      )}
                    </td>
                    <td className="text-xs text-slate-600 dark:text-slate-300">
                      {leave.reviewedBy ? (
                        <div>
                          <p>{leave.reviewedBy.name}</p>
                          {leave.reviewedAt && (
                            <p className="font-mono tabular-nums text-slate-400 dark:text-slate-500">{formatDate(leave.reviewedAt)}</p>
                          )}
                        </div>
                      ) : <span className="text-slate-400 dark:text-slate-500">—</span>}
                    </td>
                    <td>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setViewLeave(leave)}
                          title="View details"
                          className="btn-action"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        {leave.status === "PENDING" && (
                          <button
                            onClick={() => setCancelId(leave.id)}
                            title="Cancel request"
                            className="btn-action btn-action-danger"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── View detail modal ─────────────────────────────────────── */}
      <Modal open={!!viewLeave} onClose={() => setViewLeave(null)} title="Leave Request Details" size="md">
        {viewLeave && (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className={`text-[11px] px-2.5 py-0.5 rounded-md font-semibold ${leaveTypeColor(viewLeave.leaveType)}`}>
                  {leaveTypeLabel(viewLeave.leaveType)}
                </span>
                <p className="text-xs font-mono tabular-nums mt-2 text-slate-500 dark:text-slate-400">
                  Applied on {formatDate(viewLeave.createdAt)}
                </p>
              </div>
              <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md font-semibold ${STATUS_STYLES[viewLeave.status]?.chip ?? ""}`}>
                {STATUS_STYLES[viewLeave.status]?.icon} {viewLeave.status}
              </span>
            </div>

            <div className="rounded-md divide-y divide-slate-200 dark:divide-slate-800 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              {[
                ["Start Date",  formatDate(viewLeave.startDate)],
                ["End Date",    formatDate(viewLeave.endDate)],
                ["Duration",    `${viewLeave.totalDays} day${viewLeave.totalDays !== 1 ? "s" : ""}`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{value}</span>
                </div>
              ))}
            </div>

            <div>
              <p className="text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-300">Reason</p>
              <div className="px-4 py-3 rounded-md text-xs bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 leading-relaxed">
                {viewLeave.reason}
              </div>
            </div>

            {viewLeave.reviewedBy && (
              <div className={`px-4 py-3 rounded-md text-xs space-y-1.5 border ${
                viewLeave.status === "APPROVED"
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60"
                  : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60"
              }`}>
                <p className={`font-semibold ${viewLeave.status === "APPROVED" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                  {viewLeave.status === "APPROVED" ? "✓ Approved" : "✗ Rejected"} by {viewLeave.reviewedBy.name}
                </p>
                {viewLeave.reviewNote && (
                  <p className="text-slate-600 dark:text-slate-300">{viewLeave.reviewNote}</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Cancel confirm modal ──────────────────────────────────── */}
      <Modal open={!!cancelId} onClose={() => setCancelId(null)} title="Cancel Leave Request" size="sm">
        <div className="space-y-4">
          <div className="flex items-start gap-3 px-4 py-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <p className="text-xs text-rose-700 dark:text-rose-300">
              Are you sure you want to cancel this leave request? This action cannot be undone.
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setCancelId(null)}
              className="flex-1 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer">
              Keep it
            </button>
            <button
              onClick={() => cancelId && handleCancel(cancelId)}
              disabled={isPending}
              className="btn btn-danger flex-1 justify-center">
              {isPending ? "Cancelling…" : "Yes, Cancel"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
