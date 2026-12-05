"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatCurrency, formatDate, formatDateTime, ROLE_LABELS } from "@/lib/utils";
import {
  CheckCircle2, XCircle, RotateCcw, Eye, BookOpen,
  Wallet, ShieldCheck, Clock, Send, CalendarDays, AlertTriangle,
} from "lucide-react";
import { approveOrRejectSummary } from "@/app/actions/approvals";
import { reviewGodownDayEndReport } from "@/app/actions/godown-day-end";
import type { GodownDayEndReportDTO } from "@/lib/godown-day-end-types";
import { exportGodownDayEndPDF, exportGodownDayEndExcel } from "@/lib/exports/godown-day-end-export";
import { reviewCashierVerificationReport } from "@/app/actions/cashier-verification";
import type { CashierVerificationReportDTO } from "@/lib/cashier-verification-types";
import { exportCashierReportPDF, exportCashierReportExcel } from "@/lib/exports/cashier-verification-export";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { ExportActions } from "@/components/ui/ExportActions";
import { approveSalaryRequest, rejectSalaryRequest, managerApproveSalaryRequest, managerRejectSalaryRequest } from "@/app/actions/salary-requests";
import { reviewLeave } from "@/app/actions/leave";
import { adminReviewEmployeeExpense, managerReviewEmployeeExpense } from "@/app/actions/expenses";
import { reviewDeliveryCountRequest, bulkReviewDeliveryCountRequests } from "@/app/actions/delivery-count-requests";
import { toast } from "sonner";
import { Receipt, Truck, Fuel } from "lucide-react";
import { getPhotoDisplayUrl, getPhotoFullResUrl } from "@/lib/photo-utils";
import { PhotoPreviewModal } from "@/components/ui/PhotoPreviewModal";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DeliveryCountRequestItem {
  id: string;
  date: Date | string;
  items: Array<{ productId: string; productName: string; requestedQty: number }>;
  totalRequested: number;
  notes: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "FULFILLED";
  reviewNote: string | null;
  reviewedAt: Date | string | null;
  reviewedBy: { name: string } | null;
  requestedBy: { id: string; name: string; phone?: string | null };
  fulfilledBy: { name: string } | null;
  fulfilledItems: Array<{ productId: string; productName: string; loadedQty: number }> | null;
  totalLoaded: number | null;
  fuelLitres: number | null;
  fuelAmount: number | null;
  fuelType: string | null;
  fulfilledAt: Date | string | null;
  godownNotes: string | null;
  tripNumber?: number;
  isDirectFill?: boolean;
  tripLogId?: string | null;
  createdAt: Date | string;
}

interface EmployeeExpenseItem {
  id: string;
  expenseDate: Date | string;
  categoryLabel: string;
  amount: number;
  receiptUrl?: string | null;
  receiptPublicId?: string | null;
  note?: string | null;
  status: "PENDING" | "MANAGER_APPROVED" | "APPROVED" | "REJECTED";
  managerNote?: string | null;
  adminNote?: string | null;
  createdAt: Date | string;
  submittedBy?: { name: string; email: string; role: string };
  manager?: { name: string } | null;
  admin?: { name: string } | null;
}

interface Summary {
  id: string;
  date: Date | string;
  status: string;
  managerNote: string | null;
  managerApprovedAt: Date | string | null;
  adminApprovedAt: Date | string | null;
  summaryData: unknown;
  submittedBy: { name: string; role: string };
  approvedByManager: { name: string } | null;
  approvedByAdmin: { name: string } | null;
  createdAt: Date | string;
}

interface SalaryRequest {
  id: string;
  type: string;
  amount: number;
  month: number | null;
  year: number | null;
  status: string;
  remarks: string | null;
  reviewNote: string | null;
  managerReviewNote: string | null;
  managerReviewedAt: Date | string | null;
  requestData: Record<string, unknown>;
  employeeId: string;
  employee: { name: string; role: string };
  requestedBy: { name: string; role: string };
  reviewedBy: { name: string } | null;
  managerReviewedBy: { name: string } | null;
  createdAt: Date | string;
}

interface LeaveRequest {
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

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const SUMMARY_FILTERS = ["PENDING", "APPROVED", "REJECTED", "CORRECTION_NEEDED", "ALL"] as const;
const SALARY_FILTERS  = ["PENDING", "MANAGER_APPROVED", "APPROVED", "REJECTED", "ALL"] as const;
const LEAVE_FILTERS   = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;

const LEAVE_TYPE_META: Record<string, { label: string; color: string }> = {
  CASUAL:    { label: "Casual Leave",    color: "bg-blue-100 text-blue-700" },
  SICK:      { label: "Sick Leave",      color: "bg-red-100 text-red-700" },
  EARNED:    { label: "Earned Leave",    color: "bg-green-100 text-green-700" },
  HALF_DAY:  { label: "Half Day",        color: "bg-purple-100 text-purple-700" },
  EMERGENCY: { label: "Emergency Leave", color: "bg-orange-100 text-orange-700" },
  MATERNITY: { label: "Maternity Leave", color: "bg-pink-100 text-pink-700" },
  PATERNITY: { label: "Paternity Leave", color: "bg-indigo-100 text-indigo-700" },
  UNPAID:    { label: "Unpaid Leave",    color: "bg-slate-100 text-slate-700" },
};

const TYPE_COLORS: Record<string, string> = {
  SALARY:           "bg-blue-100 text-blue-700",
  DRAWING:          "bg-orange-100 text-orange-700",
  ADVANCE:          "bg-red-100 text-red-700",
  ADVANCE_RECOVERY: "bg-emerald-100 text-emerald-700",
  BONUS:            "bg-purple-100 text-purple-700",
};

const REQUEST_STATUS: Record<string, { label: string; chip: string }> = {
  PENDING:  { label: "⏳ Pending Manager",  chip: "bg-amber-100 text-amber-700" },
  MANAGER_APPROVED: { label: "⏳ Manager Approved", chip: "bg-blue-100 text-blue-700" },
  APPROVED: { label: "✓ Approved", chip: "bg-green-100 text-green-700" },
  REJECTED: { label: "✗ Rejected", chip: "bg-red-100 text-red-700" },
};

// ─── Component ────────────────────────────────────────────────────────────────

export function ApprovalsClient({
  initialSummaries,
  initialSalaryRequests,
  initialLeaveRequests,
  initialEmployeeExpenses = [],
  initialDeliveryRequests = [],
  initialGodownDayEnds = [],
  initialCashierReports = [],
  role,
  userId,
}: {
  initialSummaries: Summary[];
  initialSalaryRequests: SalaryRequest[];
  initialLeaveRequests: LeaveRequest[];
  initialEmployeeExpenses?: EmployeeExpenseItem[];
  initialDeliveryRequests?: DeliveryCountRequestItem[];
  initialGodownDayEnds?: GodownDayEndReportDTO[];
  initialCashierReports?: CashierVerificationReportDTO[];
  role: string;
  userId: string;
}) {
  const searchParams = useSearchParams();
  const validTabs = ["daily", "delivery", "godown-day-end", "cashier-reports", "salary", "leave", "expense"] as const;
  type ApprovalTab = (typeof validTabs)[number];
  const paramTab = searchParams.get("tab") as ApprovalTab | null;
  const resolvedParamTab: ApprovalTab | null =
    paramTab && validTabs.includes(paramTab) ? paramTab : null;

  const [activeTab, setActiveTab] = useState<ApprovalTab>(resolvedParamTab ?? "daily");
  const [prevParamTab, setPrevParamTab] = useState<ApprovalTab | null>(resolvedParamTab);

  if (resolvedParamTab !== prevParamTab) {
    setPrevParamTab(resolvedParamTab);
    if (resolvedParamTab) {
      setActiveTab(resolvedParamTab);
    }
  }

  const [summaries, setSummaries]           = useState(initialSummaries);
  const [salaryRequests, setSalaryRequests] = useState(initialSalaryRequests);
  const [leaveRequests, setLeaveRequests]   = useState(initialLeaveRequests);
  const [employeeExpenses, setEmployeeExpenses] = useState(initialEmployeeExpenses);
  const [deliveryRequests, setDeliveryRequests] = useState(initialDeliveryRequests || []);
  const [godownDayEnds, setGodownDayEnds] = useState<GodownDayEndReportDTO[]>(
    initialGodownDayEnds || []
  );
  const [cashierReports, setCashierReports] = useState<CashierVerificationReportDTO[]>(
    initialCashierReports || []
  );

  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("approvals");
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, validTabs);

  const pendingSummaries = summaries.filter((s) => s.status === "PENDING").length;
  const pendingSalary    = salaryRequests.filter((r) => r.status === "PENDING").length;
  const pendingLeave     = leaveRequests.filter((l) => l.status === "PENDING").length;
  const pendingExpense   = employeeExpenses.filter((e) =>
    role === "ADMIN" ? e.status === "MANAGER_APPROVED" || e.status === "PENDING" : e.status === "PENDING"
  ).length;
  const pendingDelivery  = deliveryRequests.filter((d) => d.status === "PENDING").length;
  const pendingGodownDayEnd = godownDayEnds.filter((g) =>
    role === "ADMIN" ? g.status === "PENDING" || g.status === "MANAGER_VERIFIED" : g.status === "PENDING"
  ).length;
  const pendingCashierReports = cashierReports.filter((r) =>
    role === "ADMIN" ? r.status === "SUBMITTED" || r.status === "MANAGER_ACKNOWLEDGED" : r.status === "SUBMITTED"
  ).length;

  return (
    <>
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Approvals Hub" />
      ) : (
      <>
      {/* Tab bar */}
      <div className="flex gap-1 mb-5 bg-slate-100 dark:bg-zinc-900 p-1 rounded-xl w-full sm:w-fit flex-wrap">
        {isTabAllowed("daily") && (
          <TabBtn
            label="Daily Summaries"
            badge={pendingSummaries}
            active={effectiveTab === "daily"}
            onClick={() => setActiveTab("daily")}
          />
        )}
        {isTabAllowed("delivery") && (
          <TabBtn
            label="Delivery Loads"
            badge={pendingDelivery}
            active={effectiveTab === "delivery"}
            onClick={() => setActiveTab("delivery")}
          />
        )}
        {isTabAllowed("godown-day-end") && (
          <TabBtn
            label="Godown Day End"
            badge={pendingGodownDayEnd}
            active={effectiveTab === "godown-day-end"}
            onClick={() => setActiveTab("godown-day-end")}
          />
        )}
        {isTabAllowed("cashier-reports") && (
          <TabBtn
            label="Cashier Reports"
            badge={pendingCashierReports}
            active={effectiveTab === "cashier-reports"}
            onClick={() => setActiveTab("cashier-reports")}
          />
        )}
        {isTabAllowed("salary") && (
          <TabBtn
            label="Salary Requests"
            badge={pendingSalary}
            active={effectiveTab === "salary"}
            onClick={() => setActiveTab("salary")}
          />
        )}
        {isTabAllowed("leave") && (
          <TabBtn
            label="Leave Requests"
            badge={pendingLeave}
            active={effectiveTab === "leave"}
            onClick={() => setActiveTab("leave")}
          />
        )}
        {isTabAllowed("expense") && (
          <TabBtn
            label="Expense Requests"
            badge={pendingExpense}
            active={effectiveTab === "expense"}
            onClick={() => setActiveTab("expense")}
          />
        )}
      </div>

      {effectiveTab === "daily" && (
        <DailySummariesSection
          summaries={summaries}
          role={role}
          userId={userId}
          onUpdate={(updated) =>
            setSummaries((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
          }
        />
      )}

      {effectiveTab === "delivery" && (
        <DeliveryCountRequestsSection
          requests={deliveryRequests}
          role={role}
          onUpdate={(updated: DeliveryCountRequestItem) =>
            setDeliveryRequests((prev: DeliveryCountRequestItem[]) =>
              prev.map((d: DeliveryCountRequestItem) => (d.id === updated.id ? updated : d))
            )
          }
        />
      )}

      {effectiveTab === "salary" && (
        <SalaryRequestsSection
          requests={salaryRequests}
          role={role}
          onUpdate={(updated) =>
            setSalaryRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
          }
        />
      )}

      {effectiveTab === "leave" && (
        <LeaveRequestsSection
          requests={leaveRequests}
          role={role}
          onUpdate={(updated) =>
            setLeaveRequests((prev) => prev.map((l) => (l.id === updated.id ? updated : l)))
          }
        />
      )}

      {effectiveTab === "expense" && (
        <EmployeeExpensesSection
          expenses={employeeExpenses}
          role={role}
          onUpdate={(updated) =>
            setEmployeeExpenses((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          }
        />
      )}

      {effectiveTab === "godown-day-end" && (
        <GodownDayEndSection
          reports={godownDayEnds}
          role={role}
          onUpdate={(updated) =>
            setGodownDayEnds((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
          }
        />
      )}

      {effectiveTab === "cashier-reports" && (
        <CashierReportsSection
          reports={cashierReports}
          role={role}
          onUpdate={(updated) =>
            setCashierReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
          }
        />
      )}
      </>
      )}
    </>
  );
}

// ─── Tab button ───────────────────────────────────────────────────────────────

function TabBtn({
  label, badge, active, onClick,
}: {
  label: string; badge: number; active: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
        active ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {label}
      {badge > 0 && (
        <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
          {badge > 9 ? "9+" : badge}
        </span>
      )}
    </button>
  );
}

// ─── Section 1: Daily Summaries ───────────────────────────────────────────────

function DailySummariesSection({
  summaries, role, userId, onUpdate,
}: {
  summaries: Summary[];
  role: string;
  userId: string;
  onUpdate: (s: Summary) => void;
}) {
  const [viewSummary, setViewSummary] = useState<Summary | null>(null);
  const [rejectNote, setRejectNote]   = useState("");
  const [rejectId, setRejectId]       = useState<string | null>(null);
  const [isPending, startTransition]  = useTransition();
  const [filter, setFilter] = useState<typeof SUMMARY_FILTERS[number]>("PENDING");

  const filtered = filter === "ALL" ? summaries : summaries.filter((s) => s.status === filter);

  function doAction(id: string, action: string, note?: string) {
    startTransition(async () => {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("action", action);
      fd.append("userId", userId);
      if (note) fd.append("note", note);
      const result = await approveOrRejectSummary(fd);
      if (result.success) {
        const target = summaries.find((s) => s.id === id);
        if (target) {
          onUpdate({
            ...target,
            status: action === "REJECT" ? "REJECTED" : action === "CORRECTION_NEEDED" ? "CORRECTION_NEEDED" : "APPROVED",
            managerNote: note ?? target.managerNote,
            managerApprovedAt: action === "MANAGER_APPROVE" ? new Date().toISOString() : target.managerApprovedAt,
            adminApprovedAt:   action === "ADMIN_APPROVE"   ? new Date().toISOString() : target.adminApprovedAt,
          });
        }
      }
    });
  }

  return (
    <>
      {/* Filter bar */}
      <div className="flex items-center gap-1.5 mb-4 flex-wrap">
        {SUMMARY_FILTERS.map((f) => {
          const count = f === "ALL" ? summaries.length : summaries.filter((s) => s.status === f).length;
          return (
            <button key={f} onClick={() => setFilter(f)} className="btn text-[12px]"
              style={filter === f
                ? { background: "#2563EB", color: "#fff", border: "1px solid #2563EB" }
                : { background: "#fff", color: "#52525B", border: "1px solid #E4E4E7" }}>
              {f.replace("_", " ")}
              <span className="ml-1.5 text-[10px] opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="rounded-lg overflow-hidden" style={{ background: "#fff", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <BookOpen className="w-8 h-8 mx-auto mb-2 text-zinc-300 dark:text-zinc-600" />
              <p className="text-[13px] text-zinc-400 dark:text-zinc-500">
                No {filter === "ALL" ? "" : filter.toLowerCase().replace(/_/g, " ")} submissions
              </p>
            </div>
          ) : filtered.map((s) => (
            <div key={`mob-sum-${s.id}`} className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ background: "#2563EB" }}>
                    {s.submittedBy.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">{s.submittedBy.name}</p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500">{ROLE_LABELS[s.submittedBy.role] ?? s.submittedBy.role}</p>
                  </div>
                </div>
                <StatusBadge status={s.status} />
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Submitted</p>
                  <p className="text-zinc-700 dark:text-zinc-300 mt-0.5">{formatDateTime(s.createdAt)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Approvals</p>
                  <p className="text-zinc-700 dark:text-zinc-300 mt-0.5">
                    {s.approvedByAdmin ? `Admin: ${s.approvedByAdmin.name}` : s.approvedByManager ? `Mgr: ${s.approvedByManager.name}` : "Pending"}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 flex-wrap">
                <button onClick={() => setViewSummary(s)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200">
                  <Eye className="w-3.5 h-3.5" /> View
                </button>
                {s.status === "PENDING" && (
                  <>
                    <button onClick={() => doAction(s.id, "CORRECTION_NEEDED")} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400">
                      <RotateCcw className="w-3.5 h-3.5" /> Fix
                    </button>
                    <button onClick={() => { setRejectId(s.id); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button onClick={() => doAction(s.id, role === "MANAGER" ? "MANAGER_APPROVE" : "ADMIN_APPROVE")} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Role</th>
                <th>Submitted</th>
                <th>Status</th>
                <th>Manager</th>
                <th>Admin</th>
                <th className="text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="py-14 text-center">
                  <BookOpen className="w-8 h-8 mx-auto mb-2" style={{ color: "#D4D4D8" }} />
                  <p className="text-[13px]" style={{ color: "#A1A1AA" }}>
                    No {filter === "ALL" ? "" : filter.toLowerCase().replace(/_/g, " ")} submissions
                  </p>
                </td></tr>
              ) : filtered.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0" style={{ background: "#2563EB" }}>
                        {s.submittedBy.name.charAt(0)}
                      </div>
                      <span className="text-[13px] font-medium" style={{ color: "#18181B" }}>{s.submittedBy.name}</span>
                    </div>
                  </td>
                  <td className="muted text-[12px]">{ROLE_LABELS[s.submittedBy.role] ?? s.submittedBy.role}</td>
                  <td className="muted text-[12px]">{formatDateTime(s.createdAt)}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td className="text-[12px]">
                    {s.approvedByManager
                      ? <span style={{ color: "#16A34A" }}>✓ {s.approvedByManager.name}</span>
                      : <span style={{ color: "#A1A1AA" }}>—</span>}
                  </td>
                  <td className="text-[12px]">
                    {s.approvedByAdmin
                      ? <span style={{ color: "#16A34A" }}>✓ {s.approvedByAdmin.name}</span>
                      : <span style={{ color: "#A1A1AA" }}>—</span>}
                  </td>
                  <td>
                    <div className="flex items-center justify-center gap-1.5">
                      <button onClick={() => setViewSummary(s)} title="View details"
                        style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #E4E4E7", background:"#fff", color:"#52525B", cursor:"pointer" }}>
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {s.status === "PENDING" && (
                        <>
                          <button onClick={() => doAction(s.id, role === "MANAGER" ? "MANAGER_APPROVE" : "ADMIN_APPROVE")} disabled={isPending}
                            title="Approve"
                            style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #86EFAC", background:"#F0FDF4", color:"#16A34A", cursor:"pointer" }}>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => doAction(s.id, "CORRECTION_NEEDED")} disabled={isPending}
                            title="Send back for correction"
                            style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #FDE68A", background:"#FFFBEB", color:"#D97706", cursor:"pointer" }}>
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => { setRejectId(s.id); setRejectNote(""); }} disabled={isPending}
                            title="Reject"
                            style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #FCA5A5", background:"#FEF2F2", color:"#DC2626", cursor:"pointer" }}>
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* View modal */}
      <Modal open={!!viewSummary} onClose={() => setViewSummary(null)} title="Daily summary" size="lg">
        {viewSummary && (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[14px] font-semibold" style={{ color: "#18181B" }}>{viewSummary.submittedBy.name}</p>
                <p className="text-[12px] mt-0.5" style={{ color: "#71717A" }}>{ROLE_LABELS[viewSummary.submittedBy.role]} · {formatDate(viewSummary.date)}</p>
              </div>
              <StatusBadge status={viewSummary.status} />
            </div>
            <div className="rounded-md p-3.5 font-mono text-[12px] overflow-auto" style={{ background: "#F4F4F5", border: "1px solid #E4E4E7", maxHeight: 220, color: "#52525B" }}>
              {JSON.stringify(viewSummary.summaryData, null, 2)}
            </div>
            {viewSummary.managerNote && (
              <div className="text-[13px] px-3 py-2.5 rounded-md" style={{ background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E" }}>
                <strong>Manager note:</strong> {viewSummary.managerNote}
              </div>
            )}
            {viewSummary.status === "PENDING" && (
              <div className="flex gap-2 pt-1">
                <button onClick={() => { doAction(viewSummary.id, role === "MANAGER" ? "MANAGER_APPROVE" : "ADMIN_APPROVE"); setViewSummary(null); }}
                  className="btn flex-1 justify-center" style={{ background: "#16A34A", color: "#fff", border: "1px solid #16A34A" }}>
                  Approve
                </button>
                <button onClick={() => { setViewSummary(null); setRejectId(viewSummary.id); setRejectNote(""); }}
                  className="btn flex-1 justify-center btn-danger">
                  Reject
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject modal */}
      <Modal open={!!rejectId} onClose={() => setRejectId(null)} title="Reason for rejection" size="sm">
        <div className="space-y-3">
          <textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Explain why this is being rejected…" rows={3} className="input resize-none" />
          <div className="flex gap-2">
            <button onClick={() => setRejectId(null)} className="btn btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={() => { if (rejectId) { doAction(rejectId, "REJECT", rejectNote); setRejectId(null); } }}
              disabled={isPending} className="btn btn-danger flex-1 justify-center">
              Confirm reject
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

// ─── Section 2: Salary Payment Requests ──────────────────────────────────────

function SalaryRequestsSection({
  requests, role, onUpdate,
}: {
  requests: SalaryRequest[];
  role: string;
  onUpdate: (r: SalaryRequest) => void;
}) {
  const [filter, setFilter]           = useState<typeof SALARY_FILTERS[number]>("PENDING");
  const [viewModal, setViewModal]     = useState<SalaryRequest | null>(null);
  const [rejectModal, setRejectModal] = useState<SalaryRequest | null>(null);
  const [rejectNote, setRejectNote]   = useState("");
  const [isPending, startTransition]  = useTransition();
  const confirm = useConfirm();

  const isAdmin  = role === "ADMIN";
  const isManager = role === "MANAGER";

  const filtered = requests.filter((r) => {
    if (filter === "ALL") return true;
    if (filter === "PENDING") {
      if (isAdmin) {
        return r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role));
      } else {
        return r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role);
      }
    }
    return r.status === filter;
  });

  const pendingTotal = requests
    .filter((r) => r.status === "PENDING" || r.status === "MANAGER_APPROVED")
    .reduce((s, r) => s + r.amount, 0);

  async function handleApprove(id: string, reqStatus: string) {
    const actionName = isAdmin ? "final approval" : "manager approval";
    const ok = await confirm({
      title: isAdmin ? "Confirm Final Approval" : "Confirm Manager Approval",
      message: `Are you sure you want to provide ${actionName} for this request?`,
      confirmText: "Approve",
      variant: "primary",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = isAdmin 
        ? await approveSalaryRequest(id)
        : await managerApproveSalaryRequest(id);
      if ("error" in result && result.error) { alert(result.error); return; }
      if ("request" in result && result.request) onUpdate(result.request as unknown as SalaryRequest);
    });
  }

  function handleReject() {
    if (!rejectModal) return;
    if (!rejectNote.trim()) { alert("Please enter a reason for rejection."); return; }
    startTransition(async () => {
      const result = isAdmin
        ? await rejectSalaryRequest(rejectModal.id, rejectNote.trim())
        : await managerRejectSalaryRequest(rejectModal.id, rejectNote.trim());
      if ("error" in result && result.error) { alert(result.error); return; }
      if ("request" in result && result.request) {
        onUpdate(result.request as unknown as SalaryRequest);
        setRejectModal(null);
        setRejectNote("");
      }
    });
  }

  return (
    <>
      {/* Summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: "Pending",  val: requests.filter((r) => r.status === "PENDING" || r.status === "MANAGER_APPROVED").length,  color: "#D97706", bg: "#FFFBEB" },
          { label: "Approved", val: requests.filter((r) => r.status === "APPROVED").length, color: "#16A34A", bg: "#F0FDF4" },
          { label: "Rejected", val: requests.filter((r) => r.status === "REJECTED").length, color: "#DC2626", bg: "#FEF2F2" },
          { label: "Pending ₹", val: formatCurrency(pendingTotal), color: "#2563EB", bg: "#EFF6FF", isMoney: true },
        ].map(({ label, val, color, bg }) => (
          <div key={label} className="rounded-xl px-4 py-3" style={{ background: bg, border: `1px solid ${color}22` }}>
            <p className="text-[11px] font-medium mb-0.5" style={{ color: "#71717A" }}>{label}</p>
            <p className="text-[20px] font-bold" style={{ color }}>{val}</p>
          </div>
        ))}
      </div>

      {/* Admin info banner */}
      {isAdmin && requests.filter((r) => r.status === "PENDING").length > 0 && filter === "PENDING" && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-4"
          style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
          <ShieldCheck className="w-4 h-4 flex-shrink-0" style={{ color: "#2563EB" }} />
          <p className="text-[13px]" style={{ color: "#1D4ED8" }}>
            <strong>{requests.filter((r) => r.status === "PENDING").length} salary request{requests.filter((r) => r.status === "PENDING").length > 1 ? "s" : ""}</strong> from manager awaiting your approval.
            Approving will immediately create the payment record.
          </p>
        </div>
      )}

      {/* Manager info banner */}
      {!isAdmin && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-4"
          style={{ background: "#FFFBEB", border: "1px solid #FDE68A" }}>
          <Send className="w-4 h-4 flex-shrink-0" style={{ color: "#D97706" }} />
          <p className="text-[13px]" style={{ color: "#92400E" }}>
            Salary payment requests you submit appear here. Admin must approve before payment is processed.
          </p>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-1.5 mb-4 flex-wrap">
        {SALARY_FILTERS.map((f) => {
          const count = f === "ALL" ? requests.length : requests.filter((r) => r.status === f).length;
          return (
            <button key={f} onClick={() => setFilter(f)} className="btn text-[12px]"
              style={filter === f
                ? { background: "#2563EB", color: "#fff", border: "1px solid #2563EB" }
                : { background: "#fff", color: "#52525B", border: "1px solid #E4E4E7" }}>
              {f}
              <span className="ml-1.5 text-[10px] opacity-70">{count}</span>
            </button>
          );
        })}
        <span className="ml-auto text-[12px]" style={{ color: "#A1A1AA" }}>{filtered.length} requests</span>
      </div>

      {/* Table */}
      <div className="rounded-lg overflow-hidden" style={{ background: "#fff", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Wallet className="w-8 h-8 mx-auto mb-2 text-zinc-300 dark:text-zinc-600" />
              <p className="text-[13px] text-zinc-400 dark:text-zinc-500">
                {filter === "PENDING" ? "No pending requests — all caught up!" : "No requests found"}
              </p>
            </div>
          ) : filtered.map((r) => (
            <div key={`mob-sal-${r.id}`} className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ background: "#7C3AED" }}>
                    {r.employee.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">{r.employee.name}</p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role}</p>
                  </div>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 ${REQUEST_STATUS[r.status]?.chip ?? "bg-slate-100 text-slate-600"}`}>
                  {REQUEST_STATUS[r.status]?.label ?? r.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Amount</p>
                  <p className="font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">{formatCurrency(r.amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Type / Period</p>
                  <p className="text-zinc-700 dark:text-zinc-300 mt-0.5">
                    {r.type.replace(/_/g, " ")}{r.month && r.year ? ` · ${MONTHS[r.month - 1]} ${r.year}` : ""}
                  </p>
                </div>
              </div>

              {(isAdmin || isManager) && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 flex-wrap">
                  <button onClick={() => setViewModal(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  {((isManager && r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role)) ||
                    (isAdmin && (r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role))))) && (
                    <>
                      <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400">
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button onClick={() => handleApprove(r.id, r.status)} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Employee</th>
                <th>Type</th>
                <th>Period</th>
                <th className="text-right">Amount</th>
                <th>Remarks</th>
                <th>Requested By</th>
                <th>Status</th>
                {(isAdmin || isManager) && <th className="text-center">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={isAdmin || isManager ? 9 : 8} className="py-14 text-center">
                  <Wallet className="w-8 h-8 mx-auto mb-2" style={{ color: "#D4D4D8" }} />
                  <p className="text-[13px]" style={{ color: "#A1A1AA" }}>
                    {filter === "PENDING"
                      ? "No pending requests — all caught up!"
                      : "No requests found"}
                  </p>
                </td></tr>
              ) : filtered.map((r) => (
                <tr key={r.id} style={r.status === "PENDING" || r.status === "MANAGER_APPROVED" ? { background: "#FFFBEB" } : {}}>
                  <td className="muted text-[12px]">{formatDateTime(r.createdAt)}</td>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0"
                        style={{ background: "#7C3AED" }}>
                        {r.employee.name.charAt(0)}
                      </div>
                      <div>
                        <p className="text-[13px] font-medium" style={{ color: "#18181B" }}>{r.employee.name}</p>
                        <p className="text-[11px]" style={{ color: "#A1A1AA" }}>{ROLE_LABELS[r.employee.role] ?? r.employee.role}</p>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${TYPE_COLORS[r.type] ?? "bg-slate-100 text-slate-600"}`}>
                      {r.type.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="muted text-[12px]">
                    {r.month && r.year ? `${MONTHS[r.month - 1]} ${r.year}` : "—"}
                  </td>
                  <td className="text-right">
                    <span className="text-[13px] font-bold" style={{ color: "#18181B" }}>{formatCurrency(r.amount)}</span>
                    {r.type === "SALARY" && Number((r.requestData).advanceRecoveryAmount ?? 0) > 0 && (
                      <p className="text-[11px]" style={{ color: "#059669" }}>
                        −{formatCurrency(Number((r.requestData).advanceRecoveryAmount))} adv.
                      </p>
                    )}
                  </td>
                  <td className="text-[12px]" style={{ maxWidth: 160 }}>
                    <div className="truncate" style={{ color: "#52525B" }}>{r.remarks ?? "—"}</div>
                    {r.status === "REJECTED" && r.reviewNote && (
                      <div className="text-[11px] mt-0.5 font-medium" style={{ color: "#DC2626" }}>
                        Admin Reason: {r.reviewNote}
                      </div>
                    )}
                    {r.status === "REJECTED" && r.managerReviewNote && (
                      <div className="text-[11px] mt-0.5 font-medium" style={{ color: "#D97706" }}>
                        Manager Reason: {r.managerReviewNote}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0"
                        style={{ background: "#2563EB" }}>
                        {r.requestedBy.name.charAt(0)}
                      </div>
                      <span className="text-[12px]" style={{ color: "#52525B" }}>{r.requestedBy.name}</span>
                    </div>
                  </td>
                  <td>
                    <div>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${REQUEST_STATUS[r.status]?.chip ?? "bg-slate-100 text-slate-600"}`}>
                        {REQUEST_STATUS[r.status]?.label ?? r.status}
                      </span>
                      {r.reviewedBy && r.status === "APPROVED" && (
                        <p className="text-[11px] mt-0.5" style={{ color: "#A1A1AA" }}>by {r.reviewedBy.name}</p>
                      )}
                      {r.managerReviewedBy && r.status === "MANAGER_APPROVED" && (
                        <p className="text-[11px] mt-0.5" style={{ color: "#A1A1AA" }}>by {r.managerReviewedBy.name}</p>
                      )}
                    </div>
                  </td>
                  {(isAdmin || isManager) && (
                    <td>
                      <div className="flex items-center justify-center gap-1.5">
                        {/* View details */}
                        <button onClick={() => setViewModal(r)} title="View details"
                          style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #E4E4E7", background:"#fff", color:"#52525B", cursor:"pointer" }}>
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        
                        {/* Manager actions */}
                        {isManager && r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role) && (
                          <>
                            <button onClick={() => handleApprove(r.id, r.status)} disabled={isPending}
                              title="Approve (Manager)"
                              style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #86EFAC", background:"#F0FDF4", color:"#16A34A", cursor:"pointer" }}>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending}
                              title="Reject (Manager)"
                              style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #FCA5A5", background:"#FEF2F2", color:"#DC2626", cursor:"pointer" }}>
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {/* Admin actions */}
                        {isAdmin && (r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role))) && (
                          <>
                            <button onClick={() => handleApprove(r.id, r.status)} disabled={isPending}
                              title="Approve (Admin)"
                              style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #86EFAC", background:"#F0FDF4", color:"#16A34A", cursor:"pointer" }}>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending}
                              title="Reject (Admin)"
                              style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:30, height:30, borderRadius:6, border:"1px solid #FCA5A5", background:"#FEF2F2", color:"#DC2626", cursor:"pointer" }}>
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* View detail modal */}
      <Modal open={!!viewModal} onClose={() => setViewModal(null)} title="Salary Request Details" size="md">
        {viewModal && (
          <div className="space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[15px] font-semibold" style={{ color: "#18181B" }}>{viewModal.employee.name}</p>
                <p className="text-[12px] mt-0.5" style={{ color: "#71717A" }}>
                  {ROLE_LABELS[viewModal.employee.role] ?? viewModal.employee.role} · {formatDateTime(viewModal.createdAt)}
                </p>
              </div>
              <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold ${REQUEST_STATUS[viewModal.status]?.chip}`}>
                {REQUEST_STATUS[viewModal.status]?.label ?? viewModal.status}
              </span>
            </div>

            {/* Key fields */}
            <div className="rounded-xl divide-y" style={{ background: "#F4F4F5", border: "1px solid #E4E4E7" }}>
              {[
                ["Type",        <span key="type" className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${TYPE_COLORS[viewModal.type] ?? ""}`}>{viewModal.type.replace(/_/g, " ")}</span>],
                ["Amount",      <span key="amt" className="font-bold text-[14px]" style={{ color: "#18181B" }}>{formatCurrency(viewModal.amount)}</span>],
                ["Period",      viewModal.month && viewModal.year ? `${MONTHS[viewModal.month - 1]} ${viewModal.year}` : "—"],
                ["Requested by", viewModal.requestedBy.name],
                ["Remarks",     viewModal.remarks ?? "—"],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span style={{ color: "#71717A" }}>{label}</span>
                  <span style={{ color: "#18181B" }}>{value}</span>
                </div>
              ))}
              {viewModal.type === "SALARY" && Number((viewModal.requestData).advanceRecoveryAmount ?? 0) > 0 && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span style={{ color: "#71717A" }}>Advance Recovery</span>
                  <span className="font-semibold" style={{ color: "#059669" }}>−{formatCurrency(Number((viewModal.requestData).advanceRecoveryAmount))}</span>
                </div>
              )}
              {viewModal.type === "ADVANCE" && !!((viewModal.requestData).advanceDate) && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span style={{ color: "#71717A" }}>Advance Date</span>
                  <span style={{ color: "#18181B" }}>{formatDate(String((viewModal.requestData).advanceDate))}</span>
                </div>
              )}
              {!!((viewModal.requestData).reason) && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span style={{ color: "#71717A" }}>Reason</span>
                  <span style={{ color: "#18181B" }}>{String((viewModal.requestData).reason)}</span>
                </div>
              )}
            </div>

            {/* Manager review details */}
            {viewModal.managerReviewedBy && (
              <div className="px-3 py-2 rounded-md text-[13px] border"
                style={{ background: "#F8FAFC", borderColor: "#E2E8F0", color: "#334155" }}>
                <p><strong>Manager Reviewer:</strong> {viewModal.managerReviewedBy.name}</p>
                {viewModal.managerReviewNote && (
                  <p className="mt-1"><strong>Manager Note:</strong> {viewModal.managerReviewNote}</p>
                )}
              </div>
            )}

            {/* Admin review details */}
            {viewModal.reviewedBy && (
              <div className="px-3 py-2 rounded-md text-[13px] border"
                style={{ background: "#F0FDF4", borderColor: "#DCFCE7", color: "#166534" }}>
                <p><strong>Admin Reviewer:</strong> {viewModal.reviewedBy.name}</p>
                {viewModal.reviewNote && (
                  <p className="mt-1"><strong>Admin Note:</strong> {viewModal.reviewNote}</p>
                )}
              </div>
            )}

            {/* Actions for pending/manager_approved (in modal) */}
            {((isManager && viewModal.status === "PENDING" && !["MANAGER", "ADMIN"].includes(viewModal.requestedBy.role)) ||
              (isAdmin && (viewModal.status === "MANAGER_APPROVED" || (viewModal.status === "PENDING" && ["MANAGER", "ADMIN"].includes(viewModal.requestedBy.role))))) && (
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => { handleApprove(viewModal.id, viewModal.status); setViewModal(null); }}
                  className="btn flex-1 justify-center"
                  style={{ background: "#16A34A", color: "#fff", border: "1px solid #16A34A" }}>
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Approve
                </button>
                <button
                  onClick={() => { setViewModal(null); setRejectModal(viewModal); setRejectNote(""); }}
                  className="btn btn-danger flex-1 justify-center">
                  <XCircle className="w-3.5 h-3.5 mr-1.5" /> Reject
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject modal */}
      <Modal open={!!rejectModal} onClose={() => { setRejectModal(null); setRejectNote(""); }} title="Reject Salary Request" size="sm">
        {rejectModal && (
          <div className="space-y-4">
            <div className="rounded-lg p-4 text-[13px] space-y-1.5" style={{ background: "#F4F4F5" }}>
              <div className="flex justify-between"><span style={{ color: "#71717A" }}>Employee</span><span className="font-medium">{rejectModal.employee.name}</span></div>
              <div className="flex justify-between"><span style={{ color: "#71717A" }}>Type</span><span className="font-medium">{rejectModal.type.replace(/_/g, " ")}</span></div>
              <div className="flex justify-between"><span style={{ color: "#71717A" }}>Amount</span><span className="font-bold">{formatCurrency(rejectModal.amount)}</span></div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold mb-1.5" style={{ color: "#18181B" }}>
                Reason for Rejection *
              </label>
              <textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Explain why this request is being rejected…"
                rows={3} className="input resize-none" />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setRejectModal(null); setRejectNote(""); }} className="btn btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={handleReject} disabled={isPending || !rejectNote.trim()} className="btn btn-danger flex-1 justify-center">
                {isPending ? "Rejecting…" : "Confirm Reject"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

// ─── Section 3: Leave Requests ────────────────────────────────────────────────

function LeaveRequestsSection({
  requests, role, onUpdate,
}: {
  requests: LeaveRequest[];
  role: string;
  onUpdate: (r: LeaveRequest) => void;
}) {
  const [filter, setFilter]           = useState<typeof LEAVE_FILTERS[number]>("PENDING");
  const [viewModal, setViewModal]     = useState<LeaveRequest | null>(null);
  const [rejectModal, setRejectModal] = useState<LeaveRequest | null>(null);
  const [rejectNote, setRejectNote]   = useState("");
  const [isPending, startTransition]  = useTransition();

  const isAdmin   = role === "ADMIN";
  const filtered  = filter === "ALL" ? requests : requests.filter((r) => r.status === filter);

  const pendingCount   = requests.filter((r) => r.status === "PENDING").length;
  const approvedCount  = requests.filter((r) => r.status === "APPROVED").length;
  const rejectedCount  = requests.filter((r) => r.status === "REJECTED").length;
  const totalDaysPending = requests
    .filter((r) => r.status === "PENDING")
    .reduce((s, r) => s + r.totalDays, 0);

  function handleApprove(id: string) {
    startTransition(async () => {
      const result = await reviewLeave(id, "APPROVED");
      if ("error" in result && result.error) { alert(result.error); return; }
      if (result.leave) {
        onUpdate(result.leave as unknown as LeaveRequest);
        if (viewModal?.id === id) setViewModal(null);
      }
    });
  }

  function handleReject() {
    if (!rejectModal || !rejectNote.trim()) return;
    startTransition(async () => {
      const result = await reviewLeave(rejectModal.id, "REJECTED", rejectNote.trim());
      if ("error" in result && result.error) { alert(result.error); return; }
      if (result.leave) {
        onUpdate(result.leave as unknown as LeaveRequest);
        setRejectModal(null);
        setRejectNote("");
      }
    });
  }

  function leaveLabel(type: string)  { return LEAVE_TYPE_META[type]?.label  ?? type; }
  function leaveColor(type: string)  { return LEAVE_TYPE_META[type]?.color  ?? "bg-slate-100 text-slate-700"; }

  return (
    <>
      {/* Stats strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: "Pending",       val: pendingCount,              color: "#D97706", bg: "#FFFBEB" },
          { label: "Approved",      val: approvedCount,             color: "#16A34A", bg: "#F0FDF4" },
          { label: "Rejected",      val: rejectedCount,             color: "#DC2626", bg: "#FEF2F2" },
          { label: "Pending Days",  val: `${totalDaysPending} d`,   color: "#2563EB", bg: "#EFF6FF" },
        ].map(({ label, val, color, bg }) => (
          <div key={label} className="rounded-xl px-4 py-3" style={{ background: bg, border: `1px solid ${color}22` }}>
            <p className="text-[11px] font-medium mb-0.5" style={{ color: "#71717A" }}>{label}</p>
            <p className="text-[20px] font-bold" style={{ color }}>{val}</p>
          </div>
        ))}
      </div>

      {/* Info banner */}
      {isAdmin && pendingCount > 0 && filter === "PENDING" && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-4"
          style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
          <CalendarDays className="w-4 h-4 flex-shrink-0" style={{ color: "#2563EB" }} />
          <p className="text-[13px]" style={{ color: "#1D4ED8" }}>
            <strong>{pendingCount} leave request{pendingCount > 1 ? "s" : ""}</strong> awaiting your review.
            Employees are notified once you approve or reject.
          </p>
        </div>
      )}

      {!isAdmin && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-4"
          style={{ background: "#FFFBEB", border: "1px solid #FDE68A" }}>
          <AlertTriangle className="w-4 h-4 flex-shrink-0" style={{ color: "#D97706" }} />
          <p className="text-[13px]" style={{ color: "#92400E" }}>
            As manager you can approve or reject employee leave requests on behalf of the agency.
          </p>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-1.5 mb-4 flex-wrap">
        {LEAVE_FILTERS.map((f) => {
          const count = f === "ALL" ? requests.length : requests.filter((r) => r.status === f).length;
          return (
            <button key={f} onClick={() => setFilter(f)} className="btn text-[12px]"
              style={filter === f
                ? { background: "#2563EB", color: "#fff", border: "1px solid #2563EB" }
                : { background: "#fff", color: "#52525B", border: "1px solid #E4E4E7" }}>
              {f.charAt(0) + f.slice(1).toLowerCase()}
              <span className="ml-1.5 text-[10px] opacity-70">{count}</span>
            </button>
          );
        })}
        <span className="ml-auto text-[12px]" style={{ color: "#A1A1AA" }}>{filtered.length} requests</span>
      </div>

      {/* Table */}
      <div className="rounded-lg overflow-hidden"
        style={{ background: "#fff", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <CalendarDays className="w-8 h-8 mx-auto mb-2 text-zinc-300 dark:text-zinc-600" />
              <p className="text-[13px] text-zinc-400 dark:text-zinc-500">
                {filter === "PENDING" ? "No pending leave requests" : "No leave requests found"}
              </p>
            </div>
          ) : filtered.map((r) => {
            const isPendingRow = r.status === "PENDING";
            const statusChip =
              r.status === "APPROVED" ? "bg-green-100 text-green-700" :
              r.status === "REJECTED" ? "bg-red-100 text-red-700" :
              "bg-amber-100 text-amber-700";
            const statusIcon = r.status === "APPROVED" ? "✓" : r.status === "REJECTED" ? "✗" : "⏳";
            return (
              <div key={`mob-lv-${r.id}`} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ background: "#7C3AED" }}>
                      {r.employee.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">{r.employee.name}</p>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role}</p>
                    </div>
                  </div>
                  <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold shrink-0 ${statusChip}`}>
                    {statusIcon} {r.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Leave Type</p>
                    <div className="mt-0.5">
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${leaveColor(r.leaveType)}`}>
                        {leaveLabel(r.leaveType)}
                      </span>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Days</p>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">{r.totalDays} day{r.totalDays !== 1 ? "s" : ""}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">From</p>
                    <p className="text-zinc-700 dark:text-zinc-300 mt-0.5">{formatDate(r.startDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">To</p>
                    <p className="text-zinc-700 dark:text-zinc-300 mt-0.5">{formatDate(r.endDate)}</p>
                  </div>
                </div>

                {r.reason && (
                  <div className="text-xs">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Reason</p>
                    <p className="text-zinc-700 dark:text-zinc-300 mt-0.5 break-words">{r.reason}</p>
                  </div>
                )}

                {r.reviewedBy && (
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    Reviewed by: <span className="text-zinc-700 dark:text-zinc-300 font-medium">{r.reviewedBy.name}</span>
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <button onClick={() => setViewModal(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  {isPendingRow && (
                    <>
                      <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400">
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button onClick={() => handleApprove(r.id)} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Leave Type</th>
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
                  <td colSpan={9} className="py-14 text-center">
                    <CalendarDays className="w-8 h-8 mx-auto mb-2" style={{ color: "#D4D4D8" }} />
                    <p className="text-[13px]" style={{ color: "#A1A1AA" }}>
                      {filter === "PENDING" ? "No pending leave requests" : "No leave requests found"}
                    </p>
                  </td>
                </tr>
              ) : filtered.map((r) => {
                const isPendingRow = r.status === "PENDING";
                const statusChip =
                  r.status === "APPROVED" ? "bg-green-100 text-green-700" :
                  r.status === "REJECTED"  ? "bg-red-100 text-red-700"   :
                  "bg-amber-100 text-amber-700";
                const statusIcon =
                  r.status === "APPROVED" ? "✓" :
                  r.status === "REJECTED"  ? "✗" : "⏳";
                return (
                  <tr key={r.id} style={isPendingRow ? { background: "#FFFBEB" } : {}}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0"
                          style={{ background: "#7C3AED" }}>
                          {r.employee.name.charAt(0)}
                        </div>
                        <div>
                          <p className="text-[13px] font-medium" style={{ color: "#18181B" }}>{r.employee.name}</p>
                          <p className="text-[11px]" style={{ color: "#A1A1AA" }}>
                            {ROLE_LABELS[r.employee.role] ?? r.employee.role}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${leaveColor(r.leaveType)}`}>
                        {leaveLabel(r.leaveType)}
                      </span>
                    </td>
                    <td className="text-[13px]" style={{ color: "#374151" }}>{formatDate(r.startDate)}</td>
                    <td className="text-[13px]" style={{ color: "#374151" }}>{formatDate(r.endDate)}</td>
                    <td>
                      <span className="text-[13px] font-semibold" style={{ color: "#18181B" }}>
                        {r.totalDays}
                      </span>
                    </td>
                    <td style={{ maxWidth: 160 }}>
                      <div className="truncate text-[12px]" style={{ color: "#52525B" }}>{r.reason}</div>
                      {r.status === "REJECTED" && r.reviewNote && (
                        <div className="text-[11px] mt-0.5 font-medium" style={{ color: "#DC2626" }}>
                          Reason: {r.reviewNote}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold ${statusChip}`}>
                        {statusIcon} {r.status}
                      </span>
                    </td>
                    <td className="text-[12px]" style={{ color: "#52525B" }}>
                      {r.reviewedBy
                        ? <span>{r.reviewedBy.name}</span>
                        : <span style={{ color: "#A1A1AA" }}>—</span>}
                    </td>
                    <td>
                      <div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => setViewModal(r)} title="View details"
                          style={{ display:"inline-flex", alignItems:"center", justifyContent:"center",
                            width:30, height:30, borderRadius:6, border:"1px solid #E4E4E7",
                            background:"#fff", color:"#52525B", cursor:"pointer" }}>
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {isPendingRow && (
                          <>
                            <button onClick={() => handleApprove(r.id)} disabled={isPending} title="Approve"
                              style={{ display:"inline-flex", alignItems:"center", justifyContent:"center",
                                width:30, height:30, borderRadius:6, border:"1px solid #86EFAC",
                                background:"#F0FDF4", color:"#16A34A", cursor:"pointer" }}>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => { setRejectModal(r); setRejectNote(""); }}
                              disabled={isPending} title="Reject"
                              style={{ display:"inline-flex", alignItems:"center", justifyContent:"center",
                                width:30, height:30, borderRadius:6, border:"1px solid #FCA5A5",
                                background:"#FEF2F2", color:"#DC2626", cursor:"pointer" }}>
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

      {/* View detail modal */}
      <Modal open={!!viewModal} onClose={() => setViewModal(null)} title="Leave Request Details" size="md">
        {viewModal && (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-[13px] font-bold text-white flex-shrink-0"
                  style={{ background: "#7C3AED" }}>
                  {viewModal.employee.name.charAt(0)}
                </div>
                <div>
                  <p className="text-[14px] font-semibold" style={{ color: "#18181B" }}>
                    {viewModal.employee.name}
                  </p>
                  <p className="text-[12px]" style={{ color: "#71717A" }}>
                    {ROLE_LABELS[viewModal.employee.role] ?? viewModal.employee.role}
                  </p>
                </div>
              </div>
              <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold ${
                viewModal.status === "APPROVED" ? "bg-green-100 text-green-700" :
                viewModal.status === "REJECTED"  ? "bg-red-100 text-red-700" :
                "bg-amber-100 text-amber-700"
              }`}>
                {viewModal.status === "APPROVED" ? "✓ " : viewModal.status === "REJECTED" ? "✗ " : "⏳ "}
                {viewModal.status}
              </span>
            </div>

            {/* Key details */}
            <div className="rounded-xl divide-y" style={{ background: "#F4F4F5", border: "1px solid #E4E4E7" }}>
              {[
                ["Leave Type",  <span key="lt" className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${leaveColor(viewModal.leaveType)}`}>{leaveLabel(viewModal.leaveType)}</span>],
                ["Start Date",  formatDate(viewModal.startDate)],
                ["End Date",    formatDate(viewModal.endDate)],
                ["Duration",    `${viewModal.totalDays} day${viewModal.totalDays !== 1 ? "s" : ""}`],
                ["Applied On",  formatDate(viewModal.createdAt)],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span style={{ color: "#71717A" }}>{label}</span>
                  <span className="font-medium" style={{ color: "#18181B" }}>{value}</span>
                </div>
              ))}
            </div>

            {/* Reason */}
            <div>
              <p className="text-[12px] font-semibold mb-1.5" style={{ color: "#374151" }}>Reason</p>
              <div className="px-4 py-3 rounded-xl text-[13px]"
                style={{ background: "#F4F4F5", border: "1px solid #E4E4E7", color: "#374151", lineHeight: 1.6 }}>
                {viewModal.reason}
              </div>
            </div>

            {/* Review info */}
            {viewModal.reviewedBy && (
              <div className="px-4 py-3 rounded-xl text-[13px] space-y-1"
                style={{
                  background: viewModal.status === "APPROVED" ? "#F0FDF4" : "#FEF2F2",
                  border: `1px solid ${viewModal.status === "APPROVED" ? "#86EFAC" : "#FCA5A5"}`,
                }}>
                <p className="font-semibold"
                  style={{ color: viewModal.status === "APPROVED" ? "#15803D" : "#B91C1C" }}>
                  {viewModal.status === "APPROVED" ? "✓ Approved" : "✗ Rejected"} by {viewModal.reviewedBy.name}
                </p>
                {viewModal.reviewNote && (
                  <p style={{ color: "#374151" }}>{viewModal.reviewNote}</p>
                )}
              </div>
            )}

            {/* Approve / Reject from modal */}
            {viewModal.status === "PENDING" && (
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => handleApprove(viewModal.id)}
                  disabled={isPending}
                  className="btn flex-1 justify-center"
                  style={{ background: "#16A34A", color: "#fff", border: "1px solid #16A34A" }}>
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Approve
                </button>
                <button
                  onClick={() => { setRejectModal(viewModal); setViewModal(null); setRejectNote(""); }}
                  className="btn btn-danger flex-1 justify-center">
                  <XCircle className="w-3.5 h-3.5 mr-1.5" /> Reject
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject modal */}
      <Modal open={!!rejectModal}
        onClose={() => { setRejectModal(null); setRejectNote(""); }}
        title="Reject Leave Request" size="sm">
        {rejectModal && (
          <div className="space-y-4">
            <div className="rounded-lg p-4 text-[13px] space-y-1.5" style={{ background: "#F4F4F5" }}>
              <div className="flex justify-between">
                <span style={{ color: "#71717A" }}>Employee</span>
                <span className="font-medium">{rejectModal.employee.name}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "#71717A" }}>Leave Type</span>
                <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${leaveColor(rejectModal.leaveType)}`}>
                  {leaveLabel(rejectModal.leaveType)}
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "#71717A" }}>Duration</span>
                <span className="font-medium">
                  {formatDate(rejectModal.startDate)} – {formatDate(rejectModal.endDate)}{" "}
                  ({rejectModal.totalDays} day{rejectModal.totalDays !== 1 ? "s" : ""})
                </span>
              </div>
              <div className="pt-1 text-[12px]" style={{ color: "#52525B" }}>
                <span className="font-medium" style={{ color: "#374151" }}>Reason: </span>
                {rejectModal.reason}
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold mb-1.5" style={{ color: "#18181B" }}>
                Reason for Rejection *
              </label>
              <textarea
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Explain why this leave request is being rejected…"
                rows={3} className="input resize-none" />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setRejectModal(null); setRejectNote(""); }}
                className="btn btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={handleReject}
                disabled={isPending || !rejectNote.trim()}
                className="btn btn-danger flex-1 justify-center">
                {isPending ? "Rejecting…" : "Confirm Reject"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

// ─── Employee Expenses Approval Section Component ─────────────────────────────

function EmployeeExpensesSection({
  expenses,
  role,
  onUpdate,
}: {
  expenses: EmployeeExpenseItem[];
  role: string;
  onUpdate: (updated: EmployeeExpenseItem) => void;
}) {
  const [filter, setFilter] = useState<string>("ALL");
  const [selectedReceipt, setSelectedReceipt] = useState<string | null>(null);
  const [reviewModal, setReviewModal] = useState<{
    id: string;
    action: "APPROVE" | "REJECT";
    category: string;
    amount: number;
    employeeName: string;
  } | null>(null);
  const [reviewNote, setReviewNote] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleReview = async () => {
    if (!reviewModal) return;
    setIsSubmitting(true);

    let res;
    if (role === "ADMIN") {
      res = await adminReviewEmployeeExpense(reviewModal.id, reviewModal.action, reviewNote);
    } else {
      res = await managerReviewEmployeeExpense(reviewModal.id, reviewModal.action, reviewNote);
    }

    setIsSubmitting(false);

    if (res.error) {
      toast.error(res.error);
    } else if (res.expense) {
      toast.success(
        reviewModal.action === "APPROVE"
          ? "Expense approved successfully!"
          : "Expense claim rejected."
      );
      onUpdate(res.expense as any);
      setReviewModal(null);
      setReviewNote("");
    }
  };

  const filtered = expenses.filter((e) => {
    if (filter === "ALL") return true;
    return e.status === filter;
  });

  return (
    <div className="space-y-4">
      {/* Header & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h3 className="font-semibold text-slate-800 text-sm">Employee Expense Claims</h3>
          <p className="text-xs text-slate-500">
            {role === "ADMIN"
              ? "Final review & approval of manager-cleared expense claims"
              : "Initial review & approval of staff expense claims"}
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          {["ALL", "PENDING", "MANAGER_APPROVED", "APPROVED", "REJECTED"].map((st) => (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                filter === st ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {st === "ALL"
                ? "All"
                : st === "PENDING"
                ? "Pending Manager"
                : st === "MANAGER_APPROVED"
                ? "Pending Admin"
                : st === "APPROVED"
                ? "Approved"
                : "Rejected"}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-500 text-sm">
          No expense records found under selected filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((exp) => (
            <div
              key={exp.id}
              className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm hover:shadow-md transition space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">
                      {exp.submittedBy?.name || "Employee"}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 uppercase">
                      {exp.submittedBy?.role || "STAFF"}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        exp.status === "PENDING"
                          ? "bg-amber-100 text-amber-800"
                          : exp.status === "MANAGER_APPROVED"
                          ? "bg-blue-100 text-blue-800"
                          : exp.status === "APPROVED"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {exp.status === "PENDING"
                        ? "Pending Manager"
                        : exp.status === "MANAGER_APPROVED"
                        ? "Manager Approved (Pending Admin)"
                        : exp.status === "APPROVED"
                        ? "Final Approved"
                        : "Rejected"}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                    <span className="font-semibold text-slate-700">{exp.categoryLabel}</span>
                    <span>•</span>
                    <span className="font-bold text-blue-600 text-sm">₹{exp.amount.toLocaleString("en-IN")}</span>
                    <span>•</span>
                    <span>{new Date(exp.expenseDate).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {exp.receiptUrl && (
                    <button
                      onClick={() => setSelectedReceipt(exp.receiptUrl!)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600" /> Receipt
                    </button>
                  )}

                  {/* Actions depending on role & status */}
                  {((role === "ADMIN" && (exp.status === "MANAGER_APPROVED" || exp.status === "PENDING")) ||
                    (role === "MANAGER" && exp.status === "PENDING")) && (
                    <>
                      <button
                        onClick={() =>
                          setReviewModal({
                            id: exp.id,
                            action: "APPROVE",
                            category: exp.categoryLabel,
                            amount: exp.amount,
                            employeeName: exp.submittedBy?.name || "Employee",
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() =>
                          setReviewModal({
                            id: exp.id,
                            action: "REJECT",
                            category: exp.categoryLabel,
                            amount: exp.amount,
                            employeeName: exp.submittedBy?.name || "Employee",
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>

              {exp.note && (
                <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <span className="font-semibold text-slate-800">Note: </span>
                  {exp.note}
                </div>
              )}

              {exp.managerNote && (
                <div className="text-xs text-blue-700 bg-blue-50/60 p-2 rounded-md">
                  <span className="font-semibold">Manager ({exp.manager?.name || "Manager"}): </span>
                  {exp.managerNote}
                </div>
              )}
              {exp.adminNote && (
                <div className="text-xs text-emerald-700 bg-emerald-50/60 p-2 rounded-md">
                  <span className="font-semibold">Admin ({exp.admin?.name || "Admin"}): </span>
                  {exp.adminNote}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Review Modal */}
      {reviewModal && (
        <Modal open={!!reviewModal} onClose={() => setReviewModal(null)} title={reviewModal.action === "APPROVE" ? "Approve Expense" : "Reject Expense"}>
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              Confirm action for <span className="font-semibold">{reviewModal.employeeName}</span>&apos;s claim of{" "}
              <span className="font-semibold text-blue-600">₹{reviewModal.amount.toLocaleString("en-IN")}</span> ({reviewModal.category}).
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {role === "ADMIN" ? "Admin Remark" : "Manager Remark"} (Optional)
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Enter review notes..."
                className="w-full p-2.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setReviewModal(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={isSubmitting}
                onClick={handleReview}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold ${
                  reviewModal.action === "APPROVE" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {isSubmitting ? "Processing..." : `Confirm ${reviewModal.action}`}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Receipt Modal */}
      <PhotoPreviewModal
        url={selectedReceipt}
        title="Receipt Verification Photo"
        subtitle="Uploaded receipt verification document"
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}

// ─── Section 5: Delivery Count / Load Requests ───────────────────────────────

function DeliveryCountRequestsSection({
  requests,
  role,
  onUpdate,
}: {
  requests: DeliveryCountRequestItem[];
  role: string;
  onUpdate: (r: DeliveryCountRequestItem) => void;
}) {
  const [filter, setFilter] = useState<"PENDING" | "APPROVED" | "FULFILLED" | "REJECTED" | "ALL">("PENDING");
  const [viewModal, setViewModal] = useState<DeliveryCountRequestItem | null>(null);
  const [rejectModal, setRejectModal] = useState<DeliveryCountRequestItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [isPending, startTransition] = useTransition();

  const filtered = filter === "ALL" ? requests : requests.filter((r) => r.status === filter);

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;
  const approvedCount = requests.filter((r) => r.status === "APPROVED").length;
  const fulfilledCount = requests.filter((r) => r.status === "FULFILLED").length;
  const rejectedCount = requests.filter((r) => r.status === "REJECTED").length;

  const totalCylindersPending = requests
    .filter((r) => r.status === "PENDING")
    .reduce((sum, r) => sum + (r.totalRequested || 0), 0);

  function handleApprove(id: string) {
    startTransition(async () => {
      const result = await reviewDeliveryCountRequest(id, "APPROVED");
      if (result.error) {
        toast.error(result.error);
        return;
      }
      if ("request" in result && result.request) {
        onUpdate(result.request as unknown as DeliveryCountRequestItem);
        const wasDirect =
          (result.request as any).isDirectFill || !!(result.request as any).tripLogId;
        toast.success(
          wasDirect
            ? "Direct vehicle load approved & marked Fulfilled!"
            : "Delivery count request approved! Sent to Godown Keeper for vehicle loading."
        );
        if (viewModal?.id === id) setViewModal(null);
      }
    });
  }

  function handleReject() {
    if (!rejectModal || !rejectNote.trim()) {
      toast.error("Please enter a rejection reason");
      return;
    }
    startTransition(async () => {
      const result = await reviewDeliveryCountRequest(rejectModal.id, "REJECTED", rejectNote.trim());
      if (result.error) {
        toast.error(result.error);
        return;
      }
      if ("request" in result && result.request) {
        onUpdate(result.request as unknown as DeliveryCountRequestItem);
        toast.success("Request rejected.");
        setRejectModal(null);
        setRejectNote("");
        if (viewModal?.id === rejectModal.id) setViewModal(null);
      }
    });
  }

  return (
    <>
      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: "Pending Approval", val: pendingCount, sub: `${totalCylindersPending} cyl`, color: "#D97706", bg: "#FFFBEB" },
          { label: "Approved (Ready for Godown)", val: approvedCount, sub: "awaiting vehicle load", color: "#2563EB", bg: "#EFF6FF" },
          { label: "Vehicle Loaded & Fulfilled", val: fulfilledCount, sub: "completed", color: "#16A34A", bg: "#F0FDF4" },
          { label: "Rejected", val: rejectedCount, sub: "disapproved", color: "#DC2626", bg: "#FEF2F2" },
        ].map(({ label, val, sub, color, bg }) => (
          <div key={label} className="rounded-xl px-4 py-3" style={{ background: bg, border: `1px solid ${color}22` }}>
            <p className="text-[11px] font-medium mb-0.5 text-zinc-500">{label}</p>
            <p className="text-[20px] font-bold" style={{ color }}>{val}</p>
            <p className="text-[11px] text-zinc-400 mt-0.5">{sub}</p>
          </div>
        ))}
      </div>

      {/* Info Banner when pending */}
      {pendingCount > 0 && filter === "PENDING" && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl mb-4 bg-blue-50 border border-blue-200">
          <div className="flex items-center gap-2.5">
            <Truck className="w-4 h-4 text-blue-600 shrink-0" />
            <p className="text-[13px] text-blue-900">
              <strong>{pendingCount} delivery boy load request{pendingCount > 1 ? "s" : ""}</strong> ({totalCylindersPending} cylinders) waiting for your approval.
              Approved requests instantly appear on the <strong>Godown Keeper dashboard</strong> for vehicle filling.
            </p>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex gap-1.5 overflow-x-auto">
          {(["PENDING", "APPROVED", "FULFILLED", "REJECTED", "ALL"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                filter === tab
                  ? "bg-zinc-900 text-white shadow-xs"
                  : "bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50"
              }`}
            >
              {tab === "ALL" ? "All Requests" : tab.charAt(0) + tab.slice(1).toLowerCase()}
              {tab === "PENDING" && pendingCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 bg-amber-500 text-white rounded-full text-[10px]">
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>

        <span className="text-xs text-zinc-500">
          Showing {filtered.length} of {requests.length} records
        </span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-zinc-200 shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <Truck className="w-10 h-10 mx-auto text-zinc-300 mb-2" />
            <p className="text-sm font-medium text-zinc-700">No {filter.toLowerCase()} requests</p>
            <p className="text-xs text-zinc-400 mt-0.5">Switch filter tabs to view other records</p>
          </div>
        ) : (
          <>
          {/* Mobile Vertical Cards (< 768px) */}
          <div className="block md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
            {filtered.map((r) => {
              const isPendingRow = r.status === "PENDING";
              return (
                <div key={`mob-del-${r.id}`} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">{r.requestedBy.name}</p>
                        <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          Trip #{r.tripNumber || 1}
                        </span>
                        {r.isDirectFill && (
                          <span className="px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                            Direct Fill
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                        {formatDate(new Date(r.date))} · {r.totalRequested} cyl
                      </p>
                    </div>
                    <div className="shrink-0">
                      {r.status === "PENDING" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          <Clock className="w-3 h-3 animate-pulse" /> Pending
                        </span>
                      )}
                      {r.status === "APPROVED" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                          <CheckCircle2 className="w-3 h-3" /> Approved
                        </span>
                      )}
                      {r.status === "FULFILLED" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Truck className="w-3 h-3" /> Fulfilled
                        </span>
                      )}
                      {r.status === "REJECTED" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                          <XCircle className="w-3 h-3" /> Rejected
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {r.items.map((it, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700"
                      >
                        {it.productName}: <strong className="ml-1">{it.requestedQty}</strong>
                      </span>
                    ))}
                  </div>

                  {r.notes && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 italic break-words">Note: {r.notes}</p>
                  )}

                  {r.status === "FULFILLED" && (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Loaded: {r.totalLoaded} cyl by {r.fulfilledBy?.name || "Godown"}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <button onClick={() => setViewModal(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200">
                      <Eye className="w-3.5 h-3.5" /> View
                    </button>
                    {isPendingRow && (
                      <>
                        <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400">
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                        <button onClick={() => handleApprove(r.id)} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-600 font-semibold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Delivery Boy</th>
                  <th className="py-3 px-4">Requested Products</th>
                  <th className="py-3 px-4 text-right">Total Qty</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Godown Loading / Review</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-zinc-700">
                {filtered.map((r) => {
                  const isPendingRow = r.status === "PENDING";
                  return (
                    <tr key={r.id} className="hover:bg-zinc-50/80 transition">
                      <td className="py-3 px-4 font-semibold text-zinc-900 whitespace-nowrap">
                        {formatDate(new Date(r.date))}
                        <div className="text-[10px] font-normal text-zinc-400">
                          {formatDateTime(new Date(r.createdAt))}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-zinc-900">{r.requestedBy.name}</p>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                            Trip #{r.tripNumber || 1}
                          </span>
                          {r.isDirectFill && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                              Direct Fill
                            </span>
                          )}
                        </div>
                        {r.requestedBy.phone && (
                          <p className="text-[11px] text-zinc-400">{r.requestedBy.phone}</p>
                        )}
                      </td>

                      <td className="py-3 px-4 max-w-xs">
                        <div className="flex flex-wrap gap-1">
                          {r.items.map((it, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-100 text-zinc-800 border border-zinc-200"
                            >
                              {it.productName}: <strong>{it.requestedQty}</strong>
                            </span>
                          ))}
                        </div>
                        {r.notes && (
                          <p className="text-[11px] text-zinc-500 mt-1 italic line-clamp-1">
                            Note: {r.notes}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-bold text-blue-700 text-sm whitespace-nowrap">
                        {r.totalRequested} cyl
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {r.status === "PENDING" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3 h-3 animate-pulse" /> Pending
                          </span>
                        )}
                        {r.status === "APPROVED" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                            <CheckCircle2 className="w-3 h-3" /> Approved
                          </span>
                        )}
                        {r.status === "FULFILLED" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Truck className="w-3 h-3" /> Fulfilled
                          </span>
                        )}
                        {r.status === "REJECTED" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                            <XCircle className="w-3 h-3" /> Rejected
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs text-zinc-600">
                        {r.status === "FULFILLED" ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-emerald-700">
                              Loaded: {r.totalLoaded} cyl by {r.fulfilledBy?.name || "Godown"}
                            </div>
                            {r.fuelLitres != null && (
                              <div className="text-[11px] text-zinc-500">
                                Fuel: {r.fuelLitres}L (₹{r.fuelAmount || 0})
                              </div>
                            )}
                          </div>
                        ) : r.isDirectFill || r.tripLogId ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-purple-700">
                              Direct Loaded: {r.totalLoaded ?? r.totalRequested} cyl by {r.fulfilledBy?.name || "Godown"}
                            </div>
                            <div className="text-[10px] text-zinc-500">Already loaded on vehicle — awaiting approval</div>
                          </div>
                        ) : r.reviewedBy ? (
                          <div>
                            Approved by <strong className="text-zinc-800">{r.reviewedBy.name}</strong>
                          </div>
                        ) : (
                          <span className="text-zinc-400">Needs review</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setViewModal(r)}
                            className="p-1.5 text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 rounded-md transition border border-zinc-200"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {isPendingRow && (
                            <>
                              <button
                                onClick={() => handleApprove(r.id)}
                                disabled={isPending}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-md transition"
                                title="Approve Request"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                              </button>

                              <button
                                onClick={() => {
                                  setRejectModal(r);
                                  setRejectNote("");
                                }}
                                disabled={isPending}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-md transition"
                                title="Reject Request"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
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
          </>
        )}
      </div>

      {/* Reject Reason Modal */}
      {rejectModal && (
        <Modal
          isOpen={true}
          onClose={() => setRejectModal(null)}
          title="Reject Delivery Load Request"
        >
          <div className="space-y-4 text-sm">
            <p className="text-xs text-zinc-600">
              You are rejecting the load request for{" "}
              <strong>{rejectModal.requestedBy.name}</strong> ({rejectModal.totalRequested} cylinders on{" "}
              {formatDate(new Date(rejectModal.date))}).
            </p>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Reason for Rejection <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. Godown stock insufficient, vehicle maintenance today, duplicate request..."
                className="w-full text-xs p-2.5 border border-zinc-300 rounded-lg focus:ring-2 focus:ring-rose-500 focus:outline-none"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending || !rejectNote.trim()}
                onClick={handleReject}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition disabled:opacity-50"
              >
                {isPending ? "Rejecting..." : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* View Detail Modal */}
      {viewModal && (
        <Modal
          isOpen={true}
          onClose={() => setViewModal(null)}
          title="Delivery Load Request Details"
        >
          <div className="space-y-4 text-sm">
            <div className="flex justify-between items-start pb-3 border-b border-zinc-200">
              <div>
                <p className="font-bold text-zinc-900">{viewModal.requestedBy.name}</p>
                <p className="text-xs text-zinc-500">
                  Date: {formatDate(new Date(viewModal.date))} • Total: {viewModal.totalRequested} cylinders
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-800">
                {viewModal.status}
              </span>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase text-zinc-500 mb-2">Requested Products</h4>
              <div className="border border-zinc-200 rounded-lg divide-y divide-zinc-200">
                {viewModal.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between px-3 py-2 text-xs">
                    <span className="font-medium text-zinc-800">{it.productName}</span>
                    <span className="font-bold text-zinc-900">{it.requestedQty} cyl</span>
                  </div>
                ))}
              </div>
              {viewModal.notes && (
                <p className="text-xs text-zinc-500 mt-2 bg-zinc-50 p-2 rounded border border-zinc-200">
                  <strong>Notes:</strong> {viewModal.notes}
                </p>
              )}
            </div>

            {viewModal.status === "FULFILLED" && (
              <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-200 space-y-2 text-xs">
                <div className="flex justify-between font-bold text-emerald-900">
                  <span>Godown Vehicle Loading Summary</span>
                  <span>{viewModal.totalLoaded} cylinders loaded</span>
                </div>

                {viewModal.fulfilledItems && (
                  <div className="bg-white rounded border border-emerald-200 divide-y divide-emerald-200">
                    {viewModal.fulfilledItems.map((fit, idx) => (
                      <div key={idx} className="flex justify-between px-2.5 py-1.5">
                        <span>{fit.productName}</span>
                        <strong className="text-emerald-700">{fit.loadedQty} loaded</strong>
                      </div>
                    ))}
                  </div>
                )}

                {viewModal.fuelLitres != null && (
                  <p className="text-emerald-900">
                    Vehicle Fuel: <strong>{viewModal.fuelLitres} L</strong> ({viewModal.fuelType || "Fuel"}) - ₹{viewModal.fuelAmount || 0}
                  </p>
                )}

                {viewModal.fulfilledBy && (
                  <p className="text-emerald-800">
                    Fulfilled by: <strong>{viewModal.fulfilledBy.name}</strong> on{" "}
                    {viewModal.fulfilledAt ? formatDateTime(new Date(viewModal.fulfilledAt)) : ""}
                  </p>
                )}
              </div>
            )}

            {viewModal.status === "PENDING" && (
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
                <button
                  onClick={() => {
                    const req = viewModal;
                    setViewModal(null);
                    setRejectModal(req);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition"
                >
                  Reject
                </button>
                <button
                  onClick={() => handleApprove(viewModal.id)}
                  disabled={isPending}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition"
                >
                  Approve Request
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

// ─── Godown Day End Approvals Section ─────────────────────────────────────────

function GodownDayEndSection({
  reports,
  role,
  onUpdate,
}: {
  reports: GodownDayEndReportDTO[];
  role: string;
  onUpdate: (r: GodownDayEndReportDTO) => void;
}) {
  const [filter, setFilter] = useState<string>("ALL");
  const [viewReport, setViewReport] = useState<GodownDayEndReportDTO | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [isPending, startTransition] = useTransition();

  const filtered = reports.filter((r) => (filter === "ALL" ? true : r.status === filter));

  const handleAction = (
    reportId: string,
    action: "MANAGER_VERIFY" | "ADMIN_APPROVE" | "CORRECTION_NEEDED"
  ) => {
    startTransition(async () => {
      const res = await reviewGodownDayEndReport({ reportId, action, note: noteInput });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (res.report) {
        onUpdate(res.report);
        if (viewReport?.id === res.report.id) {
          setViewReport(res.report);
        }
        setNoteInput("");
        toast.success("Godown Day End updated cleanly!");
      }
    });
  };

  return (
    <>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {["ALL", "PENDING", "MANAGER_VERIFIED", "APPROVED", "CORRECTION_NEEDED"].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              filter === f
                ? "bg-slate-800 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f === "ALL" ? "All" : f.replace(/_/g, " ")}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Submitted By</th>
                <th className="px-4 py-3 text-right">Godown (F/E)</th>
                <th className="px-4 py-3 text-right">Vehicles (F/E)</th>
                <th className="px-4 py-3 text-right">Other (F/E)</th>
                <th className="px-4 py-3 text-right">Total (F/E)</th>
                <th className="px-4 py-3 text-right">Variance</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-400">
                    No Godown Day End reports match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-bold text-slate-800">{formatDate(r.dateKey)}</td>
                    <td className="px-4 py-3 text-slate-600">{r.submittedBy.name}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {r.godownFilledTotal} / {r.godownEmptyTotal}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-indigo-700">
                      {r.vehicleFilledTotal} / {r.vehicleEmptyTotal}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-purple-700">
                      {r.otherFilledTotal} / {r.otherEmptyTotal}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {r.totalDeclaredFilled} / {r.totalDeclaredEmpty}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {r.filledVariance === 0 && r.emptyVariance === 0 ? (
                        <span className="text-emerald-700">Matched</span>
                      ) : (
                        <span className="text-rose-700">
                          {r.filledVariance >= 0 ? `+${r.filledVariance}` : r.filledVariance}F,{" "}
                          {r.emptyVariance >= 0 ? `+${r.emptyVariance}` : r.emptyVariance}E
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setViewReport(r);
                          setNoteInput("");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold"
                      >
                        <Eye className="w-3.5 h-3.5" /> Review
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {viewReport && (
        <Modal
          open={!!viewReport}
          onClose={() => setViewReport(null)}
          title={`Godown Day End — ${formatDate(viewReport.dateKey)}`}
          size="xl"
        >
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div>
                <p className="font-bold text-slate-800">
                  Submitted by {viewReport.submittedBy.name} · {formatDateTime(viewReport.submittedAt)}
                </p>
                {viewReport.keeperNotes && (
                  <p className="text-slate-600 mt-1">Notes: {viewReport.keeperNotes}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={viewReport.status} />
                <ExportActions
                  onExportPDF={() => exportGodownDayEndPDF(viewReport)}
                  onExportExcel={() => exportGodownDayEndExcel(viewReport)}
                  pdfLabel="PDF"
                  excelLabel="Excel"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
                    <th className="px-3.5 py-2.5">Type</th>
                    <th className="px-3.5 py-2.5">Location</th>
                    <th className="px-3.5 py-2.5">Cylinder</th>
                    <th className="px-3.5 py-2.5 text-right">Full</th>
                    <th className="px-3.5 py-2.5 text-right">Empty</th>
                    <th className="px-3.5 py-2.5 text-right">Damaged</th>
                    <th className="px-3.5 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewReport.entries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3.5 py-2 font-bold">{e.locationType}</td>
                      <td className="px-3.5 py-2 font-semibold text-slate-800">{e.locationLabel}</td>
                      <td className="px-3.5 py-2">{e.productName}</td>
                      <td className="px-3.5 py-2 text-right font-mono font-bold text-emerald-700">{e.filledQty}</td>
                      <td className="px-3.5 py-2 text-right font-mono font-bold text-amber-700">{e.emptyQty}</td>
                      <td className="px-3.5 py-2 text-right font-mono text-rose-700">{e.damagedQty}</td>
                      <td className="px-3.5 py-2 text-slate-500">{e.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {viewReport.status !== "APPROVED" && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Optional verification / correction note..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                {role === "MANAGER" && viewReport.status === "PENDING" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "MANAGER_VERIFY")}
                    className="px-4 py-2 rounded-xl bg-blue-700 text-white font-bold hover:bg-blue-800"
                  >
                    Verify (Manager)
                  </button>
                )}
                {role === "ADMIN" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "ADMIN_APPROVE")}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700"
                  >
                    Final Approve (Admin)
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleAction(viewReport.id, "CORRECTION_NEEDED")}
                  className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold hover:bg-orange-700"
                >
                  Correction Needed
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

// ─── Cashier Verification Reports Section ─────────────────────────────────────

function CashierReportsSection({
  reports,
  role,
  onUpdate,
}: {
  reports: CashierVerificationReportDTO[];
  role: string;
  onUpdate: (updated: CashierVerificationReportDTO) => void;
}) {
  const [filter, setFilter] = useState<string>("ALL");
  const [viewReport, setViewReport] = useState<CashierVerificationReportDTO | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [isPending, startTransition] = useTransition();

  const filtered = reports.filter((r) => {
    if (filter === "ALL") return true;
    if (filter === "EDITED") return r.hadEdits;
    return r.status === filter;
  });

  const handleAction = (
    reportId: string,
    action: "MANAGER_ACKNOWLEDGE" | "ADMIN_APPROVE" | "CORRECTION_NEEDED"
  ) => {
    startTransition(async () => {
      const res = await reviewCashierVerificationReport({
        reportId,
        action,
        note: noteInput.trim() || undefined,
      });
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }

      if (viewReport && viewReport.id === reportId) {
        const nextStatus =
          action === "ADMIN_APPROVE"
            ? "ADMIN_APPROVED"
            : action === "MANAGER_ACKNOWLEDGE"
            ? "MANAGER_ACKNOWLEDGED"
            : "CORRECTION_NEEDED";
        const updated: CashierVerificationReportDTO = {
          ...viewReport,
          status: nextStatus,
          ...(role === "MANAGER" ? { managerNote: noteInput.trim() || null } : { adminNote: noteInput.trim() || null }),
        };
        onUpdate(updated);
        setViewReport(null);
      }
      setNoteInput("");
      toast.success("Cashier report updated cleanly!");
    });
  };

  return (
    <>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {["ALL", "SUBMITTED", "EDITED", "MANAGER_ACKNOWLEDGED", "ADMIN_APPROVED", "CORRECTION_NEEDED"].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              filter === f
                ? "bg-slate-800 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f === "ALL" ? "All" : f === "EDITED" ? "With Edits" : f.replace(/_/g, " ")}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Cashier</th>
                <th className="px-4 py-3 text-right">Cash Verified</th>
                <th className="px-4 py-3 text-right">Digital / UPI</th>
                <th className="px-4 py-3 text-right">Udhari</th>
                <th className="px-4 py-3 text-right">Grand Total</th>
                <th className="px-4 py-3 text-center">Edits</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-400">
                    No Cashier verification reports match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-bold text-slate-800">{formatDate(r.dateKey)}</td>
                    <td className="px-4 py-3 text-slate-600">{r.submittedBy.name}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                      {formatCurrency(r.verifiedCashOnHand)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-indigo-700">
                      {formatCurrency(r.verifiedOnlineTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatCurrency(r.verifiedUdhariTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(r.grandVerifiedTotal)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.hadEdits ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          Edited
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                          Exact Match
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setViewReport(r);
                          setNoteInput("");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {viewReport && (
        <Modal
          open={!!viewReport}
          onClose={() => setViewReport(null)}
          title={`Cashier Payment Verification — ${formatDate(viewReport.dateKey)}`}
          size="xl"
        >
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div>
                <p className="font-bold text-slate-800">
                  Verified by {viewReport.submittedBy.name} · {formatDateTime(viewReport.submittedAt)}
                </p>
                {viewReport.hadEdits && (
                  <p className="text-amber-800 font-semibold mt-1">
                    Discrepancy Edit Reason: {viewReport.editReason || "Numbers adjusted from Manager baseline"}
                  </p>
                )}
                {viewReport.cashierNotes && (
                  <p className="text-slate-600 mt-0.5">Cashier Notes: {viewReport.cashierNotes}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={viewReport.status} />
                <ExportActions
                  onExportPDF={() => exportCashierReportPDF(viewReport)}
                  onExportExcel={() => exportCashierReportExcel(viewReport)}
                  pdfLabel="PDF"
                  excelLabel="Excel"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] font-bold text-emerald-700 uppercase">Verified Cash</div>
                <div className="text-sm font-black text-emerald-950">{formatCurrency(viewReport.verifiedCashOnHand)}</div>
                {viewReport.managerSnapshot && viewReport.managerSnapshot.cashOnHand !== viewReport.verifiedCashOnHand && (
                  <div className="text-[10px] text-amber-700">Mgr: {formatCurrency(viewReport.managerSnapshot.cashOnHand)}</div>
                )}
              </div>
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                <div className="text-[10px] font-bold text-indigo-700 uppercase">Digital / UPI</div>
                <div className="text-sm font-black text-indigo-950">{formatCurrency(viewReport.verifiedOnlineTotal)}</div>
                {viewReport.managerSnapshot && viewReport.managerSnapshot.totalOnlinePayment !== viewReport.verifiedOnlineTotal && (
                  <div className="text-[10px] text-amber-700">Mgr: {formatCurrency(viewReport.managerSnapshot.totalOnlinePayment)}</div>
                )}
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-[10px] font-bold text-amber-700 uppercase">Udhari / Pending</div>
                <div className="text-sm font-black text-amber-950">
                  {formatCurrency(viewReport.verifiedUdhariTotal)} / {formatCurrency(viewReport.verifiedPendingTotal)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 text-white">
                <div className="text-[10px] font-bold text-slate-300 uppercase">Grand Verified</div>
                <div className="text-sm font-black text-emerald-300">{formatCurrency(viewReport.grandVerifiedTotal)}</div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
                    <th className="px-3.5 py-2.5">Method</th>
                    <th className="px-3.5 py-2.5 text-right">Manager Approved</th>
                    <th className="px-3.5 py-2.5 text-right">Cashier Verified</th>
                    <th className="px-3.5 py-2.5 text-center">Checkmark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-3.5 py-2 font-bold">Physical Cash</td>
                    <td className="px-3.5 py-2 text-right font-mono">
                      {viewReport.managerSnapshot ? formatCurrency(viewReport.managerSnapshot.cashOnHand) : "—"}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono font-bold">
                      {formatCurrency(viewReport.verifiedCashOnHand)}
                    </td>
                    <td className="px-3.5 py-2 text-center font-bold text-emerald-700">
                      {viewReport.paymentMethodChecks?.cash ? "✓ Verified" : "Pending"}
                    </td>
                  </tr>
                  {(viewReport.onlineBreakdown ?? []).map((item) => {
                    const prev = viewReport.managerSnapshot?.onlineBreakdown?.find(
                      (b) => b.mode.toLowerCase() === item.mode.toLowerCase()
                    )?.amount;
                    return (
                      <tr key={item.mode}>
                        <td className="px-3.5 py-2 font-bold">{item.mode}</td>
                        <td className="px-3.5 py-2 text-right font-mono">
                          {prev !== undefined ? formatCurrency(prev) : "—"}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono font-bold text-indigo-700">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="px-3.5 py-2 text-center font-bold text-emerald-700">
                          {viewReport.paymentMethodChecks?.[item.mode] ? "✓ Verified" : "Pending"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {viewReport.status !== "ADMIN_APPROVED" && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Optional acknowledgement / approval / correction note..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                {role === "MANAGER" && viewReport.status === "SUBMITTED" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "MANAGER_ACKNOWLEDGE")}
                    className="px-4 py-2 rounded-xl bg-blue-700 text-white font-bold hover:bg-blue-800"
                  >
                    Acknowledge (Manager)
                  </button>
                )}
                {role === "ADMIN" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "ADMIN_APPROVE")}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700"
                  >
                    Final Approve (Admin)
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleAction(viewReport.id, "CORRECTION_NEEDED")}
                  className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold hover:bg-orange-700"
                >
                  Correction Needed
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

