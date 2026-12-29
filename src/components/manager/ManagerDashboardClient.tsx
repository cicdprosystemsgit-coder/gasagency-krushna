"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MotionConfig, AnimatePresence, motion } from "framer-motion";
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
import {
  AlertTriangle,
  Boxes,
  Check,
  ClipboardCheck,
  Clock,
  CreditCard,
  Loader2,
  Receipt,
  Search,
  ShieldAlert,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { approveOrRejectSummary } from "@/app/actions/approvals";
import { reviewDeliveryCountRequest } from "@/app/actions/delivery-count-requests";
import { reviewLeave } from "@/app/actions/leave";
import { managerApproveSalaryRequest, managerRejectSalaryRequest } from "@/app/actions/salary-requests";
import { managerReviewEmployeeExpense } from "@/app/actions/expenses";
import { PunchWidget } from "@/components/ui/PunchWidget";
import {
  ErpCircularProgressRing,
  ErpDashboardHeader,
  ErpMiniStatTile,
  ErpQuickNavBar,
  ErpSparklineKpiCard,
  ErpStatusChip,
  type ErpTimeWindow,
  formatCompactINR,
  useDashboardLiveSync,
  useMounted,
} from "@/components/dashboard/DashboardErpPrimitives";
import type { DashboardAgencyMeta } from "@/lib/server/dashboard-agency";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

export type ManagerWindowKey = ErpTimeWindow;

export interface ManagerTrendPoint {
  dateKey: string;
  label: string;
  revenue: number;
  expenses: number;
  cylinders: number;
}

export interface ManagerWindowMetrics {
  totalSales: number;
  cash: number;
  online: number;
  credit: number;
  expenses: number;
  fieldQty: number;
  commQty: number;
  officeQty: number;
  totalCylinders: number;
  salesDeltaPct: number | null;
  cylindersDeltaPct: number | null;
}

export interface ManagerStockRow {
  productId: string;
  productName: string;
  isCylinder: boolean;
  godownFilled: number;
  godownEmpty: number;
  officeStock: number;
  totalFilled: number;
  unitCost: number;
  saleRate: number;
  isLowStock: boolean;
}

export interface ManagerFleetRow {
  id: string;
  vehicleNo: string;
  vehicleName: string;
  driverName: string;
  loadedCount: number;
  deliveredCount: number;
  tripCount: number;
  completionPct: number;
}

export interface ManagerDashboardData {
  managerName: string;
  agency: DashboardAgencyMeta;
  todayDisplay: string;
  lastSyncedTime: string;
  permissions: {
    hasApprovals: boolean;
    hasInventory: boolean;
    hasGodown: boolean;
    hasTxn: boolean;
    hasCustomers: boolean;
    hasExpenses: boolean;
  };
  kpis: {
    pendingSummariesCount: number;
    pendingLoadsCount: number;
    pendingClaimsCount: number;
    totalPendingAll: number;
    totalStaff: number;
    todaySubmissionsCount: number;
    approvedTodayCount: number;
    lowStockCount: number;
    renewalAlertsCount: number;
    commercialReceivables: number;
  };
  windows: Record<ManagerWindowKey, ManagerWindowMetrics>;
  trend30d: ManagerTrendPoint[];
  productMix: Record<ManagerWindowKey, Array<{ name: string; qty: number; revenue: number }>>;
  expenseCategories: Record<ManagerWindowKey, Array<{ category: string; amount: number; sharePct: number }>>;
  attendance: {
    total: number;
    present: number;
    onLeave: number;
    absent: number;
    missing: string[];
  };
  fleet: Record<
    ManagerWindowKey,
    {
      activeVehicles: number;
      totalVehicles: number;
      totalLoaded: number;
      totalDelivered: number;
      vehicles: ManagerFleetRow[];
    }
  >;
  stock: {
    items: ManagerStockRow[];
    totalGodownFilled: number;
    totalGodownEmpty: number;
    totalOfficeStock: number;
    lowStockCount: number;
  };
  latestClosing: {
    date: string;
    totalCollection: number;
    shortageAmount: number;
    status: string;
  } | null;
  summaries: Array<{
    id: string;
    date: string;
    status: string;
    submittedByName: string;
    submittedByRoleLabel: string;
  }>;
  loads: Array<{
    id: string;
    date: string;
    requestedByName: string;
    totalRequested: number;
    status: string;
  }>;
  claims: Array<{
    id: string;
    kind: "LEAVE" | "SALARY" | "EXPENSE";
    employeeName: string;
    title: string;
    meta: string;
    status: string;
    href: string;
  }>;
  renewalAlerts: Array<{
    id: string;
    name: string;
    daysLeft: number;
  }>;
  labels: {
    welcome: string;
    reviewApprovals: string;
    recentSubmissions: string;
    noSubmissions: string;
    pendingLabel: string;
    teamMembers: string;
    todaySubmissions: string;
    approvedToday: string;
    modules: {
      approvals: string;
      inventory: string;
      godown: string;
      commercialSales: string;
      creditLedger: string;
      expenses: string;
    };
  };
}

const EXPENSE_BAR_COLORS = ["#2563EB", "#0D9488", "#D97706", "#64748B", "#94A3B8"];

type RequestKind = "SUMMARY" | "LOAD" | "LEAVE" | "SALARY" | "EXPENSE";

const REQUEST_KIND_META: Record<
  RequestKind,
  { label: string; badge: string; borderLeft: string }
> = {
  SUMMARY: {
    label: "SUMMARY",
    badge:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    borderLeft: "border-l-2 border-l-emerald-500",
  },
  LOAD: {
    label: "LOAD",
    badge:
      "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30",
    borderLeft: "border-l-2 border-l-cyan-500",
  },
  LEAVE: {
    label: "LEAVE",
    badge:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    borderLeft: "border-l-2 border-l-blue-500",
  },
  SALARY: {
    label: "SALARY",
    badge:
      "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
    borderLeft: "border-l-2 border-l-violet-500",
  },
  EXPENSE: {
    label: "EXPENSE",
    badge:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    borderLeft: "border-l-2 border-l-amber-500",
  },
};

export function ManagerDashboardClient({ data }: { data: ManagerDashboardData }) {
  const mounted = useMounted();
  const { autoSync, setAutoSync, isRefreshing, refreshNow } = useDashboardLiveSync(true);

  const [windowKey, setWindowKey] = useState<ManagerWindowKey>("today");
  const [queueTab, setQueueTab] = useState<"summaries" | "loads" | "claims">(() => {
    if (data.kpis.pendingSummariesCount > 0) return "summaries";
    if (data.kpis.pendingLoadsCount > 0) return "loads";
    if (data.kpis.pendingClaimsCount > 0) return "claims";
    return "summaries";
  });
  const [queueFilter, setQueueFilter] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "cylinders" | "low">("all");
  const [stockSearch, setStockSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    id: string;
    kind: RequestKind;
    label: string;
  } | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  const brand = data.agency.themeColor || "#2563EB";
  const activeMetrics = data.windows[windowKey];
  const chartSeries = useMemo(
    () => (windowKey === "30d" ? data.trend30d : data.trend30d.slice(-7)),
    [data.trend30d, windowKey]
  );
  const activeProducts = data.productMix[windowKey];
  const activeProductUnitsTotal = activeProducts.reduce((s, p) => s + p.qty, 0);
  const activeExpenseCategories = data.expenseCategories[windowKey];
  const activeFleet = data.fleet[windowKey];
  const comparisonLabel =
    windowKey === "today" ? "vs yesterday" : windowKey === "7d" ? "vs prior 7d" : "vs prior 30d";

  const punchPct =
    data.attendance.total > 0
      ? Math.round((data.attendance.present / data.attendance.total) * 100)
      : 0;
  const attendanceDonutData = useMemo(
    () =>
      [
        { name: "Present", value: data.attendance.present, color: "#10B981" },
        { name: "On Leave", value: data.attendance.onLeave, color: "#F59E0B" },
        { name: "Absent", value: data.attendance.absent, color: "#CBD5E1" },
      ].filter((d) => d.value > 0),
    [data.attendance.present, data.attendance.onLeave, data.attendance.absent]
  );

  const hasAlerts =
    data.renewalAlerts.length > 0 ||
    data.kpis.lowStockCount > 0 ||
    (data.latestClosing !== null && data.latestClosing.shortageAmount > 0);

  const q = queueFilter.trim().toLowerCase();
  const filteredSummaries = useMemo(
    () =>
      !q
        ? data.summaries
        : data.summaries.filter(
            (s) =>
              s.submittedByName.toLowerCase().includes(q) ||
              s.submittedByRoleLabel.toLowerCase().includes(q)
          ),
    [data.summaries, q]
  );
  const filteredLoads = useMemo(
    () =>
      !q
        ? data.loads
        : data.loads.filter((l) => l.requestedByName.toLowerCase().includes(q)),
    [data.loads, q]
  );
  const filteredClaims = useMemo(
    () =>
      !q
        ? data.claims
        : data.claims.filter(
            (c) =>
              c.employeeName.toLowerCase().includes(q) ||
              c.title.toLowerCase().includes(q)
          ),
    [data.claims, q]
  );

  const filteredStock = useMemo(() => {
    const sq = stockSearch.trim().toLowerCase();
    return data.stock.items.filter((item) => {
      if (stockFilter === "cylinders" && !item.isCylinder) return false;
      if (stockFilter === "low" && !item.isLowStock) return false;
      if (sq && !item.productName.toLowerCase().includes(sq)) return false;
      return true;
    });
  }, [data.stock.items, stockFilter, stockSearch]);

  async function handleQuickApprove(id: string, kind: RequestKind) {
    setBusyId(id);
    try {
      let res: { error?: string; success?: boolean } | undefined;
      if (kind === "SUMMARY") {
        const fd = new FormData();
        fd.set("id", id);
        fd.set("action", "MANAGER_APPROVE");
        const r = await approveOrRejectSummary(fd);
        res = r.success ? {} : { error: "Failed to approve summary" };
      } else if (kind === "LOAD") {
        res = await reviewDeliveryCountRequest(id, "APPROVED");
      } else if (kind === "LEAVE") {
        res = await reviewLeave(id, "APPROVED");
      } else if (kind === "SALARY") {
        res = await managerApproveSalaryRequest(id);
      } else if (kind === "EXPENSE") {
        res = await managerReviewEmployeeExpense(id, "APPROVE");
      }
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success("Approved successfully");
        refreshNow();
      }
    } catch {
      toast.error("Action failed. Please try again.");
    } finally {
      setBusyId(null);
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
    setBusyId(id);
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
        res = await managerRejectSalaryRequest(id, note);
      } else if (kind === "EXPENSE") {
        res = await managerReviewEmployeeExpense(id, "REJECT", note);
      }
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success("Rejected");
        setRejectTarget(null);
        setRejectNote("");
        refreshNow();
      }
    } catch {
      toast.error("Rejection failed. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  const quickNavItems = [
    data.permissions.hasApprovals && {
      label: data.labels.modules.approvals,
      href: "/manager/approvals",
      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
      badge: data.kpis.totalPendingAll,
    },
    data.permissions.hasInventory && {
      label: data.labels.modules.inventory,
      href: "/manager/inventory",
      icon: <Boxes className="w-3.5 h-3.5" />,
    },
    data.permissions.hasGodown && {
      label: data.labels.modules.godown,
      href: "/manager/godown",
      icon: <Warehouse className="w-3.5 h-3.5" />,
    },
    data.permissions.hasTxn && {
      label: data.labels.modules.commercialSales,
      href: "/manager/commercial-sales",
      icon: <ShoppingCart className="w-3.5 h-3.5" />,
    },
    data.permissions.hasCustomers && {
      label: data.labels.modules.creditLedger,
      href: "/manager/credit-ledger",
      icon: <CreditCard className="w-3.5 h-3.5" />,
    },
    data.permissions.hasExpenses && {
      label: data.labels.modules.expenses,
      href: "/manager/expenses",
      icon: <Receipt className="w-3.5 h-3.5" />,
    },
  ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ReactNode; badge?: number }>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* ── Header Bar (Exact Admin ERP Layout) ──────────────────────────── */}
        <ErpDashboardHeader
          title={`${data.labels.welcome}, ${data.managerName}`}
          agency={data.agency}
          todayDisplay={data.todayDisplay}
          lastSyncedTime={data.lastSyncedTime}
          autoSync={autoSync}
          isRefreshing={isRefreshing}
          onRefresh={refreshNow}
          onToggleAutoSync={() => setAutoSync((prev) => !prev)}
          windowKey={windowKey}
          onWindowChange={setWindowKey}
          actions={
            data.permissions.hasApprovals ? (
              <Link
                href="/manager/approvals"
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: brand }}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Approvals Hub</span>
                {data.kpis.totalPendingAll > 0 && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums bg-white/20 text-white">
                    {data.kpis.totalPendingAll}
                  </span>
                )}
              </Link>
            ) : null
          }
        />

        {/* ── Operational Exception Strip ─────────────────────────────────────── */}
        {hasAlerts && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/20 px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Requires Attention
              </span>
              {data.renewalAlerts.slice(0, 3).map((a) => (
                <span
                  key={a.id}
                  className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 font-mono tabular-nums text-[11px]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  {a.name}: {a.daysLeft < 0 ? `expired ${Math.abs(a.daysLeft)}d ago` : `${a.daysLeft}d left`}
                </span>
              ))}
              {data.kpis.lowStockCount > 0 && (
                <Link
                  href="/manager/inventory"
                  className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 hover:underline text-[11px] font-medium"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {data.kpis.lowStockCount} low-stock SKU{data.kpis.lowStockCount > 1 ? "s" : ""}
                </Link>
              )}
              {data.latestClosing && data.latestClosing.shortageAmount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-300 text-[11px] font-mono tabular-nums">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Cash shortage {formatCurrency(data.latestClosing.shortageAmount)} ({formatDate(data.latestClosing.date)})
                </span>
              )}
            </div>
            {data.permissions.hasApprovals && (
              <Link href="/manager/approvals" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0">
                Review queue
              </Link>
            )}
          </div>
        )}

        {/* ── Top Attendance Desk Bar ─────────────────────────────────────────── */}
        <PunchWidget variant="bar" />

        {/* ── ROW 1: 3-Column Analytics Hero (Exact Admin Grid: 3 + 4 + 5) ──── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (3 cols): Two Stacked Sparkline KPI Cards */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            <ErpSparklineKpiCard
              label={`Total Revenue (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
              value={formatCurrency(activeMetrics.totalSales)}
              accentColor={brand}
              icon={<Wallet className="w-4 h-4" />}
              delta={activeMetrics.salesDeltaPct}
              deltaLabel={comparisonLabel}
              subItems={[
                `Cash ${formatCompactINR(activeMetrics.cash)}`,
                `UPI ${formatCompactINR(activeMetrics.online)}`,
                `Credit ${formatCompactINR(activeMetrics.credit)}`,
              ]}
              sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
              dataKey="revenue"
              mounted={mounted}
            />

            <ErpSparklineKpiCard
              label="Cylinders & Units Moved"
              value={activeMetrics.totalCylinders.toLocaleString("en-IN")}
              accentColor="#D97706"
              icon={<Boxes className="w-4 h-4" />}
              iconBgClass="bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
              delta={activeMetrics.cylindersDeltaPct}
              deltaLabel={comparisonLabel}
              subItems={[
                `Field ${activeMetrics.fieldQty}`,
                `Comm ${activeMetrics.commQty}`,
                `Office ${activeMetrics.officeQty}`,
              ]}
              sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
              dataKey="cylinders"
              mounted={mounted}
            />
          </div>

          {/* Col 2 (4 cols): SKU Distribution Horizontal Bar Chart */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cylinder &amp; SKU Distribution
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Units sold by product ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                </p>
              </div>
              {data.permissions.hasInventory && (
                <Link href="/manager/inventory" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                  Inventory
                </Link>
              )}
            </div>

            <div className="h-[225px] w-full">
              {activeProducts.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No sales recorded in this period.
                </div>
              ) : mounted ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={activeProducts} layout="vertical" margin={{ top: 2, right: 16, left: 4, bottom: 2 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: "rgba(37,99,235,0.05)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as { name: string; qty: number; revenue: number };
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

          {/* Col 3 (5 cols): Revenue vs Operating Expenses Area Chart */}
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
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="mgrRevArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={brand} stopOpacity={0.2} />
                        <stop offset="95%" stopColor={brand} stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="mgrExpArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D97706" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#D97706" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactINR(Number(v))} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as ManagerTrendPoint;
                        return (
                          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
                            <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                            <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
                              <div className="flex justify-between gap-4">
                                <span style={{ color: brand }}>Revenue</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.revenue)}</span>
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
                    <Area type="monotone" dataKey="revenue" stroke={brand} strokeWidth={2} fill="url(#mgrRevArea)" />
                    <Area type="monotone" dataKey="expenses" stroke="#D97706" strokeWidth={2} fill="url(#mgrExpArea)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Period Expenses: {formatCurrency(activeMetrics.expenses)}</span>
              <span>
                Active Team: <strong className="text-slate-800 dark:text-slate-200">{data.kpis.totalStaff}</strong>
              </span>
            </div>
          </div>
        </section>

        {/* ── ROW 2: Attendance Donut + Approvals Queue + Fleet Rings (4 + 4 + 4) ─ */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (4 cols): Team Attendance Summary Donut */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Team Attendance Summary
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {data.attendance.present}/{data.attendance.total} active
              </span>
            </div>

            {data.attendance.total > 0 && attendanceDonutData.length > 0 ? (
              <>
                <div className="flex items-center gap-4">
                  <div className="relative w-[140px] h-[140px] shrink-0">
                    {mounted && (
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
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
                        {data.attendance.present}/{data.attendance.total}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-orange-500" /> On Leave
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {data.attendance.onLeave}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" /> Unpunched
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {data.attendance.absent}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Not Punched In Yet ({data.attendance.missing.length})
                  </p>
                  {data.attendance.missing.length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      All active staff accounted for today.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {data.attendance.missing.slice(0, 3).map((name) => (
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
                No active team roster configured yet.
              </div>
            )}
          </div>

          {/* Col 2 (4 cols): Approvals & Action Queue (Exact Admin Underline Tabs & border-l-2 Rows) */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 pt-4 pb-2 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Approvals &amp; Action Queue
                </h2>
                {data.permissions.hasApprovals && (
                  <Link href="/manager/approvals" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    View all
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-4 overflow-x-auto scrollbar-none border-b border-slate-100 dark:border-slate-800 -mx-4 px-4">
                {(
                  [
                    {
                      id: "summaries",
                      label: "Summaries",
                      count: data.kpis.pendingSummariesCount,
                      badgeClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                    },
                    {
                      id: "loads",
                      label: "Loads",
                      count: data.kpis.pendingLoadsCount,
                      badgeClass: "bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300",
                    },
                    {
                      id: "claims",
                      label: "Claims",
                      count: data.kpis.pendingClaimsCount,
                      badgeClass: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
                    },
                  ] as const
                ).map((tab) => {
                  const active = queueTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQueueTab(tab.id)}
                      className={cn(
                        "relative pb-2 text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 transition-colors cursor-pointer",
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
                          layoutId="mgr-approval-tab"
                          className="absolute inset-x-0 bottom-0 h-[2px]"
                          style={{ backgroundColor: brand }}
                          transition={{ type: "spring", stiffness: 450, damping: 35 }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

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
            </div>

            <div className="flex-1 overflow-y-auto max-h-[260px] divide-y divide-slate-100 dark:divide-slate-800">
              {!data.permissions.hasApprovals ? (
                <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-slate-400" />
                  <span>Approvals permission disabled for this account.</span>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  {queueTab === "summaries" && (
                    <motion.div key="summaries" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      {filteredSummaries.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">{data.labels.noSubmissions}</div>
                      ) : (
                        filteredSummaries.map((s) => {
                          const meta = REQUEST_KIND_META.SUMMARY;
                          return (
                            <div key={s.id} className={cn("px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", meta.borderLeft)}>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", meta.badge)}>
                                    {meta.label}
                                  </span>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {s.submittedByName}
                                  </p>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {s.submittedByRoleLabel} | <span className="font-mono">{formatDate(s.date)}</span>
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <ErpStatusChip status={s.status} />
                                {s.status === "PENDING" ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyId === s.id}
                                      onClick={() => handleQuickApprove(s.id, "SUMMARY")}
                                      title="Approve daily summary"
                                      className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                                    >
                                      {busyId === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyId === s.id}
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
                                  <Link href={`/manager/approvals?id=${s.id}`} className="text-[11px] font-semibold hover:underline" style={{ color: brand }}>
                                    Review
                                  </Link>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </motion.div>
                  )}

                  {queueTab === "loads" && (
                    <motion.div key="loads" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      {filteredLoads.length === 0 ? (
                        <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                          <Check className="w-4 h-4 inline mr-1" /> All load requests cleared
                        </div>
                      ) : (
                        filteredLoads.map((req) => {
                          const meta = REQUEST_KIND_META.LOAD;
                          return (
                            <div key={req.id} className={cn("px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", meta.borderLeft)}>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", meta.badge)}>
                                    {meta.label}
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
                                  disabled={busyId === req.id}
                                  onClick={() => handleQuickApprove(req.id, "LOAD")}
                                  title="Approve load"
                                  className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  {busyId === req.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => {
                                    setRejectTarget({ id: req.id, kind: "LOAD", label: `${req.requestedByName} (${req.totalRequested} cyl)` });
                                    setRejectNote("");
                                  }}
                                  title="Reject load"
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

                  {queueTab === "claims" && (
                    <motion.div key="claims" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      {filteredClaims.length === 0 ? (
                        <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                          <Check className="w-4 h-4 inline mr-1" /> No pending claims
                        </div>
                      ) : (
                        filteredClaims.map((c) => {
                          const meta = REQUEST_KIND_META[c.kind];
                          return (
                            <div key={`${c.kind}-${c.id}`} className={cn("px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30", meta.borderLeft)}>
                              <Link href={c.href} className="min-w-0 flex-1 group">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={cn("text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0", meta.badge)}>
                                    {meta.label}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:underline truncate">
                                    {c.employeeName}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {c.title} ({c.meta})
                                </p>
                              </Link>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyId === c.id}
                                  onClick={() => handleQuickApprove(c.id, c.kind)}
                                  title="Approve claim"
                                  className="inline-flex items-center justify-center w-6 h-6 rounded border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  {busyId === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === c.id}
                                  onClick={() => {
                                    setRejectTarget({ id: c.id, kind: c.kind, label: `${c.employeeName} — ${c.title}` });
                                    setRejectNote("");
                                  }}
                                  title="Reject claim"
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
                </AnimatePresence>
              )}
            </div>
          </div>

          {/* Col 3 (4 cols): Fleet & Route Utilization Rings */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-slate-500" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Fleet &amp; Route Utilization
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {activeFleet.activeVehicles}/{activeFleet.totalVehicles} active | {activeFleet.totalDelivered}/{activeFleet.totalLoaded} delivered ({windowKey === "today" ? "today" : windowKey})
                  </p>
                </div>
              </div>
              {data.permissions.hasGodown && (
                <Link href="/manager/godown" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                  View all
                </Link>
              )}
            </div>

            {activeFleet.vehicles.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No delivery vehicles registered.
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
                      <ErpCircularProgressRing pct={v.completionPct} color={brand} />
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

        {/* ── ROW 3: Costs, Closing & Attendance Punch (4 cols) + Live Stock Ledger (8 cols) ─ */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (4 cols): Costs + Latest Closing + 2x2 Mini Stats + Punch Desk */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Costs by Category ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                  </h2>
                  {data.permissions.hasExpenses && (
                    <Link href="/manager/expenses" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                      Expenses
                    </Link>
                  )}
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

              <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Latest Daily Closing
                  </span>
                  {data.permissions.hasCustomers && (
                    <Link href="/manager/credit-ledger" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                      Credit Ledger
                    </Link>
                  )}
                </div>
                {data.latestClosing ? (
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-slate-500 dark:text-slate-400">{formatDate(data.latestClosing.date)}</span>
                      <ErpStatusChip status={data.latestClosing.status} />
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="text-slate-600 dark:text-slate-300">Cash + Online</span>
                      <span className="font-semibold text-slate-900 dark:text-white">{formatCurrency(data.latestClosing.totalCollection)}</span>
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="text-slate-600 dark:text-slate-300">Commercial Udhari Due</span>
                      <span className="font-semibold text-amber-700 dark:text-amber-400">{formatCurrency(data.kpis.commercialReceivables)}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No closings recorded yet.</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <ErpMiniStatTile
                label={data.labels.todaySubmissions}
                value={data.kpis.todaySubmissionsCount}
                unit="sheets"
                subtext={`${data.kpis.approvedTodayCount} ${data.labels.approvedToday}`}
                icon={<ClipboardCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                href={data.permissions.hasApprovals ? "/manager/approvals" : undefined}
              />
              <ErpMiniStatTile
                label={data.labels.teamMembers}
                value={data.kpis.totalStaff}
                unit="staff"
                subtext={`${data.attendance.present} punched today`}
                icon={<Users className="w-3.5 h-3.5 text-slate-400" />}
              />
            </div>
          </div>

          {/* Col 2 (8 cols): Live Cylinder & Product Stock Ledger Table */}
          <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live Cylinder &amp; Product Stock Ledger
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Godown Filled: {data.stock.totalGodownFilled} | Godown Empty: {data.stock.totalGodownEmpty} | Office Stock: {data.stock.totalOfficeStock}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px]">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "cylinders", label: "Cylinders" },
                      { id: "low", label: `Low (${data.stock.lowStockCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStockFilter(f.id)}
                      className={cn(
                        "px-2 py-1 rounded-[3px] font-medium transition-colors cursor-pointer",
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

                {data.permissions.hasInventory && (
                  <Link href="/manager/inventory" className="text-xs font-medium hover:underline whitespace-nowrap" style={{ color: brand }}>
                    Stock Register
                  </Link>
                )}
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

        {/* ── Bottom Row: Quick Navigation ────────────────────────────────────── */}
        <ErpQuickNavBar items={quickNavItems} brand={brand} />

        {/* ── Reject Reason Modal ─────────────────────────────────────────────── */}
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
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Reject Request</h3>
                  <span
                    className={cn(
                      "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border",
                      REQUEST_KIND_META[rejectTarget.kind].badge
                    )}
                  >
                    {REQUEST_KIND_META[rejectTarget.kind].label}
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
                  disabled={busyId === rejectTarget.id}
                  onClick={handleConfirmReject}
                  className="h-8 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {busyId === rejectTarget.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirm Reject
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
