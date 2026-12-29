"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MotionConfig, motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { approveOrRejectSummary } from "@/app/actions/approvals";
import { reviewDeliveryCountRequest } from "@/app/actions/delivery-count-requests";
import { reviewLeave } from "@/app/actions/leave";
import { approveSalaryRequest, rejectSalaryRequest } from "@/app/actions/salary-requests";
import { adminReviewEmployeeExpense } from "@/app/actions/expenses";
import { reviewRegularizationRequest } from "@/app/actions/attendance";
import { approveGodownRecord } from "@/app/actions/godown";
import {
  createPriorityTask,
  deletePriorityTask,
  togglePriorityTaskStatus,
  updatePriorityTask,
  type PriorityTaskDTO,
} from "@/app/actions/priority-tasks";
import {
  PRIORITY_TASK_CATEGORIES,
  PRIORITY_TASK_LEVELS,
} from "@/lib/validation/priority-tasks";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Clock,
  CreditCard,
  Edit3,
  FileDown,
  FileText,
  KeyRound,
  ListChecks,
  Loader2,
  MapPin,
  MessageSquarePlus,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShoppingCart,
  Target,
  Trash2,
  Truck,
  Users,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { CalendarPicker } from "@/components/ui/CalendarPicker";

export type TimeWindowKey = "today" | "7d" | "30d";

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  domesticRevenue: number;
  commercialRevenue: number;
  officeRevenue: number;
  totalRevenue: number;
  expenses: number;
  cylindersDelivered: number;
}

export interface WindowMetrics {
  cash: number;
  online: number;
  credit: number;
  totalSales: number;
  expenses: number;
  fieldQty: number;
  commQty: number;
  officeQty: number;
  totalCylinders: number;
  pendingQty: number;
  salesDeltaPct: number | null;
  cylindersDeltaPct: number | null;
}

export interface ProductSaleSummary {
  name: string;
  qty: number;
  revenue: number;
}

export type ProductSalesWindowMap = Record<TimeWindowKey, ProductSaleSummary[]>;

export interface ExpenseCategoryBreakdown {
  category: string;
  amount: number;
  sharePct: number;
}

export type ExpenseCategoriesByWindow = Record<TimeWindowKey, ExpenseCategoryBreakdown[]>;

export interface LiveStockRow {
  productId: string;
  productName: string;
  isCylinder: boolean;
  godownFilled: number;
  godownEmpty: number;
  officeStock: number;
  totalFilled: number;
  minStock?: number;
  maxStock?: number;
  unitCost: number;
  saleRate: number;
  isLowStock: boolean;
}

export interface RenewalAlertItem {
  id: string;
  name: string;
  assetType: string;
  daysLeft: number;
  status: "expired" | "urgent" | "warning";
}

export interface ApprovalSummaryRow {
  id: string;
  date: string;
  status: string;
  submittedByName: string;
  submittedByRole: string;
  submittedByRoleLabel: string;
  managerNote?: string | null;
  approvedByManagerName?: string | null;
}

export interface PendingLoadRequestRow {
  id: string;
  date: string;
  requestedByName: string;
  totalRequested: number;
  status: string;
  notes: string | null;
  items?: Array<{ productName: string; requestedQty: number }>;
}

export interface PendingClaimRow {
  id: string;
  kind: "LEAVE" | "SALARY" | "EXPENSE";
  employeeName: string;
  title: string;
  meta: string;
  status: string;
  href: string;
}

export interface FleetVehicleProgressRow {
  id: string;
  vehicleNo: string;
  vehicleName: string;
  vehicleType: string;
  vehicleStatus: string;
  driverName: string;
  loadedCount: number;
  deliveredCount: number;
  tripCount: number;
  latestTripStatus: string | null;
  completionPct: number;
}

export interface FleetWindowSummary {
  totalVehicles: number;
  activeVehicles: number;
  maintenanceVehicles: number;
  outForDeliveryCount: number;
  loadedCount: number;
  returnedCount: number;
  totalLoaded: number;
  totalDelivered: number;
  vehicles: FleetVehicleProgressRow[];
}

export interface CylinderClosingWindowSummary {
  totalCount: number;
  confirmedCount: number;
  pendingCount: number;
  netVariance: number;
  damagedCount: number;
}

export interface AgencyAccountSummary {
  id: string;
  name: string;
  accountType: string;
  bankName: string | null;
  currentBalance: number;
}

export interface AttendanceStaffRow {
  id: string;
  name: string;
  roleLabel: string;
  status: string;
  punchInDisplay: string | null;
  punchOutDisplay: string | null;
  lateMinutes: number;
  hasGps: boolean;
}

export interface AttendanceRegularizationRow {
  id: string;
  employeeName: string;
  date: string;
  reason: string;
  status: string;
}

export interface Attendance7dPoint {
  dateKey: string;
  label: string;
  presentCount: number;
  ratePct: number;
}

export interface DeliveryTargetRow {
  id: string;
  employeeName: string;
  targetQty: number;
  achievedQty: number;
  pct: number;
}

export interface ComplaintPreviewRow {
  id: string;
  customerName: string;
  category: string;
  status: string;
  createdAt: string;
}

export interface TopDebtorRow {
  customerId: string;
  name: string;
  customerCode: string | null;
  balance: number;
}

export interface PlantArrivalRow {
  id: string;
  source: "TRUCK" | "STOCK";
  vehicleNo: string;
  productLabel: string | null;
  entryDate: string;
  dateKey: string;
  filledReceived: number;
  emptyReturned: number;
  status: string;
  ervNo: string | null;
}

export interface WorkflowWindowCounts {
  dailySummaries: number;
  deliveryLoads: number;
  regularizations: number;
  godownDayEnd: number;
  cashierReports: number;
  lowStock: number;
}

export interface AdminDashboardData {
  agency: {
    name: string;
    oilCompany: string | null;
    distributorCode: string | null;
    city: string;
    state: string;
    subscriptionPlan: string;
    timezone: string;
    maxUsers: number;
    themeColor: string;
    enabledFeatures: string[];
  };
  adminName: string;
  todayDisplay: string;
  lastSyncedTime: string;
  windows: Record<TimeWindowKey, WindowMetrics>;
  kpis: {
    monthExpenses: number;
    activeStaffCount: number;
    deliveryBoysCount: number;
    activeCustomersCount: number;
    agencyLiquidity: number;
    commercialReceivables: number;
    openComplaintsCount: number;
  };
  trend30d: DailyTrendPoint[];
  productSales: ProductSalesWindowMap;
  expenseCategories: ExpenseCategoriesByWindow;
  stock: {
    items: LiveStockRow[];
    totalGodownFilled: number;
    totalGodownEmpty: number;
    totalOfficeStock: number;
    lowStockCount: number;
  };
  governance: {
    totalPending: number;
    counts: {
      dailySummaries: number;
      deliveryLoads: number;
      salaryRequests: number;
      leaveRequests: number;
      employeeExpenses: number;
      godownEntries: number;
      godownDayEnd: number;
      cashierReports: number;
    };
    recentSummaries: ApprovalSummaryRow[];
    pendingLoads: PendingLoadRequestRow[];
    pendingClaims: PendingClaimRow[];
  };
  fleet: Record<TimeWindowKey, FleetWindowSummary>;
  attendance: {
    available: boolean;
    total: number;
    present: number;
    absent: number;
    halfDay: number;
    onLeave: number;
    missing: string[];
    lateCount: number;
    gpsVerifiedCount: number;
    shiftWindow: string | null;
    regularizationsPendingCount: number;
    regularizations: AttendanceRegularizationRow[];
    roster: AttendanceStaffRow[];
    trend7d: Attendance7dPoint[];
  };
  monitoring: {
    deliveryTargets: DeliveryTargetRow[];
    cylinderClosings: Record<TimeWindowKey, CylinderClosingWindowSummary>;
    pendingSecurityRequestsCount: number;
    pendingChequesCount: number;
    pendingChequesAmount: number;
    bouncedChequesCount: number;
    oilCompanyNetPayable: number;
    recentComplaints: ComplaintPreviewRow[];
    topDebtors: TopDebtorRow[];
    recentPlantArrivals: PlantArrivalRow[];
    todayDateKey: string;
    workflowWindows: Record<TimeWindowKey | "all", WorkflowWindowCounts>;
    priorityTasks: PriorityTaskDTO[];
  };
  latestClosing: {
    id: string;
    date: string;
    totalCollection: number;
    totalCashCollected: number;
    totalOnlinePayment: number;
    totalUdhari: number;
    cashOnHand: number;
    shortageAmount: number;
    excessAmount: number;
    status: string;
    cashierStatus: string;
  } | null;
  agencyAccounts: AgencyAccountSummary[];
  renewalAlerts: RenewalAlertItem[];
  labels: {
    title: string;
    welcome: string;
    noData: string;
    review: string;
    viewAll: string;
    manage: string;
  };
}

type ApprovalTab = "summaries" | "loads" | "claims" | "audit";
type StockFilter = "all" | "cylinders" | "low";
type AttendanceMonitorTab = "all" | "punched" | "late" | "unpunched" | "regularizations";

const emptySubscribe = () => () => { };

const EXPENSE_BAR_COLORS = ["#2563EB", "#0D9488", "#D97706", "#64748B", "#94A3B8"];

type RequestKind = "SUMMARY" | "LOAD" | "LEAVE" | "SALARY" | "EXPENSE" | "REGULARIZATION";

const REQUEST_KIND_META: Record<
  RequestKind,
  { label: string; section: string; badge: string; borderLeft: string }
> = {
  SUMMARY: {
    label: "SUMMARY",
    section: "Daily Summaries",
    badge:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    borderLeft: "border-l-2 border-l-emerald-500",
  },
  LOAD: {
    label: "LOAD",
    section: "Delivery Loads",
    badge:
      "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30",
    borderLeft: "border-l-2 border-l-cyan-500",
  },
  LEAVE: {
    label: "LEAVE",
    section: "Leave Requests",
    badge:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    borderLeft: "border-l-2 border-l-blue-500",
  },
  SALARY: {
    label: "SALARY",
    section: "Salary Requests",
    badge:
      "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
    borderLeft: "border-l-2 border-l-violet-500",
  },
  EXPENSE: {
    label: "EXPENSE",
    section: "Expense Claims",
    badge:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    borderLeft: "border-l-2 border-l-amber-500",
  },
  REGULARIZATION: {
    label: "REGULARIZATION",
    section: "Attendance",
    badge:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
    borderLeft: "border-l-2 border-l-indigo-500",
  },
};

const STATUS_STYLE_MAP: Record<string, { label: string; dot: string; bg: string; text: string }> = {
  PENDING: {
    label: "Pending",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
  MANAGER_APPROVED: {
    label: "Mgr Approved",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  APPROVED: {
    label: "Approved",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  PRESENT: {
    label: "Present",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  HALF_DAY: {
    label: "Half Day",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
  ON_LEAVE: {
    label: "On Leave",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  ABSENT: {
    label: "Absent",
    dot: "bg-rose-500",
    bg: "bg-rose-50 dark:bg-rose-500/15",
    text: "text-rose-700 dark:text-rose-300",
  },
  UNPUNCHED: {
    label: "Unpunched",
    dot: "bg-slate-400",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
  },
  HOLIDAY: {
    label: "Holiday",
    dot: "bg-indigo-500",
    bg: "bg-indigo-50 dark:bg-indigo-500/15",
    text: "text-indigo-700 dark:text-indigo-300",
  },
  REJECTED: {
    label: "Rejected",
    dot: "bg-rose-500",
    bg: "bg-rose-50 dark:bg-rose-500/15",
    text: "text-rose-700 dark:text-rose-300",
  },
  CORRECTION_NEEDED: {
    label: "Correction",
    dot: "bg-orange-500",
    bg: "bg-orange-50 dark:bg-orange-500/15",
    text: "text-orange-700 dark:text-orange-300",
  },
};

function StatusChip({ status }: { status: string }) {
  const cfg = STATUS_STYLE_MAP[status] ?? {
    label: status.replace(/_/g, " "),
    dot: "bg-slate-400",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-700 dark:text-slate-300",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap", cfg.bg, cfg.text)}>
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", cfg.dot)} />
      {cfg.label}
    </span>
  );
}

function DeltaChip({ delta, label }: { delta: number | null; label: string }) {
  if (delta === null) {
    return <span className="text-[11px] text-slate-400 dark:text-slate-500">{label}</span>;
  }
  const positive = delta >= 0;
  return (
    <span className="inline-flex items-center gap-1 text-[11px]">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-mono tabular-nums font-semibold",
          positive
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
            : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
        )}
      >
        {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
        {positive ? `+${delta}%` : `${delta}%`}
      </span>
      <span className="text-slate-400 dark:text-slate-500">{label}</span>
    </span>
  );
}

function CircularProgressRing({ pct, color = "#2563EB", size = 38 }: { pct: number; color?: string; size?: number }) {
  const stroke = 3.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-slate-100 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-[10px] font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
        {clamped}%
      </span>
    </div>
  );
}

function formatCompactINR(val: number): string {
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)}Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(2)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

function isFeatureEnabled(enabledFeatures: string[], key?: string): boolean {
  if (!key) return true;
  if (!enabledFeatures || enabledFeatures.length === 0) return true;
  if (key === "stock") {
    return (
      enabledFeatures.includes("stock") ||
      enabledFeatures.includes("daily_sheet") ||
      enabledFeatures.includes("monthly_records") ||
      enabledFeatures.includes("inventory") ||
      enabledFeatures.includes("godown")
    );
  }
  return enabledFeatures.includes(key);
}

export function AdminDashboardClient({ data }: { data: AdminDashboardData }) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [autoSync, setAutoSync] = useState(true);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  useEffect(() => {
    if (!autoSync) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        startRefresh(() => {
          router.refresh();
        });
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [autoSync, router]);

  const [windowKey, setWindowKey] = useState<TimeWindowKey>("today");
  const [approvalTab, setApprovalTab] = useState<ApprovalTab>(() => {
    if (data.governance.counts.dailySummaries > 0) return "summaries";
    if (data.governance.counts.deliveryLoads > 0) return "loads";
    if (
      data.governance.counts.leaveRequests +
      data.governance.counts.salaryRequests +
      data.governance.counts.employeeExpenses >
      0
    ) {
      return "claims";
    }
    return "summaries";
  });
  const [queueFilter, setQueueFilter] = useState("");
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [stockSearch, setStockSearch] = useState("");
  const [attendanceTab, setAttendanceTab] = useState<AttendanceMonitorTab>("all");
  const [attendanceSearch, setAttendanceSearch] = useState("");
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [checklistView, setChecklistView] = useState<"todos" | "workflows">("todos");
  const [todoTasks, setTodoTasks] = useState<PriorityTaskDTO[]>(data.monitoring.priorityTasks);
  const [prevPropTasks, setPrevPropTasks] = useState<PriorityTaskDTO[]>(data.monitoring.priorityTasks);
  if (data.monitoring.priorityTasks !== prevPropTasks) {
    setPrevPropTasks(data.monitoring.priorityTasks);
    setTodoTasks(data.monitoring.priorityTasks);
  }
  const [quickTodoTitle, setQuickTodoTitle] = useState("");
  const [quickTodoPriority, setQuickTodoPriority] = useState<PriorityTaskDTO["priority"]>("MEDIUM");
  const [todoBusyId, setTodoBusyId] = useState<string | null>(null);
  const [todoModal, setTodoModal] = useState<{
    mode: "create" | "edit";
    id?: string;
    title: string;
    description: string;
    category: string;
    priority: PriorityTaskDTO["priority"];
    status: PriorityTaskDTO["status"];
    dueDate: string;
  } | null>(null);
  const [plantArrivalView, setPlantArrivalView] = useState<"period" | "all">("period");
  const [plantBusyId, setPlantBusyId] = useState<string | null>(null);

  async function handleDashboardAddTodo(e: React.FormEvent) {
    e.preventDefault();
    const title = quickTodoTitle.trim();
    if (!title) return;
    setTodoBusyId("quick-add");
    const res = await createPriorityTask({
      title,
      category: "FINANCE",
      priority: quickTodoPriority,
      dueDate: data.monitoring.todayDateKey,
    });
    setTodoBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    if (res.task) {
      setTodoTasks((prev) => [res.task!, ...prev]);
      setQuickTodoTitle("");
      toast.success("Task added");
      router.refresh();
    }
  }

  async function handleDashboardToggleTodo(task: PriorityTaskDTO) {
    setTodoBusyId(task.id);
    const res = await togglePriorityTaskStatus(task.id);
    setTodoBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    if (res.task) {
      setTodoTasks((prev) => prev.map((t) => (t.id === res.task!.id ? res.task! : t)));
      toast.success(res.task.status === "COMPLETED" ? "Task marked complete" : "Task marked pending");
      router.refresh();
    }
  }

  async function handleDashboardDeleteTodo(task: PriorityTaskDTO) {
    setTodoBusyId(task.id);
    const res = await deletePriorityTask(task.id);
    setTodoBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setTodoTasks((prev) => prev.filter((t) => t.id !== task.id));
    toast.success("Task deleted");
    router.refresh();
  }

  async function handleDashboardSaveTodoModal(e: React.FormEvent) {
    e.preventDefault();
    if (!todoModal || !todoModal.title.trim()) {
      toast.error("Task title is required");
      return;
    }
    setTodoBusyId(todoModal.id ?? "modal-save");
    const res =
      todoModal.mode === "create"
        ? await createPriorityTask({
          title: todoModal.title.trim(),
          description: todoModal.description.trim() || null,
          category: todoModal.category,
          priority: todoModal.priority,
          dueDate: todoModal.dueDate || null,
        })
        : await updatePriorityTask(todoModal.id!, {
          title: todoModal.title.trim(),
          description: todoModal.description.trim() || null,
          category: todoModal.category,
          priority: todoModal.priority,
          status: todoModal.status,
          dueDate: todoModal.dueDate || null,
        });
    setTodoBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    if (res.task) {
      setTodoTasks((prev) =>
        todoModal.mode === "create"
          ? [res.task!, ...prev]
          : prev.map((t) => (t.id === res.task!.id ? res.task! : t))
      );
      setTodoModal(null);
      toast.success(todoModal.mode === "create" ? "Task created" : "Task updated");
      router.refresh();
    }
  }

  async function handleApprovePlantArrival(id: string) {
    setPlantBusyId(id);
    const res = await approveGodownRecord(id);
    setPlantBusyId(null);
    if (!res.success) {
      toast.error(res.error || "Failed to approve plant arrival");
      return;
    }
    toast.success("Plant arrival approved & godown stock updated");
    router.refresh();
  }

  const [rejectTarget, setRejectTarget] = useState<{
    id: string;
    kind: "SUMMARY" | "LOAD" | "LEAVE" | "SALARY" | "EXPENSE" | "REGULARIZATION";
    label: string;
  } | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  async function handleQuickApprove(
    id: string,
    kind: "SUMMARY" | "LOAD" | "LEAVE" | "SALARY" | "EXPENSE" | "REGULARIZATION"
  ) {
    setBusyActionId(id);
    try {
      let res: { error?: string; success?: boolean } | undefined;
      if (kind === "SUMMARY") {
        const fd = new FormData();
        fd.set("id", id);
        fd.set("action", "ADMIN_APPROVE");
        const r = await approveOrRejectSummary(fd);
        res = r.success ? {} : { error: "Failed to approve summary" };
      } else if (kind === "LOAD") {
        res = await reviewDeliveryCountRequest(id, "APPROVED");
      } else if (kind === "LEAVE") {
        res = await reviewLeave(id, "APPROVED");
      } else if (kind === "SALARY") {
        res = await approveSalaryRequest(id);
      } else if (kind === "EXPENSE") {
        res = await adminReviewEmployeeExpense(id, "APPROVE");
      } else if (kind === "REGULARIZATION") {
        res = await reviewRegularizationRequest(id, "APPROVED");
      }
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success("Approved successfully");
        startRefresh(() => router.refresh());
      }
    } catch {
      toast.error("Action failed. Please try again.");
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    const note = rejectNote.trim();
    if (!note) {
      toast.error("Please enter a short reason before rejecting.");
      return;
    }
    const { id, kind } = rejectTarget;
    setBusyActionId(id);
    try {
      let res: { error?: string; success?: boolean } | undefined;
      if (kind === "SUMMARY") {
        const fd = new FormData();
        fd.set("id", id);
        fd.set("action", "REJECT");
        fd.set("note", note);
        const r = await approveOrRejectSummary(fd);
        res = r.success ? {} : { error: "Failed to reject summary" };
      } else if (kind === "LOAD") {
        res = await reviewDeliveryCountRequest(id, "REJECTED", note);
      } else if (kind === "LEAVE") {
        res = await reviewLeave(id, "REJECTED", note);
      } else if (kind === "SALARY") {
        res = await rejectSalaryRequest(id, note);
      } else if (kind === "EXPENSE") {
        res = await adminReviewEmployeeExpense(id, "REJECT", note);
      } else if (kind === "REGULARIZATION") {
        res = await reviewRegularizationRequest(id, "REJECTED", note);
      }
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success("Rejected");
        setRejectTarget(null);
        setRejectNote("");
        startRefresh(() => router.refresh());
      }
    } catch {
      toast.error("Rejection failed. Please try again.");
    } finally {
      setBusyActionId(null);
    }
  }

  const { agency, kpis, stock, governance, fleet, attendance, monitoring, latestClosing, renewalAlerts } = data;
  const features = agency.enabledFeatures;
  const brand = agency.themeColor || "#2563eb";
  const activeMetrics = data.windows[windowKey];

  const comparisonLabel =
    windowKey === "today" ? "vs yesterday" : windowKey === "7d" ? "vs prior 7d" : "vs prior 30d";

  const chartSeries = useMemo(() => {
    if (windowKey === "30d") return data.trend30d;
    return data.trend30d.slice(-7);
  }, [data.trend30d, windowKey]);

  const activeProductSales = data.productSales[windowKey];
  const activeProductUnitsTotal = activeProductSales.reduce((s, p) => s + p.qty, 0);
  const activeExpenseCategories = data.expenseCategories[windowKey];
  const activeFleet = fleet[windowKey];
  const activeClosings = monitoring.cylinderClosings[windowKey];

  const hasAlerts =
    renewalAlerts.length > 0 ||
    stock.lowStockCount > 0 ||
    kpis.openComplaintsCount > 0 ||
    (latestClosing !== null && latestClosing.shortageAmount > 0);

  const punchPct = attendance.total > 0 ? Math.round((attendance.present / attendance.total) * 100) : 0;

  const attendanceDonutData = useMemo(() => {
    return [
      { name: "Present", value: attendance.present, color: "#10B981" },
      { name: "On Leave", value: attendance.onLeave, color: "#F59E0B" },
      { name: "Absent", value: attendance.absent + attendance.halfDay, color: "#CBD5E1" },
    ].filter((d) => d.value > 0);
  }, [attendance.present, attendance.onLeave, attendance.absent, attendance.halfDay]);

  const normalizedFilter = queueFilter.trim().toLowerCase();
  const filteredSummaries = useMemo(() => {
    if (!normalizedFilter) return governance.recentSummaries;
    return governance.recentSummaries.filter(
      (s) =>
        s.submittedByName.toLowerCase().includes(normalizedFilter) ||
        s.submittedByRoleLabel.toLowerCase().includes(normalizedFilter)
    );
  }, [governance.recentSummaries, normalizedFilter]);

  const filteredLoads = useMemo(() => {
    if (!normalizedFilter) return governance.pendingLoads;
    return governance.pendingLoads.filter((l) =>
      l.requestedByName.toLowerCase().includes(normalizedFilter)
    );
  }, [governance.pendingLoads, normalizedFilter]);

  const filteredClaims = useMemo(() => {
    if (!normalizedFilter) return governance.pendingClaims;
    return governance.pendingClaims.filter(
      (c) =>
        c.employeeName.toLowerCase().includes(normalizedFilter) ||
        c.title.toLowerCase().includes(normalizedFilter)
    );
  }, [governance.pendingClaims, normalizedFilter]);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return stock.items.filter((item) => {
      if (stockFilter === "cylinders" && !item.isCylinder) return false;
      if (stockFilter === "low" && !item.isLowStock) return false;
      if (q && !item.productName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stock.items, stockFilter, stockSearch]);

  const filteredRoster = useMemo(() => {
    const q = attendanceSearch.trim().toLowerCase();
    return attendance.roster.filter((r) => {
      if (attendanceTab === "punched" && r.status !== "PRESENT" && r.status !== "HALF_DAY") return false;
      if (attendanceTab === "late" && r.lateMinutes <= 0) return false;
      if (attendanceTab === "unpunched" && r.status !== "UNPUNCHED" && r.status !== "ABSENT") return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.roleLabel.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [attendance.roster, attendanceTab, attendanceSearch]);

  const quickDirectory = [
    { label: "Daily Sheet", href: "/admin/daily-sheet", icon: Calculator, featureKey: "stock" },
    { label: "Godown & Fleet", href: "/admin/godown", icon: Warehouse, featureKey: "godown" },
    { label: "Commercial Sales", href: "/admin/commercial-sales", icon: ShoppingCart, featureKey: "commercial_sales" },
    { label: "GST Invoicing", href: "/admin/gst-invoicing", icon: FileText, featureKey: "gst_invoicing" },
    { label: "Stock Register", href: "/admin/stock", icon: Boxes, featureKey: "stock" },
    { label: "Staff & Access", href: "/admin/staff-management", icon: Users, featureKey: "staff_management" },
    { label: "Data Export", href: "/admin/export", icon: FileDown, featureKey: "export" },
  ].filter((i) => isFeatureEnabled(features, i.featureKey));

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* ── Header Bar (HR Insights + Dreams ERP) ───────────────────────────── */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {data.labels.welcome}, {data.adminName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{agency.name}</span>
              <span>({data.todayDisplay})</span>
              {agency.oilCompany && (
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                  {agency.oilCompany}
                  {agency.distributorCode ? ` #${agency.distributorCode}` : ""}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span className={cn("w-1.5 h-1.5 rounded-full", autoSync ? "bg-emerald-500 animate-pulse" : "bg-slate-400")} />
                Synced {data.lastSyncedTime}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Refresh Control */}
            <button
              type="button"
              onClick={() =>
                startRefresh(() => {
                  router.refresh();
                })
              }
              title="Refresh live data"
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5 text-slate-500", isRefreshing && "animate-spin")}
                style={isRefreshing ? { color: brand } : undefined}
              />
              <span className="hidden sm:inline">{isRefreshing ? "Syncing" : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoSync((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border text-xs font-medium transition-colors",
                autoSync
                  ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400"
              )}
              title="Toggle 30-second live auto-sync"
            >
              <span>{autoSync ? "Live 30s" : "Paused"}</span>
            </button>
            {/* Period Switcher */}
            <div
              className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              role="group"
              aria-label="Time window"
            >
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "7d", label: "Last 7 Days" },
                  { id: "30d", label: "Last 30 Days" },
                ] as const
              ).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWindowKey(w.id)}
                  className={cn(
                    "px-2.5 py-1.5 rounded text-xs font-medium transition-colors",
                    windowKey === w.id
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {w.label}
                </button>
              ))}
            </div>

            {isFeatureEnabled(features, "export") && (
              <Link
                href="/admin/export"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <FileDown className="w-3.5 h-3.5 text-slate-500" />
                Export
              </Link>
            )}

            {isFeatureEnabled(features, "approvals") && (
              <Link
                href="/admin/approvals"
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: brand }}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Approvals Hub</span>
                {governance.totalPending > 0 && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums bg-white/20 text-white">
                    {governance.totalPending}
                  </span>
                )}
              </Link>
            )}
          </div>
        </header>

        {/* ── Operational Exception Strip ─────────────────────────────────────── */}
        {hasAlerts && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/20 px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Requires Attention
              </span>

              {renewalAlerts.slice(0, 3).map((a) => (
                <Link
                  key={a.id}
                  href="/admin/vehicle-management"
                  className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 hover:underline font-mono tabular-nums text-[11px]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  {a.name}: {a.daysLeft < 0 ? `expired ${Math.abs(a.daysLeft)}d ago` : `${a.daysLeft}d left`}
                </Link>
              ))}

              {stock.lowStockCount > 0 && (
                <Link
                  href="/admin/stock"
                  className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 hover:underline text-[11px] font-medium"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {stock.lowStockCount} low-stock SKU{stock.lowStockCount > 1 ? "s" : ""}
                </Link>
              )}

              {latestClosing && latestClosing.shortageAmount > 0 && (
                <Link
                  href="/admin/daily-closing"
                  className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-300 hover:underline text-[11px] font-mono tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Cash shortage {formatCurrency(latestClosing.shortageAmount)} ({formatDate(latestClosing.date)})
                </Link>
              )}

              {kpis.openComplaintsCount > 0 && (
                <Link
                  href="/admin/complaints"
                  className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:underline text-[11px] font-medium"
                >
                  <MessageSquarePlus className="w-3 h-3" />
                  {kpis.openComplaintsCount} open complaint{kpis.openComplaintsCount > 1 ? "s" : ""}
                </Link>
              )}
            </div>

            <Link href="/admin/expenses" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0">
              Manage renewals
            </Link>
          </div>
        )}

        {/* ── ROW 1: 3-Column Analytics Hero (Dreams ERP Signature Layout) ────── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (3 cols): Two Stacked Sparkline KPI Cards */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            {/* Sparkline KPI 1: Revenue & Collection */}
            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex-1 flex flex-col justify-between"
              style={{ borderTopWidth: "2px", borderTopColor: brand }}
            >
              <div className="p-4 pb-2 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Total Revenue ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                      {formatCurrency(activeMetrics.totalSales)}
                    </p>
                  </div>
                  <div
                    className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${brand}14`, color: brand }}
                  >
                    <Wallet className="w-4 h-4" />
                  </div>
                </div>
                <DeltaChip delta={activeMetrics.salesDeltaPct} label={comparisonLabel} />
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
                  <span>Cash {formatCompactINR(activeMetrics.cash)}</span>
                  <span>UPI {formatCompactINR(activeMetrics.online)}</span>
                  <span>Credit {formatCompactINR(activeMetrics.credit)}</span>
                </div>
              </div>

              <div className="h-[58px] w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartSeries} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="sparkPrimary" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={brand} stopOpacity={0.24} />
                          <stop offset="95%" stopColor={brand} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="totalRevenue"
                        stroke={brand}
                        strokeWidth={2}
                        fill="url(#sparkPrimary)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Sparkline KPI 2: Cylinders & Units Moved */}
            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex-1 flex flex-col justify-between"
              style={{ borderTopWidth: "2px", borderTopColor: "#D97706" }}
            >
              <div className="p-4 pb-2 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Cylinders & Units Moved
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                      {activeMetrics.totalCylinders.toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Boxes className="w-4 h-4" />
                  </div>
                </div>
                <DeltaChip delta={activeMetrics.cylindersDeltaPct} label={comparisonLabel} />
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
                  <span>Field {activeMetrics.fieldQty}</span>
                  <span>Comm {activeMetrics.commQty}</span>
                  <span>Pending {activeMetrics.pendingQty}</span>
                </div>
              </div>

              <div className="h-[58px] w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartSeries} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="sparkAmber" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#D97706" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#D97706" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="cylindersDelivered"
                        stroke="#D97706"
                        strokeWidth={2}
                        fill="url(#sparkAmber)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Col 2 (4 cols): Product Sales Distribution Horizontal Bar Chart */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cylinder & SKU Distribution
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Units sold by product ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                </p>
              </div>
              <Link
                href="/admin/analytics"
                className="text-xs font-medium hover:underline"
                style={{ color: brand }}
              >
                Analytics
              </Link>
            </div>

            <div className="h-[225px] w-full">
              {activeProductSales.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No sales recorded in this period.
                </div>
              ) : mounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeProductSales}
                    layout="vertical"
                    margin={{ top: 2, right: 16, left: 4, bottom: 2 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={96}
                      tick={{ fontSize: 11, fill: "#475569" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(37,99,235,0.05)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as ProductSaleSummary;
                        return (
                          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm">
                            <p className="font-semibold text-slate-900 dark:text-white">{row.name}</p>
                            <p className="font-mono tabular-nums mt-0.5 font-semibold" style={{ color: brand }}>
                              {row.qty} units ({formatCurrency(row.revenue)})
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="qty"
                      fill={brand}
                      radius={[0, 4, 4, 0]}
                      barSize={16}
                      background={{ fill: "rgba(148,163,184,0.12)", radius: 4 }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Total volume across top SKUs</span>
              <span className="font-mono tabular-nums font-semibold" style={{ color: brand }}>
                {activeProductUnitsTotal.toLocaleString("en-IN")} units
              </span>
            </div>
          </div>

          {/* Col 3 (5 cols): Revenue vs Expenses Dual-Line Area Chart */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Revenue vs Operating Expenses
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {windowKey === "30d"
                    ? "30-day daily cashflow comparison"
                    : windowKey === "today"
                      ? "7-day trend (including today)"
                      : "7-day daily cashflow comparison"}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: brand }} /> Revenue
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" /> Expenses
                </span>
              </div>
            </div>

            <div className="h-[225px] w-full">
              {mounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={brand} stopOpacity={0.2} />
                        <stop offset="95%" stopColor={brand} stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="expArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D97706" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#D97706" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={16}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactINR(Number(v))}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as DailyTrendPoint;
                        return (
                          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
                            <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                            <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
                              <div className="flex justify-between gap-4">
                                <span style={{ color: brand }}>Revenue</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.totalRevenue)}</span>
                              </div>
                              <div className="flex justify-between gap-4">
                                <span className="text-amber-600 dark:text-amber-400">Expenses</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.expenses)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area type="monotone" dataKey="totalRevenue" stroke={brand} strokeWidth={2} fill="url(#revArea)" />
                    <Area type="monotone" dataKey="expenses" stroke="#D97706" strokeWidth={2} fill="url(#expArea)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Period Expenses: {formatCurrency(activeMetrics.expenses)}</span>
              <span>
                Agency Liquidity: <strong className="text-slate-800 dark:text-slate-200">{formatCurrency(kpis.agencyLiquidity)}</strong>
              </span>
            </div>
          </div>
        </section>

        {/* ── ROW 2: Attendance Donut + Approvals Workbench + Fleet Rings ─────── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (4 cols): Attendance Summary Donut & Who's Away (HR Insights Image 1) */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Attendance Summary
                </h2>
              </div>
              <Link href="/admin/attendance" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                {data.labels.manage}
              </Link>
            </div>

            {attendance.available && attendance.total > 0 && attendanceDonutData.length > 0 ? (
              <>
                <div className="flex items-center gap-4">
                  <div className="relative w-[140px] h-[140px] shrink-0">
                    {mounted && (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={attendanceDonutData}
                            dataKey="value"
                            cx="50%"
                            cy="50%"
                            innerRadius={44}
                            outerRadius={62}
                            paddingAngle={3}
                            strokeWidth={0}
                          >
                            {attendanceDonutData.map((entry, idx) => (
                              <Cell key={idx} fill={entry.color} />
                            ))}
                          </Pie>
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {punchPct}%
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Present
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" /> Present
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {attendance.present}/{attendance.total}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-orange-500" /> On Leave
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {attendance.onLeave}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" /> Absent / Unpunched
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {attendance.absent + attendance.halfDay}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Who's Away / Unpunched */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Not Punched In Yet ({attendance.missing.length})
                  </p>
                  {attendance.missing.length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      All active staff accounted for today.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {attendance.missing.slice(0, 3).map((name) => (
                        <div key={name} className="flex items-center justify-between text-xs py-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {name.charAt(0).toUpperCase()}
                            </span>
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">{name}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
                            Unpunched
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                {attendance.available
                  ? "No attendance punches recorded yet today."
                  : "Attendance telemetry unavailable."}
              </div>
            )}
          </div>

          {/* Col 2 (4 cols): Governance & Approvals Queue */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 pt-4 pb-2 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Approvals & Action Queue
                </h2>
                <Link href="/admin/approvals" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                  {data.labels.viewAll}
                </Link>
              </div>

              <div className="flex items-center gap-3 overflow-x-auto scrollbar-none border-b border-slate-100 dark:border-slate-800 -mx-4 px-4">
                {(
                  [
                    {
                      id: "summaries",
                      label: "Summaries",
                      count: governance.counts.dailySummaries,
                      badgeClass:
                        "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                    },
                    {
                      id: "loads",
                      label: "Loads",
                      count: governance.counts.deliveryLoads,
                      badgeClass:
                        "bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300",
                    },
                    {
                      id: "claims",
                      label: "Claims",
                      count:
                        governance.counts.leaveRequests +
                        governance.counts.salaryRequests +
                        governance.counts.employeeExpenses,
                      badgeClass:
                        "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
                    },
                    {
                      id: "audit",
                      label: "Audits",
                      count:
                        governance.counts.godownEntries +
                        governance.counts.godownDayEnd +
                        governance.counts.cashierReports,
                      badgeClass:
                        "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
                    },
                  ] as const
                ).map((tab) => {
                  const active = approvalTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setApprovalTab(tab.id);
                        setExpandedRowId(null);
                      }}
                      className={cn(
                        "relative pb-2 text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 transition-colors",
                        active ? "text-slate-900 dark:text-white font-semibold" : "text-slate-500 dark:text-slate-400"
                      )}
                    >
                      <span>{tab.label}</span>
                      {tab.count > 0 && (
                        <span className={cn("font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums", tab.badgeClass)}>
                          {tab.count}
                        </span>
                      )}
                      {active && (
                        <motion.span
                          layoutId="erp-approval-tab"
                          className="absolute inset-x-0 bottom-0 h-[2px]"
                          style={{ backgroundColor: brand }}
                          transition={{ type: "spring", stiffness: 450, damping: 35 }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {approvalTab !== "audit" && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queueFilter}
                    onChange={(e) => setQueueFilter(e.target.value)}
                    placeholder="Filter employee..."
                    aria-label="Filter approval queue"
                    className="h-7 w-full pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                  />
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto max-h-[260px] divide-y divide-slate-100 dark:divide-slate-800">
              <AnimatePresence mode="wait">
                {approvalTab === "summaries" && (
                  <motion.div key="summaries" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    {filteredSummaries.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">{data.labels.noData}</div>
                    ) : (
                      filteredSummaries.map((s) => {
                        const expanded = expandedRowId === s.id;
                        const kindMeta = REQUEST_KIND_META.SUMMARY;
                        return (
                          <div key={s.id} className={cn("px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", kindMeta.borderLeft)}>
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedRowId(expanded ? null : s.id)}
                                className="flex items-center gap-2 min-w-0 text-left"
                              >
                                {expanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", kindMeta.badge)}>
                                      {kindMeta.label}
                                    </span>
                                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {s.submittedByName}
                                    </p>
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {s.submittedByRoleLabel} | <span className="font-mono">{formatDate(s.date)}</span>
                                  </p>
                                </div>
                              </button>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <StatusChip status={s.status} />
                                {s.status === "PENDING" ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyActionId === s.id}
                                      onClick={() => handleQuickApprove(s.id, "SUMMARY")}
                                      title="Approve daily summary"
                                      className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                                    >
                                      {busyActionId === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyActionId === s.id}
                                      onClick={() => {
                                        setRejectTarget({ id: s.id, kind: "SUMMARY", label: s.submittedByName });
                                        setRejectNote("");
                                      }}
                                      title="Reject daily summary"
                                      className="inline-flex items-center justify-center w-6 h-6 rounded border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </>
                                ) : (
                                  <Link href={`/admin/approvals?tab=daily&id=${s.id}`} className="text-[11px] font-semibold hover:underline" style={{ color: brand }}>
                                    {data.labels.review}
                                  </Link>
                                )}
                              </div>
                            </div>
                            {expanded && (
                              <div className="mt-1.5 pl-5 text-[11px] text-slate-500 dark:text-slate-400">
                                <p>Manager review: {s.approvedByManagerName || "Pending"}</p>
                                {s.managerNote && <p>Note: {s.managerNote}</p>}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </motion.div>
                )}

                {approvalTab === "loads" && (
                  <motion.div key="loads" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    {filteredLoads.length === 0 ? (
                      <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        <Check className="w-4 h-4 inline mr-1" /> All load requests cleared
                      </div>
                    ) : (
                      filteredLoads.map((req) => {
                        const kindMeta = REQUEST_KIND_META.LOAD;
                        return (
                          <div key={req.id} className={cn("px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", kindMeta.borderLeft)}>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", kindMeta.badge)}>
                                  {kindMeta.label}
                                </span>
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {req.requestedByName}
                                </p>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                {formatDate(req.date)} | {req.totalRequested} cylinders
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyActionId === req.id}
                                onClick={() => handleQuickApprove(req.id, "LOAD")}
                                title="Approve load request"
                                className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                {busyActionId === req.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                              <button
                                type="button"
                                disabled={busyActionId === req.id}
                                onClick={() => {
                                  setRejectTarget({ id: req.id, kind: "LOAD", label: `${req.requestedByName} (${req.totalRequested} cyl)` });
                                  setRejectNote("");
                                }}
                                title="Reject load request"
                                className="inline-flex items-center justify-center w-6 h-6 rounded border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </motion.div>
                )}

                {approvalTab === "claims" && (
                  <motion.div key="claims" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    {filteredClaims.length === 0 ? (
                      <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        <Check className="w-4 h-4 inline mr-1" /> No pending claims
                      </div>
                    ) : (
                      filteredClaims.map((c) => {
                        const kindMeta = REQUEST_KIND_META[c.kind];
                        return (
                          <div key={`${c.kind}-${c.id}`} className={cn("px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", kindMeta.borderLeft)}>
                            <Link href={c.href} className="min-w-0 flex-1 group">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", kindMeta.badge)}>
                                  {kindMeta.label}
                                </span>
                                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:underline truncate">
                                  {c.employeeName}
                                </span>
                                {c.status === "MANAGER_APPROVED" && (
                                  <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                                    Mgr Verified
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {c.title} ({c.meta})
                              </p>
                            </Link>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyActionId === c.id}
                                onClick={() => handleQuickApprove(c.id, c.kind)}
                                title={`Approve ${kindMeta.section.toLowerCase()}`}
                                className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                {busyActionId === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                              <button
                                type="button"
                                disabled={busyActionId === c.id}
                                onClick={() => {
                                  setRejectTarget({ id: c.id, kind: c.kind, label: `${c.employeeName} — ${c.title}` });
                                  setRejectNote("");
                                }}
                                title={`Reject ${kindMeta.section.toLowerCase()}`}
                                className="inline-flex items-center justify-center w-6 h-6 rounded border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </motion.div>
                )}

                {approvalTab === "audit" && (
                  <motion.div key="audit" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="p-4 space-y-2.5">
                    <Link href="/admin/approvals?tab=godown-day-end" className="flex items-center justify-between p-2.5 rounded border border-slate-200 dark:border-slate-800 border-l-2 border-l-teal-500 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-xs">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30 shrink-0">
                          GODOWN
                        </span>
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">Day-End Reports</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">{governance.counts.godownDayEnd}</span>
                    </Link>
                    <Link href="/admin/approvals?tab=cashier-reports" className="flex items-center justify-between p-2.5 rounded border border-slate-200 dark:border-slate-800 border-l-2 border-l-indigo-500 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-xs">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 shrink-0">
                          CASHIER
                        </span>
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">Verification Reports</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">{governance.counts.cashierReports}</span>
                    </Link>
                    <Link href="/admin/godown" className="flex items-center justify-between p-2.5 rounded border border-slate-200 dark:border-slate-800 border-l-2 border-l-amber-500 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-xs">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 shrink-0">
                          PLANT
                        </span>
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">Supply Entries</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">{governance.counts.godownEntries}</span>
                    </Link>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Col 3 (4 cols): Fleet Dispatch & Circular Utilization Rings (Dreams ERP Image 3/4) */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-slate-500" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Fleet & Route Utilization
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {activeFleet.activeVehicles}/{activeFleet.totalVehicles} active | {activeFleet.totalDelivered}/{activeFleet.totalLoaded} delivered ({windowKey === "today" ? "today" : windowKey})
                  </p>
                </div>
              </div>
              <Link href="/admin/godown" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                {data.labels.viewAll}
              </Link>
            </div>

            {activeFleet.vehicles.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No delivery vehicles registered.{" "}
                <Link href="/admin/vehicle-management" className="hover:underline" style={{ color: brand }}>
                  Add vehicle
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto max-h-[250px]">
                {activeFleet.vehicles.slice(0, 5).map((v) => (
                  <div key={v.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {v.vehicleNo} <span className="font-normal text-slate-500 dark:text-slate-400">({v.vehicleName})</span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Driver: {v.driverName}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {v.tripCount > 0 ? (
                        <>
                          <p className="text-[10px] text-slate-400">Delivered / Load</p>
                          <p className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                            {v.deliveredCount} / {v.loadedCount}
                          </p>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {windowKey === "today" ? "No trip today" : `No trip (${windowKey})`}
                        </span>
                      )}
                    </div>
                    {v.tripCount > 0 ? (
                      <CircularProgressRing pct={v.completionPct} color={brand} />
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                        Idle
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ── ROW 3: Costs & Cash Closing (4 cols) + Master Stock Ledger (8 cols) ── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (4 cols): Expense Breakdown (Sypher Image 2) + Cash Closing */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Costs by Category ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                </h2>
                <Link href="/admin/expenses" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                  Expenses
                </Link>
              </div>

              <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden flex gap-0.5">
                {activeExpenseCategories.length === 0 ? (
                  <div className="w-full h-full bg-slate-200 dark:bg-slate-700" />
                ) : (
                  activeExpenseCategories.map((cat, idx) => (
                    <div
                      key={cat.category}
                      style={{
                        width: `${Math.max(4, cat.sharePct)}%`,
                        backgroundColor: EXPENSE_BAR_COLORS[idx % EXPENSE_BAR_COLORS.length],
                      }}
                    />
                  ))
                )}
              </div>

              {activeExpenseCategories.length === 0 ? (
                <p className="text-xs text-slate-400">No expenses logged in this period.</p>
              ) : (
                <div className="space-y-1.5">
                  {activeExpenseCategories.map((cat, idx) => (
                    <div key={cat.category} className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: EXPENSE_BAR_COLORS[idx % EXPENSE_BAR_COLORS.length] }}
                        />
                        <span className="truncate">{cat.category}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                        {formatCurrency(cat.amount)} <span className="text-slate-400">({cat.sharePct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Latest Daily Closing + Credit Snapshot */}
            <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Latest Daily Closing
                </span>
                <Link href="/admin/daily-closing" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                  Inspect
                </Link>
              </div>
              {latestClosing ? (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-slate-500 dark:text-slate-400">{formatDate(latestClosing.date)}</span>
                    <StatusChip status={latestClosing.status} />
                  </div>
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">Cash + Online</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{formatCurrency(latestClosing.totalCollection)}</span>
                  </div>
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">Commercial Udhari Due</span>
                    <span className="font-semibold text-amber-700 dark:text-amber-400">{formatCurrency(kpis.commercialReceivables)}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">No closings recorded yet.</p>
              )}

              {data.agencyAccounts.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>Agency Bank & Cash Accounts</span>
                    <Link href="/admin/accounts/agency-account" className="hover:underline" style={{ color: brand }}>
                      Manage
                    </Link>
                  </div>
                  {data.agencyAccounts.slice(0, 2).map((acc) => (
                    <div key={acc.id} className="flex items-center justify-between text-xs py-1">
                      <span className="text-slate-700 dark:text-slate-300 truncate">
                        {acc.name}{acc.bankName ? ` (${acc.bankName})` : ""}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                        {formatCurrency(acc.currentBalance)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Col 2 (8 cols): Live Cylinder & Product Stock Ledger (Dreams ERP Image 4 Table) */}
          <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live Cylinder & Product Stock Ledger
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Godown Filled: {stock.totalGodownFilled} | Godown Empty: {stock.totalGodownEmpty} | Office Stock: {stock.totalOfficeStock}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px]">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "cylinders", label: "Cylinders" },
                      { id: "low", label: `Low (${stock.lowStockCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStockFilter(f.id)}
                      className={cn(
                        "px-2 py-1 rounded-[3px] font-medium transition-colors",
                        stockFilter === f.id
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs"
                          : "text-slate-500 dark:text-slate-400"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Search SKU..."
                    aria-label="Search stock ledger"
                    className="h-7 w-36 sm:w-44 pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                  />
                </div>

                <Link href="/admin/stock" className="text-xs font-medium hover:underline whitespace-nowrap" style={{ color: brand }}>
                  Stock Register
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-3 text-right">Godown Filled</th>
                    <th className="py-2.5 px-3 text-right">Empty</th>
                    <th className="py-2.5 px-3 text-right">Office</th>
                    <th className="py-2.5 px-3 text-right">Unit Cost</th>
                    <th className="py-2.5 px-3 text-right">Sale Rate</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStock.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                        No matching products found.
                      </td>
                    </tr>
                  ) : (
                    filteredStock.map((item) => {
                      const available = item.godownFilled + item.officeStock;
                      const outOfStock = available <= 0;
                      return (
                        <tr key={item.productId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  "w-2 h-2 rounded-full shrink-0",
                                  item.isCylinder ? "bg-emerald-500" : "bg-slate-400"
                                )}
                              />
                              <span>{item.productName}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {item.godownFilled}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {item.isCylinder ? item.godownEmpty : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {item.officeStock}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatCurrency(item.unitCost)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {formatCurrency(item.saleRate)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {outOfStock ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
                                Out of Stock
                              </span>
                            ) : item.isLowStock ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                Low Stock
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                In Stock
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ── ROW 4: Live Attendance Monitoring & Enterprise Feature Monitors ─── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 7 cols: Live Attendance Monitoring Console */}
          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Live Attendance Monitoring
                    </h2>
                    {attendance.shiftWindow && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                        Shift {attendance.shiftWindow}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                    Punched {attendance.present}/{attendance.total} | Late {attendance.lateCount} | GPS Verified {attendance.gpsVerifiedCount} | Regularizations {attendance.regularizationsPendingCount}
                  </p>
                </div>

                <Link
                  href="/admin/attendance"
                  className="text-xs font-medium hover:underline whitespace-nowrap self-start sm:self-center"
                  style={{ color: brand }}
                >
                  Open Attendance Console
                </Link>
              </div>

              {/* 7-Day Attendance Rate Strip */}
              <div className="grid grid-cols-7 gap-1.5">
                {attendance.trend7d.map((day) => (
                  <div
                    key={day.dateKey}
                    className="rounded border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-2 py-1.5 text-center"
                  >
                    <p className="text-[10px] text-slate-400 truncate">{day.label}</p>
                    <p className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {day.ratePct}%
                    </p>
                    <div className="h-1 w-full bg-slate-200 dark:bg-slate-800 rounded-full mt-1 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          day.ratePct >= 80
                            ? "bg-emerald-500"
                            : day.ratePct >= 50
                              ? "bg-amber-500"
                              : "bg-rose-500"
                        )}
                        style={{ width: `${day.ratePct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Filter Tabs + Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                  {(
                    [
                      { id: "all", label: `All (${attendance.roster.length})` },
                      { id: "punched", label: `Punched (${attendance.present + attendance.halfDay})` },
                      { id: "late", label: `Late (${attendance.lateCount})` },
                      { id: "unpunched", label: `Unpunched (${attendance.missing.length})` },
                      { id: "regularizations", label: `Regularizations (${attendance.regularizationsPendingCount})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAttendanceTab(t.id)}
                      style={attendanceTab === t.id ? { backgroundColor: brand } : undefined}
                      className={cn(
                        "px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors",
                        attendanceTab === t.id
                          ? "text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {attendanceTab !== "regularizations" && (
                  <div className="relative shrink-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={attendanceSearch}
                      onChange={(e) => setAttendanceSearch(e.target.value)}
                      placeholder="Filter staff..."
                      aria-label="Filter attendance roster"
                      className="h-7 w-full sm:w-40 pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Roster or Regularizations Body */}
            <div className="flex-1 overflow-x-auto max-h-[275px] overflow-y-auto">
              {attendanceTab === "regularizations" ? (
                attendance.regularizations.length === 0 ? (
                  <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-4 h-4 inline mr-1" /> No pending attendance regularization requests
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendance.regularizations.map((reg) => {
                      const regMeta = REQUEST_KIND_META.REGULARIZATION;
                      return (
                        <div key={reg.id} className={cn("px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", regMeta.borderLeft)}>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", regMeta.badge)}>
                                {regMeta.label}
                              </span>
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {reg.employeeName}
                              </p>
                              <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">({formatDate(reg.date)})</span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {reg.reason}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyActionId === reg.id}
                              onClick={() => handleQuickApprove(reg.id, "REGULARIZATION")}
                              title="Approve regularization"
                              className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {busyActionId === reg.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              disabled={busyActionId === reg.id}
                              onClick={() => {
                                setRejectTarget({ id: reg.id, kind: "REGULARIZATION", label: reg.employeeName });
                                setRejectNote("");
                              }}
                              title="Reject regularization"
                              className="inline-flex items-center justify-center w-6 h-6 rounded border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 z-10 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-4">Employee</th>
                      <th className="py-2 px-3">Role</th>
                      <th className="py-2 px-3">Punch In</th>
                      <th className="py-2 px-3">Punch Out</th>
                      <th className="py-2 px-3 text-center">GPS</th>
                      <th className="py-2 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRoster.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                          No matching staff records.
                        </td>
                      </tr>
                    ) : (
                      filteredRoster.map((emp) => (
                        <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100">
                            <div className="flex items-center gap-2">
                              <span>{emp.name}</span>
                              {emp.lateMinutes > 0 && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                  +{emp.lateMinutes}m late
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{emp.roleLabel}</td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {emp.punchInDisplay || "—"}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {emp.punchOutDisplay || "—"}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {emp.hasGps ? (
                              <span title="GPS coordinates logged" className="inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                                <MapPin className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-700">—</span>
                            )}
                          </td>
                          <td className="py-2 px-4 text-right">
                            <StatusChip status={emp.status} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Right 5 cols: Enterprise Operational & Risk Monitors */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* 4 Live Feature Telemetry Cards */}
            <div className="grid grid-cols-2 gap-3">
              {/* Cylinder Closing Audit */}
              <Link
                href="/admin/cylinder-closing"
                className={cn(
                  "rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 transition-colors space-y-1.5 hover:border-slate-300 dark:hover:border-slate-700",
                  activeClosings.netVariance > 0
                    ? "border-t-2 border-t-amber-500"
                    : activeClosings.totalCount > 0 && activeClosings.pendingCount === 0
                      ? "border-t-2 border-t-emerald-500"
                      : ""
                )}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium">Cylinder Closings</span>
                  <PackageCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {activeClosings.confirmedCount}/{activeClosings.totalCount}
                  <span className="text-xs font-normal text-slate-400 ml-1">confirmed</span>
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Variance: {activeClosings.netVariance} | Damaged: {activeClosings.damagedCount}
                </p>
              </Link>

              {/* Security Requests */}
              <Link
                href="/admin/security"
                className={cn(
                  "rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 transition-colors space-y-1.5 hover:border-slate-300 dark:hover:border-slate-700",
                  monitoring.pendingSecurityRequestsCount > 0 && "border-t-2 border-t-amber-500"
                )}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium">Security Queue</span>
                  <KeyRound
                    className={cn(
                      "w-3.5 h-3.5",
                      monitoring.pendingSecurityRequestsCount > 0 ? "text-amber-500" : "text-slate-400"
                    )}
                  />
                </div>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {monitoring.pendingSecurityRequestsCount}
                  <span className="text-xs font-normal text-slate-400 ml-1">pending</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Password & PIN reset requests
                </p>
              </Link>

              {/* Cheques & PDC Watch */}
              <Link
                href="/admin/accounts/dashboard"
                className={cn(
                  "rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 transition-colors space-y-1.5 hover:border-slate-300 dark:hover:border-slate-700",
                  monitoring.bouncedChequesCount > 0 && "border-t-2 border-t-rose-500"
                )}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium">Cheque & PDC Watch</span>
                  <ShieldAlert
                    className={cn(
                      "w-3.5 h-3.5",
                      monitoring.bouncedChequesCount > 0 ? "text-rose-500" : "text-slate-400"
                    )}
                  />
                </div>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatCompactINR(monitoring.pendingChequesAmount)}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {monitoring.pendingChequesCount} active | {monitoring.bouncedChequesCount} bounced
                </p>
              </Link>

              {/* Oil Company Ledger & Complaints */}
              <Link
                href="/admin/complaints"
                className={cn(
                  "rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 transition-colors space-y-1.5 hover:border-slate-300 dark:hover:border-slate-700",
                  kpis.openComplaintsCount > 0 && "border-t-2 border-t-amber-500"
                )}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium">Oil Co. & Complaints</span>
                  <MessageSquarePlus
                    className={cn(
                      "w-3.5 h-3.5",
                      kpis.openComplaintsCount > 0 ? "text-amber-500" : "text-slate-400"
                    )}
                  />
                </div>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatCompactINR(monitoring.oilCompanyNetPayable)}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Oil Co. payable | {kpis.openComplaintsCount} open complaints
                </p>
              </Link>
            </div>

            {/* Monthly Delivery Targets Monitor */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4" style={{ color: brand }} />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Monthly Delivery Targets
                  </h3>
                </div>
                <Link
                  href="/admin/analytics?tab=delivery"
                  className="text-xs font-medium hover:underline"
                  style={{ color: brand }}
                >
                  Targets
                </Link>
              </div>

              {monitoring.deliveryTargets.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  No delivery quotas configured for this month.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {monitoring.deliveryTargets.slice(0, 4).map((dt) => (
                    <div key={dt.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {dt.employeeName}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {dt.achievedQty}/{dt.targetQty} ({dt.pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${dt.pct}%`,
                            backgroundColor: dt.pct >= 80 ? "#10B981" : dt.pct >= 45 ? brand : "#F59E0B",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── ROW 5: Priority Checklist, Top Debtors & Plant Arrivals ───────── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (4 cols): Today's Priority Checklist (DB To-Do List + Live Workflows) */}
          {(() => {
            const wfWin = monitoring.workflowWindows[windowKey];
            const wfAll = monitoring.workflowWindows.all;
            const checklist = [
              {
                label: "Daily summary approvals",
                pending: wfWin.dailySummaries,
                older: Math.max(0, wfAll.dailySummaries - wfWin.dailySummaries),
                href: "/admin/approvals?tab=daily",
              },
              {
                label: "Delivery load requests",
                pending: wfWin.deliveryLoads,
                older: Math.max(0, wfAll.deliveryLoads - wfWin.deliveryLoads),
                href: "/admin/approvals?tab=delivery",
              },
              {
                label: "Attendance regularizations",
                pending: wfWin.regularizations,
                older: Math.max(0, wfAll.regularizations - wfWin.regularizations),
                href: "/admin/attendance",
              },
              {
                label: "Godown day-end audit",
                pending: wfWin.godownDayEnd,
                older: Math.max(0, wfAll.godownDayEnd - wfWin.godownDayEnd),
                href: "/admin/approvals?tab=godown-day-end",
              },
              {
                label: "Cashier verification",
                pending: wfWin.cashierReports,
                older: Math.max(0, wfAll.cashierReports - wfWin.cashierReports),
                href: "/admin/approvals?tab=cashier-reports",
              },
              {
                label: "Low-stock replenishment",
                pending: wfWin.lowStock,
                older: 0,
                href: "/admin/stock",
              },
            ];
            const clearedCount = checklist.filter((i) => i.pending === 0).length;
            const todoCompletedCount = todoTasks.filter((t) => t.status === "COMPLETED").length;
            const todoPendingCount = todoTasks.length - todoCompletedCount;
            const totalTodos = todoTasks.length;
            const ringPct =
              checklistView === "todos"
                ? totalTodos > 0
                  ? Math.round((todoCompletedCount / totalTodos) * 100)
                  : 100
                : Math.round((clearedCount / checklist.length) * 100);
            const priorityPill: Record<PriorityTaskDTO["priority"], string> = {
              URGENT: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
              HIGH: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
              MEDIUM: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
              LOW: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
            };
            const priorityBorder: Record<PriorityTaskDTO["priority"], string> = {
              URGENT: "border-l-2 border-l-rose-500",
              HIGH: "border-l-2 border-l-amber-500",
              MEDIUM: "border-l-2 border-l-blue-500",
              LOW: "border-l-2 border-l-slate-400",
            };

            return (
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <ListChecks className="w-4 h-4 shrink-0" style={{ color: brand }} />
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          Today&apos;s Priority Checklist
                        </h2>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {checklistView === "todos"
                            ? `${todoCompletedCount}/${totalTodos} tasks done`
                            : `${clearedCount}/${checklist.length} workflows clear`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href="/admin/accounts/checklist"
                        className="text-[11px] font-medium hover:underline"
                        style={{ color: brand }}
                      >
                        Manage
                      </Link>
                      <CircularProgressRing pct={ringPct} color={ringPct === 100 ? "#10B981" : brand} size={38} />
                    </div>
                  </div>

                  {/* Mode Toggle: To-Dos vs Live Workflows */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setChecklistView("todos")}
                        className={cn(
                          "px-2.5 py-1 rounded font-medium transition-colors inline-flex items-center gap-1",
                          checklistView === "todos"
                            ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-500 dark:text-slate-400"
                        )}
                      >
                        <span>My Tasks</span>
                        <span className="font-mono text-[10px] px-1 rounded bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 tabular-nums">
                          {todoPendingCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setChecklistView("workflows")}
                        className={cn(
                          "px-2.5 py-1 rounded font-medium transition-colors inline-flex items-center gap-1",
                          checklistView === "workflows"
                            ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-500 dark:text-slate-400"
                        )}
                      >
                        <span>Workflows</span>
                        <span className="font-mono text-[10px] px-1 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 tabular-nums">
                          {checklist.length - clearedCount}
                        </span>
                      </button>
                    </div>
                    {checklistView === "todos" && (
                      <button
                        type="button"
                        onClick={() =>
                          setTodoModal({
                            mode: "create",
                            title: "",
                            description: "",
                            category: "FINANCE",
                            priority: "MEDIUM",
                            status: "PENDING",
                            dueDate: monitoring.todayDateKey,
                          })
                        }
                        className="text-[11px] font-semibold inline-flex items-center gap-0.5 hover:underline"
                        style={{ color: brand }}
                      >
                        <Plus className="w-3 h-3" /> Details
                      </button>
                    )}
                  </div>

                  {checklistView === "todos" && (
                    <form onSubmit={handleDashboardAddTodo} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={quickTodoTitle}
                        onChange={(e) => setQuickTodoTitle(e.target.value)}
                        placeholder="Add priority to-do..."
                        className="h-7 flex-1 min-w-0 px-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                      />
                      <select
                        value={quickTodoPriority}
                        onChange={(e) => setQuickTodoPriority(e.target.value as PriorityTaskDTO["priority"])}
                        aria-label="New task priority"
                        className="h-7 px-1.5 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                      >
                        <option value="URGENT">Urg</option>
                        <option value="HIGH">High</option>
                        <option value="MEDIUM">Med</option>
                        <option value="LOW">Low</option>
                      </select>
                      <button
                        type="submit"
                        disabled={todoBusyId === "quick-add" || !quickTodoTitle.trim()}
                        aria-label="Add task"
                        className="h-7 px-2 rounded text-white text-xs font-semibold inline-flex items-center justify-center disabled:opacity-50 shrink-0"
                        style={{ backgroundColor: brand }}
                      >
                        {todoBusyId === "quick-add" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </form>
                  )}
                </div>

                {checklistView === "todos" ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[215px] overflow-y-auto -mx-1 px-1">
                    {todoTasks.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                        No priority tasks yet. Add one above or{" "}
                        <Link href="/admin/accounts/checklist" className="underline" style={{ color: brand }}>
                          open full checklist
                        </Link>
                        .
                      </div>
                    ) : (
                      todoTasks.slice(0, 8).map((task) => {
                        const isDone = task.status === "COMPLETED";
                        const busy = todoBusyId === task.id;
                        return (
                          <div
                            key={task.id}
                            className={cn(
                              "py-2 pl-2 pr-1 flex items-center justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors",
                              isDone ? "border-l-2 border-l-emerald-500" : priorityBorder[task.priority]
                            )}
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDashboardToggleTodo(task)}
                                title={isDone ? "Mark pending" : "Mark complete"}
                                className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-600 disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isDone ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={cn(
                                    "truncate text-xs",
                                    isDone
                                      ? "line-through text-slate-400 dark:text-slate-500"
                                      : "font-medium text-slate-800 dark:text-slate-200"
                                  )}
                                >
                                  {task.title}
                                </p>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span className={cn("text-[9px] font-bold uppercase px-1 py-0.2 rounded border", priorityPill[task.priority])}>
                                    {task.priority}
                                  </span>
                                  <span className="text-[9px] font-mono text-slate-400">
                                    {task.category}
                                    {task.dueDate ? ` · ${formatDate(task.dueDate)}` : ""}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setTodoModal({
                                    mode: "edit",
                                    id: task.id,
                                    title: task.title,
                                    description: task.description ?? "",
                                    category: task.category,
                                    priority: task.priority,
                                    status: task.status,
                                    dueDate: task.dueDate ? task.dueDate.slice(0, 10) : "",
                                  })
                                }
                                title="Edit task"
                                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDashboardDeleteTodo(task)}
                                title="Delete task"
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {checklist.map((item) => {
                      const done = item.pending === 0;
                      return (
                        <Link
                          key={item.label}
                          href={item.href}
                          className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2
                              className={cn(
                                "w-3.5 h-3.5 shrink-0",
                                done ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"
                              )}
                            />
                            <span
                              className={cn(
                                "truncate",
                                done
                                  ? "text-slate-400 dark:text-slate-500 line-through"
                                  : "font-medium text-slate-800 dark:text-slate-200"
                              )}
                            >
                              {item.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {done ? (
                              <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                Clear
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold tabular-nums bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                {item.pending} due
                              </span>
                            )}
                            {item.older > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                +{item.older} older
                              </span>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Col 2 (4 cols): Top Commercial Debtors (Udhari Watchlist) */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Top Commercial Debtors
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Total Due: {formatCurrency(kpis.commercialReceivables)}
                  </p>
                </div>
              </div>
              <Link href="/admin/credit-ledger" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                Credit Ledger
              </Link>
            </div>

            {monitoring.topDebtors.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                No outstanding commercial udhari balances.
              </div>
            ) : (
              <div className="space-y-2.5">
                {(() => {
                  const maxBal = Math.max(...monitoring.topDebtors.map((d) => d.balance), 1);
                  return monitoring.topDebtors.map((d) => {
                    const pct = Math.round((d.balance / maxBal) * 100);
                    return (
                      <div key={d.customerId} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {d.name}
                            {d.customerCode ? (
                              <span className="ml-1.5 text-[10px] font-mono text-slate-400">#{d.customerCode}</span>
                            ) : null}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                            {formatCurrency(d.balance)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>

          {/* Col 3 (4 cols): Recent Plant Arrivals & Open Complaints */}
          {(() => {
            const windowCutoffKey =
              windowKey === "today"
                ? monitoring.todayDateKey
                : (() => {
                  const d = new Date(`${monitoring.todayDateKey}T12:00:00Z`);
                  d.setUTCDate(d.getUTCDate() - (windowKey === "7d" ? 6 : 29));
                  return d.toISOString().slice(0, 10);
                })();
            const windowArrivals = monitoring.recentPlantArrivals.filter(
              (g) => g.dateKey >= windowCutoffKey
            );
            const activeArrivals =
              plantArrivalView === "all" ? monitoring.recentPlantArrivals : windowArrivals;
            const totalFilled = activeArrivals.reduce((s, g) => s + g.filledReceived, 0);
            const totalEmpty = activeArrivals.reduce((s, g) => s + g.emptyReturned, 0);
            const windowLabel =
              windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days";

            return (
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Warehouse className="w-4 h-4 shrink-0" style={{ color: brand }} />
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          Recent Plant Arrivals
                        </h2>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {activeArrivals.length} {plantArrivalView === "all" ? "total" : `in ${windowLabel}`} · +{totalFilled}F / -{totalEmpty}E
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setPlantArrivalView("period")}
                          className={cn(
                            "px-1.5 py-0.5 rounded font-medium transition-colors",
                            plantArrivalView === "period"
                              ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                              : "text-slate-500 dark:text-slate-400"
                          )}
                        >
                          {windowKey === "today" ? "Day" : windowKey.toUpperCase()}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlantArrivalView("all")}
                          className={cn(
                            "px-1.5 py-0.5 rounded font-medium transition-colors",
                            plantArrivalView === "all"
                              ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                              : "text-slate-500 dark:text-slate-400"
                          )}
                        >
                          All ({monitoring.recentPlantArrivals.length})
                        </button>
                      </div>
                      <Link href="/admin/godown" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                        Godown
                      </Link>
                    </div>
                  </div>

                  {activeArrivals.length === 0 ? (
                    <div className="py-4 text-center space-y-1.5">
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        No plant arrivals logged for {windowLabel}.
                      </p>
                      {monitoring.recentPlantArrivals.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPlantArrivalView("all")}
                          className="text-[11px] font-medium hover:underline"
                          style={{ color: brand }}
                        >
                          View all {monitoring.recentPlantArrivals.length} arrivals
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[210px] overflow-y-auto -mx-1 px-1">
                      {activeArrivals.map((g) => (
                        <div key={g.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={cn(
                                  "text-[9px] font-bold uppercase px-1.5 py-0.2 rounded border shrink-0",
                                  g.source === "TRUCK"
                                    ? "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30"
                                    : "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30"
                                )}
                              >
                                {g.source === "TRUCK" ? "TRUCK" : "STOCK"}
                              </span>
                              <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {g.vehicleNo} {g.ervNo ? <span className="font-mono text-[10px] text-slate-400">({g.ervNo})</span> : null}
                              </p>
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              {formatDate(g.entryDate)} | +{g.filledReceived} Filled / -{g.emptyReturned} Empty
                              {g.productLabel ? ` · ${g.productLabel}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <StatusChip status={g.status} />
                            {g.source === "TRUCK" && g.status === "PENDING" && (
                              <button
                                type="button"
                                disabled={plantBusyId === g.id}
                                onClick={() => handleApprovePlantArrival(g.id)}
                                title="Approve plant truck arrival"
                                className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                {plantBusyId === g.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Open Customer Complaints ({kpis.openComplaintsCount})
                    </span>
                    <Link href="/admin/complaints" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                      Resolve
                    </Link>
                  </div>
                  {monitoring.recentComplaints.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      Zero open customer complaints.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {monitoring.recentComplaints.slice(0, 2).map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {c.customerName} <span className="text-slate-400">({c.category.replace(/_/g, " ")})</span>
                          </span>
                          <StatusChip status={c.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </section>

        {/* ── ROW 6: Clean Module Shortcuts Bar ───────────────────────────────── */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Quick Navigation
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {quickDirectory.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <Icon className="w-3.5 h-3.5" style={{ color: brand }} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ── Inline Rejection Reason Modal ───────────────────────────────────── */}
        {rejectTarget && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Reject request"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          >
            <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Reject Request
                  </h3>
                  <span
                    className={cn(
                      "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border",
                      REQUEST_KIND_META[rejectTarget.kind].badge
                    )}
                  >
                    {REQUEST_KIND_META[rejectTarget.kind].label} · {REQUEST_KIND_META[rejectTarget.kind].section}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Provide a reason for rejecting <span className="font-semibold text-slate-800 dark:text-slate-200">{rejectTarget.label}</span>.
                </p>
              </div>
              <textarea
                rows={3}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Enter rejection reason..."
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectNote("");
                  }}
                  className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyActionId === rejectTarget.id}
                  onClick={handleConfirmReject}
                  className="h-8 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {busyActionId === rejectTarget.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirm Reject
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Priority Task Create / Edit Modal ───────────────────────────────── */}
        {todoModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={todoModal.mode === "create" ? "Create priority task" : "Edit priority task"}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          >
            <form
              onSubmit={handleDashboardSaveTodoModal}
              className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4" style={{ color: brand }} />
                  {todoModal.mode === "create" ? "Create Priority Task" : "Edit Priority Task"}
                </h3>
                <button
                  type="button"
                  onClick={() => setTodoModal(null)}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={todoModal.title}
                  onChange={(e) => setTodoModal({ ...todoModal, title: e.target.value })}
                  placeholder="Enter task title..."
                  className="h-8 w-full px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--color-primary)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Description / Notes
                </label>
                <textarea
                  rows={2}
                  value={todoModal.description}
                  onChange={(e) => setTodoModal({ ...todoModal, description: e.target.value })}
                  placeholder="Optional details or amounts..."
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--color-primary)] resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Category
                  </label>
                  <select
                    value={todoModal.category}
                    onChange={(e) => setTodoModal({ ...todoModal, category: e.target.value })}
                    className="h-8 w-full px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {PRIORITY_TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Priority
                  </label>
                  <select
                    value={todoModal.priority}
                    onChange={(e) =>
                      setTodoModal({
                        ...todoModal,
                        priority: e.target.value as PriorityTaskDTO["priority"],
                      })
                    }
                    className="h-8 w-full px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {PRIORITY_TASK_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Due Date
                  </label>
                  <CalendarPicker
                    value={todoModal.dueDate}
                    onChange={(d) => setTodoModal({ ...todoModal, dueDate: d })}
                    allowFuture
                    buttonClassName="h-8"
                    className="w-full"
                  />
                </div>
                {todoModal.mode === "edit" && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Status
                    </label>
                    <select
                      value={todoModal.status}
                      onChange={(e) =>
                        setTodoModal({
                          ...todoModal,
                          status: e.target.value as PriorityTaskDTO["status"],
                        })
                      }
                      className="h-8 w-full px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="PENDING">Pending</option>
                      <option value="COMPLETED">Completed</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTodoModal(null)}
                  className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!!todoBusyId}
                  className="h-8 px-3.5 rounded-md text-xs font-semibold text-white disabled:opacity-50 inline-flex items-center gap-1.5"
                  style={{ backgroundColor: brand }}
                >
                  {todoBusyId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {todoModal.mode === "create" ? "Create Task" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
