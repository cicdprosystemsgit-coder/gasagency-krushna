"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { reviewLeave, bulkReviewLeaves } from "@/app/actions/leave";
import { formatDate, ROLE_LABELS } from "@/lib/utils";
import {
  CheckCircle2, XCircle, Eye, CalendarDays, Clock,
  AlertTriangle, Users, Search, Filter,
  CalendarRange, ChevronDown, UserCheck,
} from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { Modal } from "@/components/ui/Modal";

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
  reviewedAt: Date | string | null;
  createdAt: Date | string;
  employee: { id: string; name: string; role: string };
  reviewedBy: { name: string } | null;
}

export interface EmployeeEntry {
  id: string;
  name: string;
  role: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const LEAVE_TYPES = [
  { value: "CASUAL", label: "Casual Leave", color: "bg-blue-100 text-blue-700" },
  { value: "SICK", label: "Sick Leave", color: "bg-red-100 text-red-700" },
  { value: "EARNED", label: "Earned Leave", color: "bg-green-100 text-green-700" },
  { value: "HALF_DAY", label: "Half Day", color: "bg-purple-100 text-purple-700" },
  { value: "EMERGENCY", label: "Emergency Leave", color: "bg-orange-100 text-orange-700" },
  { value: "MATERNITY", label: "Maternity Leave", color: "bg-pink-100 text-pink-700" },
  { value: "PATERNITY", label: "Paternity Leave", color: "bg-indigo-100 text-indigo-700" },
  { value: "UNPAID", label: "Unpaid Leave", color: "bg-slate-100 text-slate-700" },
];

const STATUS_TABS = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;

const STATUS_STYLES: Record<string, { chip: string; icon: React.ReactNode }> = {
  PENDING: { chip: "bg-amber-100 text-amber-700", icon: <Clock className="w-3 h-3" /> },
  APPROVED: { chip: "bg-green-100 text-green-700", icon: <CheckCircle2 className="w-3 h-3" /> },
  REJECTED: { chip: "bg-red-100 text-red-700", icon: <XCircle className="w-3 h-3" /> },
};

function leaveTypeLabel(type: string) {
  return LEAVE_TYPES.find((t) => t.value === type)?.label ?? type;
}
function leaveTypeColor(type: string) {
  return LEAVE_TYPES.find((t) => t.value === type)?.color ?? "bg-slate-100 text-slate-700";
}

// ─── Main component ───────────────────────────────────────────────────────────

export function LeaveAdminClient({
  initialLeaves,
  employees,
  role,
}: {
  initialLeaves: LeaveRecord[];
  employees: EmployeeEntry[];
  role: string;
}) {
  const [leaves, setLeaves] = useState<LeaveRecord[]>(initialLeaves);
  const [activeTab, setActiveTab] = useState<"requests" | "summary" | "today">("requests");
  const { filterTabs, resolveActive, noTabsPermitted } = useTabAccess("leaves");
  const LEAVE_TABS = ["requests", "summary", "today"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, LEAVE_TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);
  const [isPending, startTransition] = useTransition();

  // Filters
  const [statusFilter, setStatusFilter] = useState<typeof STATUS_TABS[number]>("PENDING");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [empFilter, setEmpFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Modals
  const [viewLeave, setViewLeave] = useState<LeaveRecord | null>(null);
  const [rejectLeave, setRejectLeave] = useState<LeaveRecord | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  // Bulk select
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<"" | "APPROVE" | "REJECT">("");
  const [bulkNote, setBulkNote] = useState("");
  const [showBulkModal, setShowBulkModal] = useState(false);

  // Stats
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const todayStr = now.toISOString().split("T")[0];

  const totalPending = leaves.filter((l) => l.status === "PENDING").length;
  const approvedMonth = leaves.filter((l) => l.status === "APPROVED" && new Date(l.createdAt) >= monthStart).length;
  const rejectedMonth = leaves.filter((l) => l.status === "REJECTED" && new Date(l.createdAt) >= monthStart).length;
  const onLeaveToday = leaves.filter((l) => {
    if (l.status !== "APPROVED") return false;
    const s = new Date(l.startDate);
    const e = new Date(l.endDate);
    const t = new Date(todayStr);
    return s <= t && t <= e;
  }).length;

  // Filtered list
  const filtered = useMemo(() => {
    return leaves.filter((l) => {
      if (statusFilter !== "ALL" && l.status !== statusFilter) return false;
      if (typeFilter !== "ALL" && l.leaveType !== typeFilter) return false;
      if (empFilter !== "ALL" && l.employee.id !== empFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!l.employee.name.toLowerCase().includes(q) && !l.reason.toLowerCase().includes(q)) return false;
      }
      if (dateFrom && new Date(l.startDate) < new Date(dateFrom)) return false;
      if (dateTo && new Date(l.endDate) > new Date(dateTo)) return false;
      return true;
    });
  }, [leaves, statusFilter, typeFilter, empFilter, searchQuery, dateFrom, dateTo]);

  // Employee summary
  const employeeSummary = useMemo(() => {
    const map: Record<string, { name: string; role: string; pending: number; approved: number; rejected: number; totalDays: number }> = {};
    for (const l of leaves) {
      if (!map[l.employee.id]) {
        map[l.employee.id] = { name: l.employee.name, role: l.employee.role, pending: 0, approved: 0, rejected: 0, totalDays: 0 };
      }
      const e = map[l.employee.id];
      if (l.status === "PENDING") e.pending++;
      if (l.status === "APPROVED") { e.approved++; e.totalDays += l.totalDays; }
      if (l.status === "REJECTED") e.rejected++;
    }
    return Object.entries(map).map(([id, v]) => ({ id, ...v }));
  }, [leaves]);

  // Today on leave
  const onLeaveTodayList = useMemo(() => {
    const t = new Date(todayStr);
    return leaves.filter((l) => {
      if (l.status !== "APPROVED") return false;
      return new Date(l.startDate) <= t && t <= new Date(l.endDate);
    });
  }, [leaves, todayStr]);

  function doApprove(id: string) {
    startTransition(async () => {
      const result = await reviewLeave(id, "APPROVED");
      if ("error" in result) return;
      if (result.leave) {
        setLeaves((prev) => prev.map((l) => l.id === id ? { ...l, ...result.leave } as LeaveRecord : l));
      }
    });
  }

  function doReject() {
    if (!rejectLeave) return;
    if (!rejectNote.trim()) return;
    startTransition(async () => {
      const result = await reviewLeave(rejectLeave.id, "REJECTED", rejectNote.trim());
      if ("error" in result) return;
      if (result.leave) {
        setLeaves((prev) => prev.map((l) => l.id === rejectLeave.id ? { ...l, ...result.leave } as LeaveRecord : l));
        setRejectLeave(null);
        setRejectNote("");
      }
    });
  }

  function doBulkAction() {
    if (selected.size === 0) return;
    const action = bulkAction === "APPROVE" ? "APPROVED" : "REJECTED";
    startTransition(async () => {
      const result = await bulkReviewLeaves(Array.from(selected), action, bulkNote.trim() || undefined);
      if ("error" in result) return;
      setLeaves((prev) => prev.map((l) =>
        selected.has(l.id) && l.status === "PENDING"
          ? { ...l, status: action, reviewNote: bulkNote.trim() || null }
          : l
      ));
      setSelected(new Set());
      setBulkAction("");
      setBulkNote("");
      setShowBulkModal(false);
    });
  }

  const pendingFiltered = filtered.filter((l) => l.status === "PENDING");

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* ── Page header ──────────────────────────────────────────── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5 flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            Leave Management
          </h1>
          <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
            Review, approve and manage all employee leave requests
          </p>
        </div>
      </div>

      {/* ── Stats strip ──────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Pending Requests", val: totalPending, accent: "#D97706", valCls: "text-amber-600 dark:text-amber-400",
            icon: <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          },
          {
            label: "Approved This Month", val: approvedMonth, accent: "#10B981", valCls: "text-emerald-600 dark:text-emerald-400",
            icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          },
          {
            label: "Rejected This Month", val: rejectedMonth, accent: "#E11D48", valCls: "text-rose-600 dark:text-rose-400",
            icon: <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          },
          {
            label: "On Leave Today", val: onLeaveToday, accent: "#7C3AED", valCls: "text-violet-600 dark:text-violet-400",
            icon: <Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          },
        ].map(({ label, val, accent, valCls, icon }) => (
          <div key={label} className="rounded-lg px-4 py-3.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: accent }}>
            <div className="flex items-center gap-2 mb-2">
              {icon}
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
            </div>
            <p className={`text-2xl font-bold font-mono tabular-nums leading-none ${valCls}`}>{val}</p>
          </div>
        ))}
      </div>

      {/* ── Tab bar ──────────────────────────────────────────────── */}
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Leave Management" />
      ) : (
        <div className="inline-flex flex-wrap gap-0.5 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md w-fit">
          {filterTabs([
            { key: "requests", label: "Leave Requests", badge: totalPending },
            { key: "summary", label: "Employee Summary", badge: 0 },
            { key: "today", label: "On Leave Today", badge: onLeaveToday },
          ]).map(({ key, label, badge }) => (
            <button key={key}
              onClick={() => setActiveTab(key as typeof activeTab)}
              className={`relative px-3.5 py-1.5 rounded text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${effectiveTab === key
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}>
              {label}
              {badge > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center px-1.5 py-0.5 bg-rose-500 text-white text-[10px] font-mono tabular-nums font-bold rounded-full leading-none">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* ═══ Tab: Leave Requests ════════════════════════════════════ */}
      {!noTabsPermitted && effectiveTab === "requests" && (
        <div className="space-y-4">
          {/* Pending action banner */}
          {totalPending > 0 && statusFilter === "PENDING" && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-xs text-amber-900 dark:text-amber-200">
                <strong className="font-mono tabular-nums">{totalPending}</strong> pending leave request{totalPending > 1 ? "s" : ""} await your review.
                Employees are notified once you approve or reject.
              </p>
            </div>
          )}

          {/* Filter bar */}
          <div className="rounded-lg p-4 space-y-3 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Status pills */}
              <div className="inline-flex flex-wrap items-center gap-1">
                {STATUS_TABS.map((s) => {
                  const count = s === "ALL" ? leaves.length : leaves.filter((l) => l.status === s).length;
                  return (
                    <button key={s} onClick={() => setStatusFilter(s)}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer border ${statusFilter === s
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}>
                      {s === "PENDING" && <Clock className="w-3 h-3" />}
                      {s === "APPROVED" && <CheckCircle2 className="w-3 h-3" />}
                      {s === "REJECTED" && <XCircle className="w-3 h-3" />}
                      {s.charAt(0) + s.slice(1).toLowerCase()}
                      <span className="opacity-70 font-mono tabular-nums">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {/* Search */}
              <div className="relative col-span-2 md:col-span-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <input
                  type="text" value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search employee or reason…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
              </div>

              {/* Leave type */}
              <div className="relative">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs appearance-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
                  <option value="ALL">All Types</option>
                  {LEAVE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none text-slate-400 dark:text-slate-500" />
              </div>

              {/* Employee */}
              <div className="relative">
                <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <select value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs appearance-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
                  <option value="ALL">All Employees</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none text-slate-400 dark:text-slate-500" />
              </div>

              {/* Date from/to */}
              <div className="flex items-center">
                <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} allowFuture onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} />
              </div>
            </div>

            {/* Clear filters */}
            {(searchQuery || typeFilter !== "ALL" || empFilter !== "ALL" || dateFrom || dateTo) && (
              <button
                onClick={() => { setSearchQuery(""); setTypeFilter("ALL"); setEmpFilter("ALL"); setDateFrom(""); setDateTo(""); }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                Clear all filters
              </button>
            )}
          </div>

          {/* Bulk action bar (appears when items selected) */}
          {selected.size > 0 && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60">
              <span className="text-xs font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-300">
                {selected.size} selected
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  onClick={() => { setBulkAction("APPROVE"); setShowBulkModal(true); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve All
                </button>
                <button
                  onClick={() => { setBulkAction("REJECT"); setShowBulkModal(true); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">
                  <XCircle className="w-3.5 h-3.5" /> Reject All
                </button>
                <button onClick={() => setSelected(new Set())}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer">
                  Deselect
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Leave Requests
              </p>
              <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">{filtered.length} requests</span>
            </div>

            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <div className="py-12 px-4 text-center">
                  <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No leave requests found</p>
                  <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">
                    Try adjusting your filters
                  </p>
                </div>
              ) : filtered.map((leave) => {
                const st = STATUS_STYLES[leave.status] ?? STATUS_STYLES.PENDING;
                const isPendingRow = leave.status === "PENDING";
                return (
                  <div
                    key={`mob-${leave.id}`}
                    className={`p-3.5 space-y-2.5 ${isPendingRow && selected.has(leave.id) ? "bg-blue-50/60 dark:bg-blue-950/20" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {statusFilter === "PENDING" && isPendingRow && (
                          <input
                            type="checkbox"
                            className="w-4 h-4 shrink-0 accent-blue-600"
                            checked={selected.has(leave.id)}
                            onChange={(e) => {
                              const next = new Set(selected);
                              if (e.target.checked) next.add(leave.id);
                              else next.delete(leave.id);
                              setSelected(next);
                            }}
                          />
                        )}
                        <div className="w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold text-white bg-violet-600 shrink-0">
                          {leave.employee.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{leave.employee.name}</p>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[leave.employee.role] ?? leave.employee.role}</p>
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md font-semibold shrink-0 ${st.chip}`}>
                        {st.icon} {leave.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Leave Type</p>
                        <div className="mt-0.5">
                          <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${leaveTypeColor(leave.leaveType)}`}>
                            {leaveTypeLabel(leave.leaveType)}
                          </span>
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Duration</p>
                        <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{leave.totalDays} day{leave.totalDays !== 1 ? "s" : ""}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">From</p>
                        <p className="font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-0.5">{formatDate(leave.startDate)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">To</p>
                        <p className="font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-0.5">{formatDate(leave.endDate)}</p>
                      </div>
                    </div>

                    {leave.reason && (
                      <div className="text-xs">
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Reason</p>
                        <p className="text-slate-700 dark:text-slate-300 mt-0.5 break-words">{leave.reason}</p>
                      </div>
                    )}

                    {leave.reviewedBy && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        Reviewed by: <span className="text-slate-700 dark:text-slate-300 font-medium">{leave.reviewedBy.name}</span>
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        onClick={() => setViewLeave(leave)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                      {isPendingRow && (
                        <>
                          <button
                            onClick={() => { setRejectLeave(leave); setRejectNote(""); }}
                            disabled={isPending}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                          <button
                            onClick={() => doApprove(leave.id)}
                            disabled={isPending}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                        </>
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
                    {statusFilter === "PENDING" && (
                      <th style={{ width: 36 }}>
                        <input type="checkbox"
                          checked={pendingFiltered.length > 0 && pendingFiltered.every((l) => selected.has(l.id))}
                          onChange={(e) => {
                            if (e.target.checked) setSelected(new Set(pendingFiltered.map((l) => l.id)));
                            else setSelected(new Set());
                          }} />
                      </th>
                    )}
                    <th>Employee</th>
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
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={statusFilter === "PENDING" ? 10 : 9} className="py-14 text-center">
                        <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No leave requests found</p>
                        <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">
                          Try adjusting your filters
                        </p>
                      </td>
                    </tr>
                  ) : filtered.map((leave) => {
                    const st = STATUS_STYLES[leave.status] ?? STATUS_STYLES.PENDING;
                    const isPendingRow = leave.status === "PENDING";
                    return (
                      <tr key={leave.id} className={isPendingRow && selected.has(leave.id) ? "bg-blue-50/70 dark:bg-blue-950/20" : ""}>
                        {statusFilter === "PENDING" && (
                          <td>
                            {isPendingRow && (
                              <input type="checkbox"
                                checked={selected.has(leave.id)}
                                onChange={(e) => {
                                  const next = new Set(selected);
                                  if (e.target.checked) next.add(leave.id);
                                  else next.delete(leave.id);
                                  setSelected(next);
                                }} />
                            )}
                          </td>
                        )}
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-bold text-white bg-violet-600 shrink-0">
                              {leave.employee.name.charAt(0)}
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{leave.employee.name}</p>
                              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                {ROLE_LABELS[leave.employee.role] ?? leave.employee.role}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${leaveTypeColor(leave.leaveType)}`}>
                            {leaveTypeLabel(leave.leaveType)}
                          </span>
                        </td>
                        <td className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatDate(leave.startDate)}</td>
                        <td className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatDate(leave.endDate)}</td>
                        <td>
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{leave.totalDays}</span>
                        </td>
                        <td style={{ maxWidth: 180 }}>
                          <p className="text-xs truncate text-slate-600 dark:text-slate-300">{leave.reason}</p>
                        </td>
                        <td>
                          <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md font-semibold ${st.chip}`}>
                            {st.icon} {leave.status}
                          </span>
                        </td>
                        <td className="text-xs text-slate-600 dark:text-slate-300">
                          {leave.reviewedBy
                            ? <span>{leave.reviewedBy.name}</span>
                            : <span className="text-slate-400 dark:text-slate-500">—</span>}
                        </td>
                        <td>
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setViewLeave(leave)}
                              title="View"
                              className="btn-action"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {isPendingRow && (
                              <>
                                <button
                                  onClick={() => doApprove(leave.id)}
                                  disabled={isPending}
                                  title="Approve"
                                  className="btn-action btn-action-success"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => { setRejectLeave(leave); setRejectNote(""); }}
                                  disabled={isPending}
                                  title="Reject"
                                  className="btn-action btn-action-danger"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              </>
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
        </div>
      )}

      {/* ═══ Tab: Employee Summary ════════════════════════════════== */}
      {!noTabsPermitted && effectiveTab === "summary" && (
        <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Employee Leave Summary</p>
            <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">{employeeSummary.length} employees</span>
          </div>
          {employeeSummary.length === 0 ? (
            <div className="py-14 text-center">
              <Users className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs text-slate-400 dark:text-slate-500">No leave data yet</p>
            </div>
          ) : (
            <>
              {/* Mobile Vertical Cards (< 768px) */}
              <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                {[...employeeSummary]
                  .sort((a, b) => b.totalDays - a.totalDays)
                  .map((emp) => (
                    <div key={`mob-sum-${emp.id}`} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold text-white bg-blue-600 shrink-0">
                            {emp.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{emp.name}</p>
                            <p className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[emp.role] ?? emp.role}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white">{emp.totalDays}</span>
                          <span className="text-[11px] ml-1 text-slate-400 dark:text-slate-500">days</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center text-xs pt-1 font-mono tabular-nums">
                        <div className="rounded-md py-1.5 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
                          <p className="text-[10px] font-sans opacity-80">Pending</p>
                          <p className="font-bold">{emp.pending}</p>
                        </div>
                        <div className="rounded-md py-1.5 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                          <p className="text-[10px] font-sans opacity-80">Approved</p>
                          <p className="font-bold">{emp.approved}</p>
                        </div>
                        <div className="rounded-md py-1.5 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50">
                          <p className="text-[10px] font-sans opacity-80">Rejected</p>
                          <p className="font-bold">{emp.rejected}</p>
                        </div>
                      </div>
                      <div className="flex justify-end pt-1">
                        <button
                          onClick={() => {
                            setEmpFilter(emp.id);
                            setStatusFilter("ALL");
                            setActiveTab("requests");
                          }}
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          View all requests →
                        </button>
                      </div>
                    </div>
                  ))}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Role</th>
                      <th className="text-center">Pending</th>
                      <th className="text-center">Approved</th>
                      <th className="text-center">Rejected</th>
                      <th className="text-right">Total Days Taken</th>
                      <th className="text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employeeSummary
                      .sort((a, b) => b.totalDays - a.totalDays)
                      .map((emp) => (
                        <tr key={emp.id}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-bold text-white bg-blue-600 shrink-0">
                                {emp.name.charAt(0)}
                              </div>
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{emp.name}</span>
                            </div>
                          </td>
                          <td className="text-xs text-slate-500 dark:text-slate-400">
                            {ROLE_LABELS[emp.role] ?? emp.role}
                          </td>
                          <td className="text-center font-mono tabular-nums">
                            {emp.pending > 0
                              ? <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">{emp.pending}</span>
                              : <span className="text-slate-400 dark:text-slate-500">—</span>}
                          </td>
                          <td className="text-center font-mono tabular-nums">
                            {emp.approved > 0
                              ? <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">{emp.approved}</span>
                              : <span className="text-slate-400 dark:text-slate-500">—</span>}
                          </td>
                          <td className="text-center font-mono tabular-nums">
                            {emp.rejected > 0
                              ? <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">{emp.rejected}</span>
                              : <span className="text-slate-400 dark:text-slate-500">—</span>}
                          </td>
                          <td className="text-right">
                            <span className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white">{emp.totalDays}</span>
                            <span className="text-[11px] ml-1 text-slate-400 dark:text-slate-500">days</span>
                          </td>
                          <td className="text-center">
                            <button
                              onClick={() => {
                                setEmpFilter(emp.id);
                                setStatusFilter("ALL");
                                setActiveTab("requests");
                              }}
                              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                              View all →
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ═══ Tab: On Leave Today ══════════════════════════════════ */}
      {!noTabsPermitted && effectiveTab === "today" && (
        <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Employees on Leave Today
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
              {formatDate(new Date())}
            </span>
          </div>
          {onLeaveTodayList.length === 0 ? (
            <div className="py-14 text-center">
              <CalendarRange className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No employees on leave today</p>
              <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">All staff are present</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {onLeaveTodayList.map((l) => (
                <div key={l.id} className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-md flex items-center justify-center text-xs font-bold text-white bg-violet-600 shrink-0">
                      {l.employee.name.charAt(0)}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{l.employee.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ROLE_LABELS[l.employee.role] ?? l.employee.role}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${leaveTypeColor(l.leaveType)}`}>
                      {leaveTypeLabel(l.leaveType)}
                    </span>
                    <p className="text-[11px] font-mono tabular-nums mt-1 text-slate-500 dark:text-slate-400">
                      {formatDate(l.startDate)} – {formatDate(l.endDate)} · {l.totalDays} day{l.totalDays !== 1 ? "s" : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ═══ Modals ══════════════════════════════════════════════════ */}

      {/* View modal */}
      <Modal open={!!viewLeave} onClose={() => setViewLeave(null)} title="Leave Request Details" size="md">
        {viewLeave && (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md flex items-center justify-center text-sm font-bold text-white bg-violet-600 shrink-0">
                  {viewLeave.employee.name.charAt(0)}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{viewLeave.employee.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {ROLE_LABELS[viewLeave.employee.role] ?? viewLeave.employee.role}
                  </p>
                </div>
              </div>
              <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md font-semibold ${STATUS_STYLES[viewLeave.status]?.chip ?? ""}`}>
                {STATUS_STYLES[viewLeave.status]?.icon} {viewLeave.status}
              </span>
            </div>

            <div className="rounded-md divide-y divide-slate-200 dark:divide-slate-800 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              {[
                ["Leave Type", <span key="lt" className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${leaveTypeColor(viewLeave.leaveType)}`}>{leaveTypeLabel(viewLeave.leaveType)}</span>],
                ["Start Date", formatDate(viewLeave.startDate)],
                ["End Date", formatDate(viewLeave.endDate)],
                ["Duration", `${viewLeave.totalDays} day${viewLeave.totalDays !== 1 ? "s" : ""}`],
                ["Applied On", formatDate(viewLeave.createdAt)],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2.5 text-xs">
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
              <div className={`px-4 py-3 rounded-md text-xs space-y-1 border ${viewLeave.status === "APPROVED"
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

            {viewLeave.status === "PENDING" && (
              <div className="flex gap-2 pt-1">
                <button onClick={() => { doApprove(viewLeave.id); setViewLeave(null); }}
                  className="flex-1 inline-flex items-center justify-center py-2 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Approve
                </button>
                <button onClick={() => { setRejectLeave(viewLeave); setViewLeave(null); setRejectNote(""); }}
                  className="flex-1 inline-flex items-center justify-center py-2 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">
                  <XCircle className="w-3.5 h-3.5 mr-1.5" /> Reject
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject modal */}
      <Modal open={!!rejectLeave} onClose={() => { setRejectLeave(null); setRejectNote(""); }} title="Reject Leave Request" size="sm">
        {rejectLeave && (
          <div className="space-y-4">
            <div className="rounded-md p-3.5 text-xs space-y-1.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Employee</span>
                <span className="font-semibold text-slate-900 dark:text-white">{rejectLeave.employee.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Leave Type</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{leaveTypeLabel(rejectLeave.leaveType)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Duration</span>
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">{rejectLeave.totalDays} day{rejectLeave.totalDays !== 1 ? "s" : ""}</span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5 text-slate-900 dark:text-white">
                Reason for Rejection *
              </label>
              <textarea
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Explain why this leave is being rejected…"
                rows={3}
                className="w-full p-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs resize-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setRejectLeave(null); setRejectNote(""); }}
                className="flex-1 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
              <button onClick={doReject} disabled={isPending || !rejectNote.trim()}
                className="flex-1 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer">
                {isPending ? "Rejecting…" : "Confirm Reject"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk action modal */}
      <Modal open={showBulkModal} onClose={() => setShowBulkModal(false)} title={`Bulk ${bulkAction === "APPROVE" ? "Approve" : "Reject"}`} size="sm">
        <div className="space-y-4">
          <div className={`px-4 py-3 rounded-md text-xs border ${bulkAction === "APPROVE"
            ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300"
            : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300"
            }`}>
            <p>
              You are about to <strong>{bulkAction === "APPROVE" ? "approve" : "reject"}</strong> <span className="font-mono tabular-nums">{selected.size}</span> leave request{selected.size !== 1 ? "s" : ""}.
            </p>
          </div>
          {bulkAction === "REJECT" && (
            <div>
              <label className="block text-xs font-semibold mb-1.5 text-slate-900 dark:text-white">
                Reason for Rejection *
              </label>
              <textarea
                value={bulkNote}
                onChange={(e) => setBulkNote(e.target.value)}
                placeholder="Common reason for rejecting these requests…"
                rows={3}
                className="w-full p-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs resize-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={() => setShowBulkModal(false)}
              className="flex-1 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
            <button
              onClick={doBulkAction}
              disabled={isPending || (bulkAction === "REJECT" && !bulkNote.trim())}
              className={`flex-1 py-2 rounded-md text-white text-xs font-semibold disabled:opacity-50 cursor-pointer ${bulkAction === "APPROVE" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                }`}>
              {isPending ? "Processing…" : `Confirm ${bulkAction === "APPROVE" ? "Approve" : "Reject"}`}
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
}
