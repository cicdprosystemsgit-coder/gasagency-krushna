"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn, formatCurrency, formatDate, formatDateTime, ROLE_LABELS } from "@/lib/utils";
import {
  CheckCircle2, XCircle, RotateCcw, Eye, BookOpen,
  Wallet, ShieldCheck, Clock, Send, CalendarDays, AlertTriangle,
  ArrowLeft, Warehouse, ClipboardCheck,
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
import { reviewDeliveryCountRequest } from "@/app/actions/delivery-count-requests";
import { toast } from "sonner";
import { Receipt, Truck } from "lucide-react";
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

export interface EmployeeExpenseItem {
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

export interface Summary {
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

export interface SalaryRequest {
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

export interface LeaveRequest {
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
  CASUAL:    { label: "Casual Leave",    color: "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30" },
  SICK:      { label: "Sick Leave",      color: "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30" },
  EARNED:    { label: "Earned Leave",    color: "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30" },
  HALF_DAY:  { label: "Half Day",        color: "bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30" },
  EMERGENCY: { label: "Emergency Leave", color: "bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30" },
  MATERNITY: { label: "Maternity Leave", color: "bg-pink-50 text-pink-700 border border-pink-200 dark:bg-pink-500/15 dark:text-pink-300 dark:border-pink-500/30" },
  PATERNITY: { label: "Paternity Leave", color: "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30" },
  UNPAID:    { label: "Unpaid Leave",    color: "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
};

const TYPE_COLORS: Record<string, string> = {
  SALARY:           "bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
  DRAWING:          "bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30",
  ADVANCE:          "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  ADVANCE_RECOVERY: "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  BONUS:            "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
};

const REQUEST_STATUS: Record<string, { label: string; chip: string }> = {
  PENDING:          { label: "Pending Manager",  chip: "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30" },
  MANAGER_APPROVED: { label: "Manager Approved", chip: "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30" },
  APPROVED:         { label: "Approved",         chip: "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30" },
  REJECTED:         { label: "Rejected",         chip: "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30" },
};

const VALID_APPROVAL_TABS = [
  "daily",
  "delivery",
  "godown-day-end",
  "cashier-reports",
  "salary",
  "leave",
  "expense",
] as const;

type ApprovalTab = (typeof VALID_APPROVAL_TABS)[number];

const TAB_ALIASES: Record<string, ApprovalTab> = {
  daily: "daily",
  summaries: "daily",
  delivery: "delivery",
  "delivery-requests": "delivery",
  loads: "delivery",
  "godown-day-end": "godown-day-end",
  "cashier-reports": "cashier-reports",
  cashier: "cashier-reports",
  salary: "salary",
  salaries: "salary",
  leave: "leave",
  leaves: "leave",
  expense: "expense",
  expenses: "expense",
};

const APPROVAL_SECTION_META: Record<
  ApprovalTab,
  {
    label: string;
    shortLabel: string;
    tag: string;
    accentHex: string;
    badgeClass: string;
    borderTopClass: string;
  }
> = {
  daily: {
    label: "Daily Summaries",
    shortLabel: "Summaries",
    tag: "SUMMARY",
    accentHex: "#10B981",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    borderTopClass: "border-t-emerald-500",
  },
  delivery: {
    label: "Delivery Loads",
    shortLabel: "Loads",
    tag: "LOAD",
    accentHex: "#06B6D4",
    badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30",
    borderTopClass: "border-t-cyan-500",
  },
  "godown-day-end": {
    label: "Godown Day End",
    shortLabel: "Godown",
    tag: "GODOWN",
    accentHex: "#14B8A6",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30",
    borderTopClass: "border-t-teal-500",
  },
  "cashier-reports": {
    label: "Cashier Reports",
    shortLabel: "Cashier",
    tag: "CASHIER",
    accentHex: "#6366F1",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
    borderTopClass: "border-t-indigo-500",
  },
  salary: {
    label: "Salary Requests",
    shortLabel: "Salary",
    tag: "SALARY",
    accentHex: "#8B5CF6",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
    borderTopClass: "border-t-violet-500",
  },
  leave: {
    label: "Leave Requests",
    shortLabel: "Leaves",
    tag: "LEAVE",
    accentHex: "#3B82F6",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    borderTopClass: "border-t-blue-500",
  },
  expense: {
    label: "Expense Requests",
    shortLabel: "Expenses",
    tag: "EXPENSE",
    accentHex: "#F59E0B",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    borderTopClass: "border-t-amber-500",
  },
};

function getSalaryStatusMeta(r: SalaryRequest): { label: string; chip: string } {
  if (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role)) {
    return {
      label: "Pending Admin",
      chip: "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    };
  }
  return REQUEST_STATUS[r.status] ?? {
    label: r.status,
    chip: "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  };
}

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
  const rawParamTab = searchParams.get("tab")?.toLowerCase() ?? null;
  const resolvedParamTab: ApprovalTab | null =
    rawParamTab && rawParamTab in TAB_ALIASES ? TAB_ALIASES[rawParamTab] : null;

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
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, VALID_APPROVAL_TABS);

  const pendingSummaries = summaries.filter((s) => s.status === "PENDING").length;
  const pendingSalary = salaryRequests.filter((r) =>
    role === "ADMIN"
      ? r.status === "PENDING" || r.status === "MANAGER_APPROVED"
      : r.status === "PENDING"
  ).length;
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

  const badgeByTab: Record<ApprovalTab, number> = {
    daily: pendingSummaries,
    delivery: pendingDelivery,
    "godown-day-end": pendingGodownDayEnd,
    "cashier-reports": pendingCashierReports,
    salary: pendingSalary,
    leave: pendingLeave,
    expense: pendingExpense,
  };

  const totalPendingAll = VALID_APPROVAL_TABS.reduce(
    (sum, tab) => (isTabAllowed(tab) ? sum + badgeByTab[tab] : sum),
    0
  );

  const dashboardHref = role === "MANAGER" ? "/manager" : "/admin";

  const tabItems: Array<{ id: ApprovalTab; icon: typeof BookOpen }> = [
    { id: "daily", icon: BookOpen },
    { id: "delivery", icon: Truck },
    { id: "godown-day-end", icon: Warehouse },
    { id: "cashier-reports", icon: ClipboardCheck },
    { id: "salary", icon: Wallet },
    { id: "leave", icon: CalendarDays },
    { id: "expense", icon: Receipt },
  ];

  return (
    <>
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Approvals Hub" />
      ) : (
      <div className="space-y-4">
      {/* Enterprise Header Strip + Section Summary Cards */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono tabular-nums">
              <span
                className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  totalPendingAll > 0 ? "bg-amber-500" : "bg-emerald-500"
                )}
              />
              {totalPendingAll} OPEN REQUEST{totalPendingAll === 1 ? "" : "S"}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Select a color-coded category below to jump straight to pending approvals.
            </span>
          </div>
          <Link
            href={dashboardHref}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {tabItems
            .filter(({ id }) => isTabAllowed(id))
            .map(({ id, icon: Icon }) => {
              const meta = APPROVAL_SECTION_META[id];
              const count = badgeByTab[id];
              const isActive = effectiveTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={cn(
                    "text-left rounded-md border p-2.5 transition-colors border-t-2",
                    meta.borderTopClass,
                    isActive
                      ? "border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/70 shadow-xs"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={cn(
                        "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border",
                        meta.badgeClass
                      )}
                    >
                      {meta.tag}
                    </span>
                    <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 leading-none">
                    {count}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-1">
                    {meta.shortLabel}
                  </p>
                </button>
              );
            })}
        </div>
      </div>

      {/* Enterprise Underline Tab Bar */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-5 overflow-x-auto scrollbar-none px-1">
        {tabItems
          .filter(({ id }) => isTabAllowed(id))
          .map(({ id }) => {
            const meta = APPROVAL_SECTION_META[id];
            return (
              <TabBtn
                key={id}
                label={meta.label}
                badge={badgeByTab[id]}
                badgeClass={meta.badgeClass}
                active={effectiveTab === id}
                onClick={() => setActiveTab(id)}
              />
            );
          })}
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
      </div>
      )}
    </>
  );
}

// ─── Tab button ───────────────────────────────────────────────────────────────

function TabBtn({
  label, badge, badgeClass, active, onClick,
}: {
  label: string; badge: number; badgeClass: string; active: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative pb-2.5 pt-1 text-xs sm:text-[13px] font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors border-b-2",
        active
          ? "text-slate-900 dark:text-white font-semibold border-[var(--color-primary)]"
          : "text-slate-500 dark:text-slate-400 border-transparent hover:text-slate-800 dark:hover:text-slate-200"
      )}
    >
      <span>{label}</span>
      {badge > 0 && (
        <span
          className={cn(
            "font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded border",
            badgeClass
          )}
        >
          {badge > 99 ? "99+" : badge}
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
        toast.success(
          action === "REJECT"
            ? "Daily summary rejected."
            : action === "CORRECTION_NEEDED"
            ? "Sent back for correction."
            : "Daily summary approved."
        );
      } else {
        toast.error("Failed to update daily summary.");
      }
    });
  }

  return (
    <>
      {/* Filter bar */}
      <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {SUMMARY_FILTERS.map((f) => {
            const count = f === "ALL" ? summaries.length : summaries.filter((s) => s.status === f).length;
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "h-8 px-3 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5",
                  active
                    ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                )}
              >
                <span>{f.replace("_", " ")}</span>
                <span className={cn("font-mono text-[10px] px-1 rounded", active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          {filtered.length} submissions
        </span>
      </div>

      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <BookOpen className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-[13px] text-slate-400 dark:text-slate-500">
                No {filter === "ALL" ? "" : filter.toLowerCase().replace(/_/g, " ")} submissions
              </p>
            </div>
          ) : filtered.map((s) => (
            <div key={`mob-sum-${s.id}`} className="p-3.5 space-y-2.5 border-l-2 border-l-emerald-500">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ background: "var(--color-primary)" }}>
                    {s.submittedBy.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border", APPROVAL_SECTION_META.daily.badgeClass)}>
                        SUMMARY
                      </span>
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{s.submittedBy.name}</p>
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[s.submittedBy.role] ?? s.submittedBy.role}</p>
                  </div>
                </div>
                <StatusBadge status={s.status} />
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Submitted</p>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5 font-mono text-[11px]">{formatDateTime(s.createdAt)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Approvals</p>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                    {s.approvedByAdmin ? `Admin: ${s.approvedByAdmin.name}` : s.approvedByManager ? `Mgr: ${s.approvedByManager.name}` : "Pending"}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                <button onClick={() => setViewSummary(s)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Eye className="w-3.5 h-3.5" /> View
                </button>
                {s.status === "PENDING" && (
                  <>
                    <button onClick={() => doAction(s.id, "CORRECTION_NEEDED")} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                      <RotateCcw className="w-3.5 h-3.5" /> Fix
                    </button>
                    <button onClick={() => { setRejectId(s.id); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button onClick={() => doAction(s.id, role === "MANAGER" ? "MANAGER_APPROVE" : "ADMIN_APPROVE")} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Submitted</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Manager</th>
                <th className="py-2.5 px-4">Admin</th>
                <th className="py-2.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="py-14 text-center">
                  <BookOpen className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-[13px] text-slate-400 dark:text-slate-500">
                    No {filter === "ALL" ? "" : filter.toLowerCase().replace(/_/g, " ")} submissions
                  </p>
                </td></tr>
              ) : filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-emerald-500">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0" style={{ background: "var(--color-primary)" }}>
                        {s.submittedBy.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 block truncate">{s.submittedBy.name}</span>
                        <span className={cn("inline-block text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border mt-0.5", APPROVAL_SECTION_META.daily.badgeClass)}>
                          SUMMARY
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-[12px] text-slate-500 dark:text-slate-400">{ROLE_LABELS[s.submittedBy.role] ?? s.submittedBy.role}</td>
                  <td className="py-3 px-4 text-[12px] font-mono text-slate-500 dark:text-slate-400">{formatDateTime(s.createdAt)}</td>
                  <td className="py-3 px-4"><StatusBadge status={s.status} /></td>
                  <td className="py-3 px-4 text-[12px]">
                    {s.approvedByManager
                      ? <span className="text-emerald-600 dark:text-emerald-400 font-medium">✓ {s.approvedByManager.name}</span>
                      : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-3 px-4 text-[12px]">
                    {s.approvedByAdmin
                      ? <span className="text-emerald-600 dark:text-emerald-400 font-medium">✓ {s.approvedByAdmin.name}</span>
                      : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => setViewSummary(s)}
                        title="View details"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {s.status === "PENDING" && (
                        <>
                          <button
                            onClick={() => doAction(s.id, role === "MANAGER" ? "MANAGER_APPROVE" : "ADMIN_APPROVE")}
                            disabled={isPending}
                            title="Approve"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => doAction(s.id, "CORRECTION_NEEDED")}
                            disabled={isPending}
                            title="Send back for correction"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { setRejectId(s.id); setRejectNote(""); }}
                            disabled={isPending}
                            title="Reject"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                          >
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
                <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{viewSummary.submittedBy.name}</p>
                <p className="text-[12px] mt-0.5 text-slate-500 dark:text-slate-400">{ROLE_LABELS[viewSummary.submittedBy.role]} · {formatDate(viewSummary.date)}</p>
              </div>
              <StatusBadge status={viewSummary.status} />
            </div>
            <div className="rounded-md p-3.5 font-mono text-[12px] overflow-auto bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 max-h-[220px] text-slate-700 dark:text-slate-300">
              {JSON.stringify(viewSummary.summaryData, null, 2)}
            </div>
            {viewSummary.managerNote && (
              <div className="text-[13px] px-3 py-2.5 rounded-md bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300">
                <strong>Manager note:</strong> {viewSummary.managerNote}
              </div>
            )}
            {viewSummary.status === "PENDING" && (
              <div className="flex gap-2 pt-1">
                <button onClick={() => { doAction(viewSummary.id, role === "MANAGER" ? "MANAGER_APPROVE" : "ADMIN_APPROVE"); setViewSummary(null); }}
                  className="btn flex-1 justify-center bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600">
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

  const filtered = requests
    .filter((r) => {
      if (filter === "ALL") return true;
      if (filter === "PENDING") {
        if (isAdmin) {
          return r.status === "PENDING" || r.status === "MANAGER_APPROVED";
        }
        return r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role);
      }
      return r.status === filter;
    })
    .sort((a, b) => {
      if (!isAdmin || filter !== "PENDING") return 0;
      const aReady = a.status === "MANAGER_APPROVED" || ["MANAGER", "ADMIN"].includes(a.requestedBy.role) ? 0 : 1;
      const bReady = b.status === "MANAGER_APPROVED" || ["MANAGER", "ADMIN"].includes(b.requestedBy.role) ? 0 : 1;
      return aReady - bReady;
    });

  const adminReadyCount = requests.filter(
    (r) => r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role))
  ).length;
  const awaitingManagerCount = requests.filter(
    (r) => r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role)
  ).length;

  const pendingTotal = requests
    .filter((r) => r.status === "PENDING" || r.status === "MANAGER_APPROVED")
    .reduce((s, r) => s + r.amount, 0);

  async function handleApprove(id: string) {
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
      if ("error" in result && result.error) { toast.error(result.error); return; }
      if ("request" in result && result.request) {
        onUpdate(result.request as unknown as SalaryRequest);
        toast.success(isAdmin ? "Salary request approved & processed." : "Salary request cleared for Admin approval.");
      }
    });
  }

  function handleReject() {
    if (!rejectModal) return;
    if (!rejectNote.trim()) { toast.error("Please enter a reason for rejection."); return; }
    startTransition(async () => {
      const result = isAdmin
        ? await rejectSalaryRequest(rejectModal.id, rejectNote.trim())
        : await managerRejectSalaryRequest(rejectModal.id, rejectNote.trim());
      if ("error" in result && result.error) { toast.error(result.error); return; }
      if ("request" in result && result.request) {
        onUpdate(result.request as unknown as SalaryRequest);
        setRejectModal(null);
        setRejectNote("");
        toast.success("Salary request rejected.");
      }
    });
  }

  return (
    <>
      {/* Summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: "Pending Queue",  val: requests.filter((r) => r.status === "PENDING" || r.status === "MANAGER_APPROVED").length, border: "border-t-amber-500", text: "text-amber-600 dark:text-amber-400" },
          { label: "Approved", val: requests.filter((r) => r.status === "APPROVED").length, border: "border-t-emerald-500", text: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected", val: requests.filter((r) => r.status === "REJECTED").length, border: "border-t-rose-500", text: "text-rose-600 dark:text-rose-400" },
          { label: "Pending ₹", val: formatCurrency(pendingTotal), border: "border-t-violet-500", text: "text-violet-600 dark:text-violet-400" },
        ].map(({ label, val, border, text }) => (
          <div key={label} className={cn("rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 border-t-2", border)}>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">{label}</p>
            <p className={cn("text-xl font-bold font-mono tabular-nums", text)}>{val}</p>
          </div>
        ))}
      </div>

      {/* Admin info banner */}
      {isAdmin && (adminReadyCount > 0 || awaitingManagerCount > 0) && filter === "PENDING" && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg mb-4 bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30">
          <ShieldCheck className="w-4 h-4 shrink-0 text-violet-600 dark:text-violet-400" />
          <p className="text-[13px] text-violet-900 dark:text-violet-200">
            {adminReadyCount > 0 && (
              <span>
                <strong>{adminReadyCount} ready</strong> for your final approval.{" "}
              </span>
            )}
            {awaitingManagerCount > 0 && (
              <span>
                <strong>{awaitingManagerCount} employee request{awaitingManagerCount > 1 ? "s" : ""}</strong> awaiting manager sign-off before final approval.
              </span>
            )}
          </p>
        </div>
      )}

      {/* Manager info banner */}
      {!isAdmin && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg mb-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
          <Send className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-[13px] text-amber-900 dark:text-amber-200">
            Staff requests require your initial verification before Admin processes final payment.
          </p>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-1.5 mb-4 flex-wrap">
        {SALARY_FILTERS.map((f) => {
          const count =
            f === "ALL"
              ? requests.length
              : f === "PENDING" && isAdmin
              ? requests.filter((r) => r.status === "PENDING" || r.status === "MANAGER_APPROVED").length
              : requests.filter((r) => r.status === f).length;
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "h-8 px-3 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5",
                active
                  ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              )}
            >
              <span>{f.replace("_", " ")}</span>
              <span className={cn("font-mono text-[10px] px-1 rounded", active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                {count}
              </span>
            </button>
          );
        })}
        <span className="ml-auto text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">{filtered.length} requests</span>
      </div>

      {/* Table */}
      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Wallet className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-[13px] text-slate-400 dark:text-slate-500">
                {filter === "PENDING" ? "No pending requests — all caught up!" : "No requests found"}
              </p>
            </div>
          ) : filtered.map((r) => {
            const stMeta = getSalaryStatusMeta(r);
            const canManagerAct = isManager && r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role);
            const canAdminApprove = isAdmin && (r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role)));
            const canAdminReject = isAdmin && (r.status === "PENDING" || r.status === "MANAGER_APPROVED");
            return (
            <div key={`mob-sal-${r.id}`} className="p-3.5 space-y-2.5 border-l-2 border-l-violet-500">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 bg-violet-600">
                    {r.employee.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border", APPROVAL_SECTION_META.salary.badgeClass)}>
                        SALARY
                      </span>
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{r.employee.name}</p>
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role}</p>
                  </div>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded font-semibold shrink-0 ${stMeta.chip}`}>
                  {stMeta.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Amount</p>
                  <p className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{formatCurrency(r.amount)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Type / Period</p>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                    {r.type.replace(/_/g, " ")}{r.month && r.year ? ` · ${MONTHS[r.month - 1]} ${r.year}` : ""}
                  </p>
                </div>
              </div>

              {(isAdmin || isManager) && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                  <button onClick={() => setViewModal(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  {isAdmin && r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role) && (
                    <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">Awaiting Manager</span>
                  )}
                  {(canManagerAct || canAdminReject) && (
                    <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  )}
                  {(canManagerAct || canAdminApprove) && (
                    <button onClick={() => handleApprove(r.id)} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                  )}
                </div>
              )}
            </div>
          );})}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Period</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4">Remarks</th>
                <th className="py-2.5 px-4">Requested By</th>
                <th className="py-2.5 px-4">Status</th>
                {(isAdmin || isManager) && <th className="py-2.5 px-4 text-center">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={isAdmin || isManager ? 9 : 8} className="py-14 text-center">
                  <Wallet className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-[13px] text-slate-400 dark:text-slate-500">
                    {filter === "PENDING"
                      ? "No pending requests — all caught up!"
                      : "No requests found"}
                  </p>
                </td></tr>
              ) : filtered.map((r) => {
                const stMeta = getSalaryStatusMeta(r);
                const canManagerAct = isManager && r.status === "PENDING" && !["MANAGER", "ADMIN"].includes(r.requestedBy.role);
                const canAdminApprove = isAdmin && (r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role)));
                const canAdminReject = isAdmin && (r.status === "PENDING" || r.status === "MANAGER_APPROVED");
                return (
                <tr key={r.id} className={cn("hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-violet-500", (r.status === "PENDING" || r.status === "MANAGER_APPROVED") && "bg-amber-50/30 dark:bg-amber-500/5")}>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 bg-violet-600">
                        {r.employee.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border", APPROVAL_SECTION_META.salary.badgeClass)}>
                            SALARY
                          </span>
                          <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{r.employee.name}</p>
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${TYPE_COLORS[r.type] ?? "bg-slate-100 text-slate-600"}`}>
                      {r.type.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[12px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {r.month && r.year ? `${MONTHS[r.month - 1]} ${r.year}` : "—"}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <span className="text-[13px] font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatCurrency(r.amount)}</span>
                    {r.type === "SALARY" && Number((r.requestData).advanceRecoveryAmount ?? 0) > 0 && (
                      <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        −{formatCurrency(Number((r.requestData).advanceRecoveryAmount))} adv.
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[12px] max-w-[160px]">
                    <div className="truncate text-slate-600 dark:text-slate-300">{r.remarks ?? "—"}</div>
                    {r.status === "REJECTED" && r.reviewNote && (
                      <div className="text-[11px] mt-0.5 font-medium text-rose-600 dark:text-rose-400">
                        Admin Reason: {r.reviewNote}
                      </div>
                    )}
                    {r.status === "REJECTED" && r.managerReviewNote && (
                      <div className="text-[11px] mt-0.5 font-medium text-amber-600 dark:text-amber-400">
                        Manager Reason: {r.managerReviewNote}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0" style={{ background: "var(--color-primary)" }}>
                        {r.requestedBy.name.charAt(0)}
                      </div>
                      <span className="text-[12px] text-slate-600 dark:text-slate-300">{r.requestedBy.name}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${stMeta.chip}`}>
                        {stMeta.label}
                      </span>
                      {r.reviewedBy && r.status === "APPROVED" && (
                        <p className="text-[10px] mt-0.5 text-slate-400">by {r.reviewedBy.name}</p>
                      )}
                      {r.managerReviewedBy && r.status === "MANAGER_APPROVED" && (
                        <p className="text-[10px] mt-0.5 text-slate-400">by {r.managerReviewedBy.name}</p>
                      )}
                    </div>
                  </td>
                  {(isAdmin || isManager) && (
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setViewModal(r)}
                          title="View details"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {(canManagerAct || canAdminApprove) && (
                          <button
                            onClick={() => handleApprove(r.id)}
                            disabled={isPending}
                            title={isAdmin ? "Approve (Admin)" : "Approve (Manager)"}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(canManagerAct || canAdminReject) && (
                          <button
                            onClick={() => { setRejectModal(r); setRejectNote(""); }}
                            disabled={isPending}
                            title={isAdmin ? "Reject (Admin)" : "Reject (Manager)"}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );})}
            </tbody>
          </table>
        </div>
      </div>

      {/* View detail modal */}
      <Modal open={!!viewModal} onClose={() => setViewModal(null)} title="Salary Request Details" size="md">
        {viewModal && (() => {
          const stMeta = getSalaryStatusMeta(viewModal);
          const canManagerAct = isManager && viewModal.status === "PENDING" && !["MANAGER", "ADMIN"].includes(viewModal.requestedBy.role);
          const canAdminApprove = isAdmin && (viewModal.status === "MANAGER_APPROVED" || (viewModal.status === "PENDING" && ["MANAGER", "ADMIN"].includes(viewModal.requestedBy.role)));
          const canAdminReject = isAdmin && (viewModal.status === "PENDING" || viewModal.status === "MANAGER_APPROVED");
          return (
          <div className="space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{viewModal.employee.name}</p>
                <p className="text-[12px] mt-0.5 text-slate-500 dark:text-slate-400">
                  {ROLE_LABELS[viewModal.employee.role] ?? viewModal.employee.role} · {formatDateTime(viewModal.createdAt)}
                </p>
              </div>
              <span className={`text-[11px] px-2.5 py-1 rounded font-semibold ${stMeta.chip}`}>
                {stMeta.label}
              </span>
            </div>

            {/* Key fields */}
            <div className="rounded-lg divide-y divide-slate-200 dark:divide-slate-700 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              {[
                ["Type",        <span key="type" className={`text-[11px] px-2 py-0.5 rounded font-semibold ${TYPE_COLORS[viewModal.type] ?? ""}`}>{viewModal.type.replace(/_/g, " ")}</span>],
                ["Amount",      <span key="amt" className="font-bold font-mono text-[14px] text-slate-900 dark:text-white">{formatCurrency(viewModal.amount)}</span>],
                ["Period",      viewModal.month && viewModal.year ? `${MONTHS[viewModal.month - 1]} ${viewModal.year}` : "—"],
                ["Requested by", viewModal.requestedBy.name],
                ["Remarks",     viewModal.remarks ?? "—"],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span className="text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="text-slate-900 dark:text-slate-100">{value}</span>
                </div>
              ))}
              {viewModal.type === "SALARY" && Number((viewModal.requestData).advanceRecoveryAmount ?? 0) > 0 && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span className="text-slate-500 dark:text-slate-400">Advance Recovery</span>
                  <span className="font-semibold font-mono text-emerald-600 dark:text-emerald-400">−{formatCurrency(Number((viewModal.requestData).advanceRecoveryAmount))}</span>
                </div>
              )}
              {viewModal.type === "ADVANCE" && !!((viewModal.requestData).advanceDate) && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span className="text-slate-500 dark:text-slate-400">Advance Date</span>
                  <span className="text-slate-900 dark:text-slate-100">{formatDate(String((viewModal.requestData).advanceDate))}</span>
                </div>
              )}
              {!!((viewModal.requestData).reason) && (
                <div className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span className="text-slate-500 dark:text-slate-400">Reason</span>
                  <span className="text-slate-900 dark:text-slate-100">{String((viewModal.requestData).reason)}</span>
                </div>
              )}
            </div>

            {viewModal.managerReviewedBy && (
              <div className="px-3 py-2 rounded-md text-[13px] border bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                <p><strong>Manager Reviewer:</strong> {viewModal.managerReviewedBy.name}</p>
                {viewModal.managerReviewNote && (
                  <p className="mt-1"><strong>Manager Note:</strong> {viewModal.managerReviewNote}</p>
                )}
              </div>
            )}

            {viewModal.reviewedBy && (
              <div className="px-3 py-2 rounded-md text-[13px] border bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300">
                <p><strong>Admin Reviewer:</strong> {viewModal.reviewedBy.name}</p>
                {viewModal.reviewNote && (
                  <p className="mt-1"><strong>Admin Note:</strong> {viewModal.reviewNote}</p>
                )}
              </div>
            )}

            {(canManagerAct || canAdminApprove || canAdminReject) && (
              <div className="flex gap-2 pt-1">
                {(canManagerAct || canAdminApprove) && (
                  <button
                    onClick={() => { handleApprove(viewModal.id); setViewModal(null); }}
                    className="btn flex-1 justify-center bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600">
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Approve
                  </button>
                )}
                {(canManagerAct || canAdminReject) && (
                  <button
                    onClick={() => { setViewModal(null); setRejectModal(viewModal); setRejectNote(""); }}
                    className="btn btn-danger flex-1 justify-center">
                    <XCircle className="w-3.5 h-3.5 mr-1.5" /> Reject
                  </button>
                )}
              </div>
            )}
          </div>
          );
        })()}
      </Modal>

      {/* Reject modal */}
      <Modal open={!!rejectModal} onClose={() => { setRejectModal(null); setRejectNote(""); }} title="Reject Salary Request" size="sm">
        {rejectModal && (
          <div className="space-y-4">
            <div className="rounded-lg p-4 text-[13px] space-y-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Employee</span><span className="font-medium text-slate-900 dark:text-slate-100">{rejectModal.employee.name}</span></div>
              <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Type</span><span className="font-medium text-slate-900 dark:text-slate-100">{rejectModal.type.replace(/_/g, " ")}</span></div>
              <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Amount</span><span className="font-bold font-mono text-slate-900 dark:text-white">{formatCurrency(rejectModal.amount)}</span></div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold mb-1.5 text-slate-900 dark:text-slate-100">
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
      if ("error" in result && result.error) { toast.error(result.error); return; }
      if (result.leave) {
        onUpdate(result.leave as unknown as LeaveRequest);
        if (viewModal?.id === id) setViewModal(null);
        toast.success("Leave request approved.");
      }
    });
  }

  function handleReject() {
    if (!rejectModal || !rejectNote.trim()) {
      toast.error("Please enter a rejection reason.");
      return;
    }
    startTransition(async () => {
      const result = await reviewLeave(rejectModal.id, "REJECTED", rejectNote.trim());
      if ("error" in result && result.error) { toast.error(result.error); return; }
      if (result.leave) {
        onUpdate(result.leave as unknown as LeaveRequest);
        setRejectModal(null);
        setRejectNote("");
        toast.success("Leave request rejected.");
      }
    });
  }

  function leaveLabel(type: string)  { return LEAVE_TYPE_META[type]?.label  ?? type; }
  function leaveColor(type: string)  { return LEAVE_TYPE_META[type]?.color  ?? "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300"; }

  return (
    <>
      {/* Stats strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: "Pending",       val: pendingCount,              border: "border-t-amber-500", text: "text-amber-600 dark:text-amber-400" },
          { label: "Approved",      val: approvedCount,             border: "border-t-emerald-500", text: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected",      val: rejectedCount,             border: "border-t-rose-500", text: "text-rose-600 dark:text-rose-400" },
          { label: "Pending Days",  val: `${totalDaysPending} d`,   border: "border-t-blue-500", text: "text-blue-600 dark:text-blue-400" },
        ].map(({ label, val, border, text }) => (
          <div key={label} className={cn("rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 border-t-2", border)}>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">{label}</p>
            <p className={cn("text-xl font-bold font-mono tabular-nums", text)}>{val}</p>
          </div>
        ))}
      </div>

      {/* Info banner */}
      {isAdmin && pendingCount > 0 && filter === "PENDING" && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg mb-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30">
          <CalendarDays className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <p className="text-[13px] text-blue-900 dark:text-blue-200">
            <strong>{pendingCount} leave request{pendingCount > 1 ? "s" : ""}</strong> awaiting your review.
            Employees are notified once you approve or reject.
          </p>
        </div>
      )}

      {!isAdmin && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg mb-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-[13px] text-amber-900 dark:text-amber-200">
            As manager you can approve or reject employee leave requests on behalf of the agency.
          </p>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-1.5 mb-4 flex-wrap">
        {LEAVE_FILTERS.map((f) => {
          const count = f === "ALL" ? requests.length : requests.filter((r) => r.status === f).length;
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "h-8 px-3 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5",
                active
                  ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              )}
            >
              <span>{f.charAt(0) + f.slice(1).toLowerCase()}</span>
              <span className={cn("font-mono text-[10px] px-1 rounded", active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                {count}
              </span>
            </button>
          );
        })}
        <span className="ml-auto text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">{filtered.length} requests</span>
      </div>

      {/* Table */}
      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-[13px] text-slate-400 dark:text-slate-500">
                {filter === "PENDING" ? "No pending leave requests" : "No leave requests found"}
              </p>
            </div>
          ) : filtered.map((r) => {
            const isPendingRow = r.status === "PENDING";
            const statusChip =
              r.status === "APPROVED" ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30" :
              r.status === "REJECTED" ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30" :
              "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30";
            return (
              <div key={`mob-lv-${r.id}`} className="p-3.5 space-y-2.5 border-l-2 border-l-blue-500">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 bg-blue-600">
                      {r.employee.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border", APPROVAL_SECTION_META.leave.badgeClass)}>
                          LEAVE
                        </span>
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{r.employee.name}</p>
                      </div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role}</p>
                    </div>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-semibold shrink-0 ${statusChip}`}>
                    {r.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Leave Type</p>
                    <div className="mt-0.5">
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${leaveColor(r.leaveType)}`}>
                        {leaveLabel(r.leaveType)}
                      </span>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Days</p>
                    <p className="font-semibold font-mono text-slate-900 dark:text-slate-100 mt-0.5">{r.totalDays} day{r.totalDays !== 1 ? "s" : ""}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">From</p>
                    <p className="text-slate-700 dark:text-slate-300 font-mono text-[11px] mt-0.5">{formatDate(r.startDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">To</p>
                    <p className="text-slate-700 dark:text-slate-300 font-mono text-[11px] mt-0.5">{formatDate(r.endDate)}</p>
                  </div>
                </div>

                {r.reason && (
                  <div className="text-xs">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">Reason</p>
                    <p className="text-slate-700 dark:text-slate-300 mt-0.5 break-words">{r.reason}</p>
                  </div>
                )}

                {r.reviewedBy && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Reviewed by: <span className="text-slate-700 dark:text-slate-300 font-medium">{r.reviewedBy.name}</span>
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button onClick={() => setViewModal(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  {isPendingRow && (
                    <>
                      <button onClick={() => { setRejectModal(r); setRejectNote(""); }} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300">
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button onClick={() => handleApprove(r.id)} disabled={isPending} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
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
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-4">Leave Type</th>
                <th className="py-2.5 px-4">From</th>
                <th className="py-2.5 px-4">To</th>
                <th className="py-2.5 px-4">Days</th>
                <th className="py-2.5 px-4">Reason</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Reviewed By</th>
                <th className="py-2.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center">
                    <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="text-[13px] text-slate-400 dark:text-slate-500">
                      {filter === "PENDING" ? "No pending leave requests" : "No leave requests found"}
                    </p>
                  </td>
                </tr>
              ) : filtered.map((r) => {
                const isPendingRow = r.status === "PENDING";
                const statusChip =
                  r.status === "APPROVED" ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30" :
                  r.status === "REJECTED" ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30" :
                  "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30";
                return (
                  <tr key={r.id} className={cn("hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-blue-500", isPendingRow && "bg-amber-50/30 dark:bg-amber-500/5")}>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 bg-blue-600">
                          {r.employee.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border", APPROVAL_SECTION_META.leave.badgeClass)}>
                              LEAVE
                            </span>
                            <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{r.employee.name}</p>
                          </div>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            {ROLE_LABELS[r.employee.role] ?? r.employee.role}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${leaveColor(r.leaveType)}`}>
                        {leaveLabel(r.leaveType)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px] text-slate-600 dark:text-slate-300">{formatDate(r.startDate)}</td>
                    <td className="py-3 px-4 font-mono text-[12px] text-slate-600 dark:text-slate-300">{formatDate(r.endDate)}</td>
                    <td className="py-3 px-4">
                      <span className="text-[13px] font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {r.totalDays}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-[160px]">
                      <div className="truncate text-[12px] text-slate-600 dark:text-slate-300">{r.reason}</div>
                      {r.status === "REJECTED" && r.reviewNote && (
                        <div className="text-[11px] mt-0.5 font-medium text-rose-600 dark:text-rose-400">
                          Reason: {r.reviewNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${statusChip}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[12px] text-slate-600 dark:text-slate-300">
                      {r.reviewedBy
                        ? <span>{r.reviewedBy.name}</span>
                        : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setViewModal(r)}
                          title="View details"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {isPendingRow && (
                          <>
                            <button
                              onClick={() => handleApprove(r.id)}
                              disabled={isPending}
                              title="Approve"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => { setRejectModal(r); setRejectNote(""); }}
                              disabled={isPending}
                              title="Reject"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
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

      {/* View detail modal */}
      <Modal open={!!viewModal} onClose={() => setViewModal(null)} title="Leave Request Details" size="md">
        {viewModal && (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-[13px] font-bold text-white shrink-0 bg-blue-600">
                  {viewModal.employee.name.charAt(0)}
                </div>
                <div>
                  <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                    {viewModal.employee.name}
                  </p>
                  <p className="text-[12px] text-slate-500 dark:text-slate-400">
                    {ROLE_LABELS[viewModal.employee.role] ?? viewModal.employee.role}
                  </p>
                </div>
              </div>
              <span className={`text-[11px] px-2.5 py-1 rounded font-semibold ${
                viewModal.status === "APPROVED" ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300" :
                viewModal.status === "REJECTED" ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300" :
                "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300"
              }`}>
                {viewModal.status}
              </span>
            </div>

            {/* Key details */}
            <div className="rounded-lg divide-y divide-slate-200 dark:divide-slate-700 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              {[
                ["Leave Type",  <span key="lt" className={`text-[11px] px-2 py-0.5 rounded font-semibold ${leaveColor(viewModal.leaveType)}`}>{leaveLabel(viewModal.leaveType)}</span>],
                ["Start Date",  formatDate(viewModal.startDate)],
                ["End Date",    formatDate(viewModal.endDate)],
                ["Duration",    `${viewModal.totalDays} day${viewModal.totalDays !== 1 ? "s" : ""}`],
                ["Applied On",  formatDate(viewModal.createdAt)],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span className="text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{value}</span>
                </div>
              ))}
            </div>

            {/* Reason */}
            <div>
              <p className="text-[12px] font-semibold mb-1.5 text-slate-700 dark:text-slate-300">Reason</p>
              <div className="px-4 py-3 rounded-lg text-[13px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 leading-relaxed">
                {viewModal.reason}
              </div>
            </div>

            {/* Review info */}
            {viewModal.reviewedBy && (
              <div className={cn(
                "px-4 py-3 rounded-lg text-[13px] space-y-1 border",
                viewModal.status === "APPROVED"
                  ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300"
              )}>
                <p className="font-semibold">
                  {viewModal.status === "APPROVED" ? "✓ Approved" : "✗ Rejected"} by {viewModal.reviewedBy.name}
                </p>
                {viewModal.reviewNote && (
                  <p className="opacity-90">{viewModal.reviewNote}</p>
                )}
              </div>
            )}

            {/* Approve / Reject from modal */}
            {viewModal.status === "PENDING" && (
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => handleApprove(viewModal.id)}
                  disabled={isPending}
                  className="btn flex-1 justify-center bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600">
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
            <div className="rounded-lg p-4 text-[13px] space-y-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Employee</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">{rejectModal.employee.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Leave Type</span>
                <span className={`text-[11px] px-2 py-0.5 rounded font-semibold ${leaveColor(rejectModal.leaveType)}`}>
                  {leaveLabel(rejectModal.leaveType)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Duration</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {formatDate(rejectModal.startDate)} – {formatDate(rejectModal.endDate)}{" "}
                  ({rejectModal.totalDays} day{rejectModal.totalDays !== 1 ? "s" : ""})
                </span>
              </div>
              <div className="pt-1 text-[12px] text-slate-600 dark:text-slate-300">
                <span className="font-medium text-slate-800 dark:text-slate-200">Reason: </span>
                {rejectModal.reason}
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold mb-1.5 text-slate-900 dark:text-slate-100">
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
  const [filter, setFilter] = useState<string>(role === "ADMIN" ? "ALL" : "PENDING");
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
      onUpdate(res.expense as unknown as EmployeeExpenseItem);
      setReviewModal(null);
      setReviewNote("");
    }
  };

  const pendingExpCount = expenses.filter((e) =>
    role === "ADMIN" ? e.status === "PENDING" || e.status === "MANAGER_APPROVED" : e.status === "PENDING"
  ).length;
  const approvedExpCount = expenses.filter((e) => e.status === "APPROVED").length;
  const pendingExpAmount = expenses
    .filter((e) => e.status === "PENDING" || e.status === "MANAGER_APPROVED")
    .reduce((s, e) => s + e.amount, 0);

  const filtered = expenses.filter((e) => {
    if (filter === "ALL") return true;
    return e.status === filter;
  });

  return (
    <div className="space-y-4">
      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Open Claims", val: pendingExpCount, border: "border-t-amber-500", text: "text-amber-600 dark:text-amber-400" },
          { label: "Approved", val: approvedExpCount, border: "border-t-emerald-500", text: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected", val: expenses.filter((e) => e.status === "REJECTED").length, border: "border-t-rose-500", text: "text-rose-600 dark:text-rose-400" },
          { label: "Pending ₹", val: formatCurrency(pendingExpAmount), border: "border-t-amber-500", text: "text-amber-600 dark:text-amber-400" },
        ].map(({ label, val, border, text }) => (
          <div key={label} className={cn("rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 border-t-2", border)}>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">{label}</p>
            <p className={cn("text-xl font-bold font-mono tabular-nums", text)}>{val}</p>
          </div>
        ))}
      </div>

      {/* Header & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border", APPROVAL_SECTION_META.expense.badgeClass)}>
              EXPENSE
            </span>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">Employee Expense Claims</h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {role === "ADMIN"
              ? "Final review & approval of staff and manager-cleared expense claims"
              : "Initial review & approval of staff expense claims"}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {["ALL", "PENDING", "MANAGER_APPROVED", "APPROVED", "REJECTED"].map((st) => {
            const active = filter === st;
            return (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={cn(
                "h-8 px-2.5 rounded-md text-xs font-medium border transition-colors",
                active
                  ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              )}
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
            );
          })}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="p-8 text-center bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-sm">
          No expense records found under selected filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((exp) => (
            <div
              key={exp.id}
              className="p-4 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-l-2 border-l-amber-500 transition space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border", APPROVAL_SECTION_META.expense.badgeClass)}>
                      EXPENSE
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                      {exp.submittedBy?.name || "Employee"}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 uppercase">
                      {exp.submittedBy?.role || "STAFF"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        exp.status === "PENDING"
                          ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
                          : exp.status === "MANAGER_APPROVED"
                          ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30"
                          : exp.status === "APPROVED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                          : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30"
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

                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1.5 flex-wrap">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{exp.categoryLabel}</span>
                    <span>•</span>
                    <span className="font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 text-sm">₹{exp.amount.toLocaleString("en-IN")}</span>
                    <span>•</span>
                    <span className="font-mono text-[11px]">{new Date(exp.expenseDate).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {exp.receiptUrl && (
                    <button
                      onClick={() => setSelectedReceipt(exp.receiptUrl!)}
                      className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Receipt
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
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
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
                        className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>

              {exp.note && (
                <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-2.5 rounded-md border border-slate-200 dark:border-slate-700">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">Note: </span>
                  {exp.note}
                </div>
              )}

              {exp.managerNote && (
                <div className="text-xs text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-500/15 p-2 rounded-md border border-blue-200/70 dark:border-blue-500/30">
                  <span className="font-semibold">Manager ({exp.manager?.name || "Manager"}): </span>
                  {exp.managerNote}
                </div>
              )}
              {exp.adminNote && (
                <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-500/15 p-2 rounded-md border border-emerald-200/70 dark:border-emerald-500/30">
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
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Confirm action for <span className="font-semibold text-slate-900 dark:text-white">{reviewModal.employeeName}</span>&apos;s claim of{" "}
              <span className="font-semibold font-mono text-amber-600 dark:text-amber-400">₹{reviewModal.amount.toLocaleString("en-IN")}</span> ({reviewModal.category}).
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {role === "ADMIN" ? "Admin Remark" : "Manager Remark"} (Optional)
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Enter review notes..."
                className="input resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setReviewModal(null)}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                disabled={isSubmitting}
                onClick={handleReview}
                className={`px-4 py-2 rounded-md text-white text-xs font-semibold ${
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
  onUpdate,
}: {
  requests: DeliveryCountRequestItem[];
  role?: string;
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
        const updatedReq = result.request as unknown as DeliveryCountRequestItem;
        onUpdate(updatedReq);
        const wasDirect = updatedReq.isDirectFill || !!updatedReq.tripLogId;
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
          { label: "Pending Approval", val: pendingCount, sub: `${totalCylindersPending} cyl`, border: "border-t-amber-500", text: "text-amber-600 dark:text-amber-400" },
          { label: "Approved (Ready for Godown)", val: approvedCount, sub: "awaiting vehicle load", border: "border-t-cyan-500", text: "text-cyan-600 dark:text-cyan-400" },
          { label: "Vehicle Loaded & Fulfilled", val: fulfilledCount, sub: "completed", border: "border-t-emerald-500", text: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected", val: rejectedCount, sub: "disapproved", border: "border-t-rose-500", text: "text-rose-600 dark:text-rose-400" },
        ].map(({ label, val, sub, border, text }) => (
          <div key={label} className={cn("rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 border-t-2", border)}>
            <p className="text-[11px] font-medium mb-0.5 text-slate-500 dark:text-slate-400">{label}</p>
            <p className={cn("text-xl font-bold font-mono tabular-nums", text)}>{val}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{sub}</p>
          </div>
        ))}
      </div>

      {/* Info Banner when pending */}
      {pendingCount > 0 && filter === "PENDING" && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg mb-4 bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30">
          <div className="flex items-center gap-2.5">
            <Truck className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <p className="text-[13px] text-cyan-900 dark:text-cyan-200">
              <strong>{pendingCount} delivery boy load request{pendingCount > 1 ? "s" : ""}</strong> ({totalCylindersPending} cylinders) waiting for your approval.
              Approved requests instantly appear on the <strong>Godown Keeper dashboard</strong> for vehicle filling.
            </p>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex gap-1.5 overflow-x-auto">
          {(["PENDING", "APPROVED", "FULFILLED", "REJECTED", "ALL"] as const).map((tab) => {
            const active = filter === tab;
            return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "h-8 px-3 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5",
                active
                  ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              )}
            >
              <span>{tab === "ALL" ? "All Requests" : tab.charAt(0) + tab.slice(1).toLowerCase()}</span>
              {tab === "PENDING" && pendingCount > 0 && (
                <span className={cn("font-mono text-[10px] px-1.5 py-0.2 rounded", active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300")}>
                  {pendingCount}
                </span>
              )}
            </button>
            );
          })}
        </div>

        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          Showing {filtered.length} of {requests.length} records
        </span>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-slate-500 dark:text-slate-400">
            <Truck className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No {filter.toLowerCase()} requests</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Switch filter tabs to view other records</p>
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
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Delivery Boy</th>
                  <th className="py-2.5 px-4">Requested Products</th>
                  <th className="py-2.5 px-4 text-right">Total Qty</th>
                  <th className="py-2.5 px-4 text-center">Status</th>
                  <th className="py-2.5 px-4">Godown Loading / Review</th>
                  <th className="py-2.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                {filtered.map((r) => {
                  const isPendingRow = r.status === "PENDING";
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition border-l-2 border-l-cyan-500">
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatDate(new Date(r.date))}
                        <div className="text-[10px] font-mono font-normal text-slate-400 dark:text-slate-500">
                          {formatDateTime(new Date(r.createdAt))}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border", APPROVAL_SECTION_META.delivery.badgeClass)}>
                            LOAD
                          </span>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{r.requestedBy.name}</p>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-[10px] font-bold">
                            Trip #{r.tripNumber || 1}
                          </span>
                          {r.isDirectFill && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold">
                              Direct Fill
                            </span>
                          )}
                        </div>
                        {r.requestedBy.phone && (
                          <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{r.requestedBy.phone}</p>
                        )}
                      </td>

                      <td className="py-3 px-4 max-w-xs">
                        <div className="flex flex-wrap gap-1">
                          {r.items.map((it, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                            >
                              {it.productName}: <strong className="ml-1 font-mono">{it.requestedQty}</strong>
                            </span>
                          ))}
                        </div>
                        {r.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 italic line-clamp-1">
                            Note: {r.notes}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-400 text-sm whitespace-nowrap">
                        {r.totalRequested} cyl
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {r.status === "PENDING" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                            <Clock className="w-3 h-3 animate-pulse" /> Pending
                          </span>
                        )}
                        {r.status === "APPROVED" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                            <CheckCircle2 className="w-3 h-3" /> Approved
                          </span>
                        )}
                        {r.status === "FULFILLED" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                            <Truck className="w-3 h-3" /> Fulfilled
                          </span>
                        )}
                        {r.status === "REJECTED" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                            <XCircle className="w-3 h-3" /> Rejected
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {r.status === "FULFILLED" ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Loaded: {r.totalLoaded} cyl by {r.fulfilledBy?.name || "Godown"}
                            </div>
                            {r.fuelLitres != null && (
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                Fuel: {r.fuelLitres}L (₹{r.fuelAmount || 0})
                              </div>
                            )}
                          </div>
                        ) : r.isDirectFill || r.tripLogId ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-purple-700 dark:text-purple-400">
                              Direct Loaded: {r.totalLoaded ?? r.totalRequested} cyl by {r.fulfilledBy?.name || "Godown"}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">Already loaded on vehicle — awaiting approval</div>
                          </div>
                        ) : r.reviewedBy ? (
                          <div>
                            Approved by <strong className="text-slate-800 dark:text-slate-100">{r.reviewedBy.name}</strong>
                          </div>
                        ) : (
                          <span className="text-slate-400">Needs review</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setViewModal(r)}
                            className="p-1.5 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition border border-slate-200 dark:border-slate-700"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {isPendingRow && (
                            <>
                              <button
                                onClick={() => handleApprove(r.id)}
                                disabled={isPending}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-500/30 rounded-md transition"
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
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 border border-rose-200 dark:border-rose-500/30 rounded-md transition"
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
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "PENDING", "MANAGER_VERIFIED", "APPROVED", "CORRECTION_NEEDED"].map((f) => {
            const active = filter === f;
            const count = f === "ALL" ? reports.length : reports.filter((r) => r.status === f).length;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "h-8 px-3 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5",
                  active
                    ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                )}
              >
                <span>{f === "ALL" ? "All" : f.replace(/_/g, " ")}</span>
                <span className={cn("font-mono text-[10px] px-1 rounded", active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <span className={cn("text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border", APPROVAL_SECTION_META["godown-day-end"].badgeClass)}>
          GODOWN AUDIT
        </span>
      </div>

      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Submitted By</th>
                <th className="px-4 py-2.5 text-right">Godown (F/E)</th>
                <th className="px-4 py-2.5 text-right">Vehicles (F/E)</th>
                <th className="px-4 py-2.5 text-right">Other (F/E)</th>
                <th className="px-4 py-2.5 text-right">Total (F/E)</th>
                <th className="px-4 py-2.5 text-right">Variance</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                <th className="px-4 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-400 dark:text-slate-500">
                    No Godown Day End reports match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-teal-500">
                    <td className="px-4 py-3 font-semibold font-mono text-slate-800 dark:text-slate-100">{formatDate(r.dateKey)}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{r.submittedBy.name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {r.godownFilledTotal} / {r.godownEmptyTotal}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                      {r.vehicleFilledTotal} / {r.vehicleEmptyTotal}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">
                      {r.otherFilledTotal} / {r.otherEmptyTotal}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {r.totalDeclaredFilled} / {r.totalDeclaredEmpty}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {r.filledVariance === 0 && r.emptyVariance === 0 ? (
                        <span className="text-emerald-700 dark:text-emerald-400">Matched</span>
                      ) : (
                        <span className="text-rose-700 dark:text-rose-400">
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
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
              <div>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  Submitted by {viewReport.submittedBy.name} · {formatDateTime(viewReport.submittedAt)}
                </p>
                {viewReport.keeperNotes && (
                  <p className="text-slate-600 dark:text-slate-300 mt-1">Notes: {viewReport.keeperNotes}</p>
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

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                    <th className="px-3.5 py-2.5">Type</th>
                    <th className="px-3.5 py-2.5">Location</th>
                    <th className="px-3.5 py-2.5">Cylinder</th>
                    <th className="px-3.5 py-2.5 text-right">Full</th>
                    <th className="px-3.5 py-2.5 text-right">Empty</th>
                    <th className="px-3.5 py-2.5 text-right">Damaged</th>
                    <th className="px-3.5 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {viewReport.entries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3.5 py-2 font-bold text-slate-800 dark:text-slate-200">{e.locationType}</td>
                      <td className="px-3.5 py-2 font-semibold text-slate-800 dark:text-slate-200">{e.locationLabel}</td>
                      <td className="px-3.5 py-2 text-slate-700 dark:text-slate-300">{e.productName}</td>
                      <td className="px-3.5 py-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">{e.filledQty}</td>
                      <td className="px-3.5 py-2 text-right font-mono font-bold text-amber-700 dark:text-amber-400">{e.emptyQty}</td>
                      <td className="px-3.5 py-2 text-right font-mono text-rose-700 dark:text-rose-400">{e.damagedQty}</td>
                      <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">{e.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {viewReport.status !== "APPROVED" && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Optional verification / correction note..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs"
                />
                {role === "MANAGER" && viewReport.status === "PENDING" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "MANAGER_VERIFY")}
                    className="px-4 py-2 rounded-md bg-blue-700 text-white font-semibold hover:bg-blue-800"
                  >
                    Verify (Manager)
                  </button>
                )}
                {role === "ADMIN" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "ADMIN_APPROVE")}
                    className="px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                  >
                    Final Approve (Admin)
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleAction(viewReport.id, "CORRECTION_NEEDED")}
                  className="px-4 py-2 rounded-md bg-orange-600 text-white font-semibold hover:bg-orange-700"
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
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "SUBMITTED", "EDITED", "MANAGER_ACKNOWLEDGED", "ADMIN_APPROVED", "CORRECTION_NEEDED"].map((f) => {
            const active = filter === f;
            const count =
              f === "ALL"
                ? reports.length
                : f === "EDITED"
                ? reports.filter((r) => r.hadEdits).length
                : reports.filter((r) => r.status === f).length;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "h-8 px-3 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1.5",
                  active
                    ? "text-white border-[var(--color-primary)] bg-[var(--color-primary)]"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                )}
              >
                <span>{f === "ALL" ? "All" : f === "EDITED" ? "With Edits" : f.replace(/_/g, " ")}</span>
                <span className={cn("font-mono text-[10px] px-1 rounded", active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <span className={cn("text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border", APPROVAL_SECTION_META["cashier-reports"].badgeClass)}>
          CASHIER AUDIT
        </span>
      </div>

      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Cashier</th>
                <th className="px-4 py-2.5 text-right">Cash Verified</th>
                <th className="px-4 py-2.5 text-right">Digital / UPI</th>
                <th className="px-4 py-2.5 text-right">Udhari</th>
                <th className="px-4 py-2.5 text-right">Grand Total</th>
                <th className="px-4 py-2.5 text-center">Edits</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                <th className="px-4 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-400 dark:text-slate-500">
                    No Cashier verification reports match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-indigo-500">
                    <td className="px-4 py-3 font-semibold font-mono text-slate-800 dark:text-slate-100">{formatDate(r.dateKey)}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{r.submittedBy.name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(r.verifiedCashOnHand)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400">
                      {formatCurrency(r.verifiedOnlineTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCurrency(r.verifiedUdhariTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatCurrency(r.grandVerifiedTotal)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.hadEdits ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                          Edited
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-100 font-semibold"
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
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
              <div>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  Verified by {viewReport.submittedBy.name} · {formatDateTime(viewReport.submittedAt)}
                </p>
                {viewReport.hadEdits && (
                  <p className="text-amber-700 dark:text-amber-300 font-semibold mt-1">
                    Discrepancy Edit Reason: {viewReport.editReason || "Numbers adjusted from Manager baseline"}
                  </p>
                )}
                {viewReport.cashierNotes && (
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">Cashier Notes: {viewReport.cashierNotes}</p>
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
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30">
                <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">Verified Cash</div>
                <div className="text-sm font-black font-mono text-emerald-950 dark:text-emerald-100">{formatCurrency(viewReport.verifiedCashOnHand)}</div>
                {viewReport.managerSnapshot && viewReport.managerSnapshot.cashOnHand !== viewReport.verifiedCashOnHand && (
                  <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">Mgr: {formatCurrency(viewReport.managerSnapshot.cashOnHand)}</div>
                )}
              </div>
              <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30">
                <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">Digital / UPI</div>
                <div className="text-sm font-black font-mono text-indigo-950 dark:text-indigo-100">{formatCurrency(viewReport.verifiedOnlineTotal)}</div>
                {viewReport.managerSnapshot && viewReport.managerSnapshot.totalOnlinePayment !== viewReport.verifiedOnlineTotal && (
                  <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">Mgr: {formatCurrency(viewReport.managerSnapshot.totalOnlinePayment)}</div>
                )}
              </div>
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30">
                <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">Udhari / Pending</div>
                <div className="text-sm font-black font-mono text-amber-950 dark:text-amber-100">
                  {formatCurrency(viewReport.verifiedUdhariTotal)} / {formatCurrency(viewReport.verifiedPendingTotal)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 dark:bg-slate-800 text-white border border-slate-800 dark:border-slate-700">
                <div className="text-[10px] font-bold text-slate-300 uppercase">Grand Verified</div>
                <div className="text-sm font-black font-mono text-emerald-300">{formatCurrency(viewReport.grandVerifiedTotal)}</div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                    <th className="px-3.5 py-2.5">Method</th>
                    <th className="px-3.5 py-2.5 text-right">Manager Approved</th>
                    <th className="px-3.5 py-2.5 text-right">Cashier Verified</th>
                    <th className="px-3.5 py-2.5 text-center">Checkmark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="px-3.5 py-2 font-bold text-slate-800 dark:text-slate-200">Physical Cash</td>
                    <td className="px-3.5 py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                      {viewReport.managerSnapshot ? formatCurrency(viewReport.managerSnapshot.cashOnHand) : "—"}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {formatCurrency(viewReport.verifiedCashOnHand)}
                    </td>
                    <td className="px-3.5 py-2 text-center font-bold text-emerald-700 dark:text-emerald-400">
                      {viewReport.paymentMethodChecks?.cash ? "✓ Verified" : "Pending"}
                    </td>
                  </tr>
                  {(viewReport.onlineBreakdown ?? []).map((item) => {
                    const prev = viewReport.managerSnapshot?.onlineBreakdown?.find(
                      (b) => b.mode.toLowerCase() === item.mode.toLowerCase()
                    )?.amount;
                    return (
                      <tr key={item.mode}>
                        <td className="px-3.5 py-2 font-bold text-slate-800 dark:text-slate-200">{item.mode}</td>
                        <td className="px-3.5 py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                          {prev !== undefined ? formatCurrency(prev) : "—"}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono font-bold text-indigo-700 dark:text-indigo-400">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="px-3.5 py-2 text-center font-bold text-emerald-700 dark:text-emerald-400">
                          {viewReport.paymentMethodChecks?.[item.mode] ? "✓ Verified" : "Pending"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {viewReport.status !== "ADMIN_APPROVED" && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Optional acknowledgement / approval / correction note..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs"
                />
                {role === "MANAGER" && viewReport.status === "SUBMITTED" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "MANAGER_ACKNOWLEDGE")}
                    className="px-4 py-2 rounded-md bg-blue-700 text-white font-semibold hover:bg-blue-800"
                  >
                    Acknowledge (Manager)
                  </button>
                )}
                {role === "ADMIN" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleAction(viewReport.id, "ADMIN_APPROVE")}
                    className="px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                  >
                    Final Approve (Admin)
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleAction(viewReport.id, "CORRECTION_NEEDED")}
                  className="px-4 py-2 rounded-md bg-orange-600 text-white font-semibold hover:bg-orange-700"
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

