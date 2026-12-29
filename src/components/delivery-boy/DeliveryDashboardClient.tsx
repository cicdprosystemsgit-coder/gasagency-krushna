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
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  DollarSign,
  Package,
  Phone,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShieldAlert,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { PunchWidget } from "@/components/ui/PunchWidget";
import {
  VehicleInventoryWidget,
  type VehicleInventoryWidgetProps,
} from "@/components/delivery-boy/VehicleInventoryWidget";
import { PendingEmptyCollectButton } from "@/components/delivery-boy/PendingEmptyCollectButton";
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
import type { StaffReconciliationSummary } from "@/lib/cylinder-reconciliation";
import type { DashboardAgencyMeta } from "@/lib/server/dashboard-agency";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

export type DeliveryWindowKey = ErpTimeWindow;

export interface DeliveryTrendPoint {
  dateKey: string;
  label: string;
  deliveredQty: number;
  returnedQty: number;
  cashCollected: number;
  totalRevenue: number;
}

export interface DeliveryWindowMetrics {
  deliveredQty: number;
  returnedQty: number;
  customersCount: number;
  cash: number;
  online: number;
  credit: number;
  totalRevenue: number;
  revenueDeltaPct: number | null;
  deliveredDeltaPct: number | null;
}

export interface DeliveryDashboardData {
  driverName: string;
  agency: DashboardAgencyMeta;
  todayDisplay: string;
  lastSyncedTime: string;
  todayKey: string;
  permissions: {
    hasDeliveries: boolean;
    hasCustomers: boolean;
  };
  assignedVehicle: VehicleInventoryWidgetProps["assignedVehicle"];
  todayTrip: VehicleInventoryWidgetProps["todayTrip"];
  todayCountRequest:
    | (VehicleInventoryWidgetProps["todayCountRequest"] & {
        tripNumber?: number;
      })
    | null;
  todayCountRequestsLength: number;
  reconciliation: StaffReconciliationSummary;
  windows: Record<DeliveryWindowKey, DeliveryWindowMetrics>;
  trend30d: DeliveryTrendPoint[];
  productMix: Record<DeliveryWindowKey, Array<{ name: string; qty: number; revenue: number }>>;
  kpis: {
    totalDelivered: number;
    totalCash: number;
    totalPendingToday: number;
    totalOpenEmptyPendingQty: number;
    totalShortToday: number;
    customersVisited: number;
  };
  openPendingEmptyRecords: Array<{
    id: string;
    date: string;
    deliveredQty: number;
    returnedQty: number;
    pendingQty: number;
    emptyPendingQty: number;
    customerName: string;
    customerPhone: string | null;
    productName: string;
  }>;
  todayDeliveries: Array<{
    id: string;
    customerName: string;
    customerPhone: string | null;
    productName: string;
    deliveredQty: number;
    returnedQty: number;
    pendingQty: number;
    emptyPendingQty: number;
    cashVal: number;
  }>;
  labels: {
    myDashboard: string;
    hello: string;
    addDelivery: string;
    deliveredToday: string;
    cashCollected: string;
    pending: string;
    customersVisited: string;
    todayDeliveries: string;
    customer: string;
    product: string;
    qty: string;
    cash: string;
    status: string;
    done: string;
    viewAll: string;
    todayLower: string;
    myDeliveries: string;
    deliveryLedger: string;
    creditLedger: string;
  };
}

export function DeliveryDashboardClient({ data }: { data: DeliveryDashboardData }) {
  const mounted = useMounted();
  const { autoSync, setAutoSync, isRefreshing, refreshNow } = useDashboardLiveSync(true);

  const [windowKey, setWindowKey] = useState<DeliveryWindowKey>("today");
  const [queueTab, setQueueTab] = useState<"empties" | "sheet">("empties");
  const [queueSearch, setQueueSearch] = useState("");
  const [ledgerFilter, setLedgerFilter] = useState<"all" | "pending" | "done">("all");
  const [deliverySearch, setDeliverySearch] = useState("");

  const brand = data.agency.themeColor || "#2563EB";
  const activeMetrics = data.windows[windowKey];
  const activeProducts = data.productMix[windowKey];
  const activeProductUnitsTotal = activeProducts.reduce((s, p) => s + p.qty, 0);
  const chartSeries = useMemo(
    () => (windowKey === "30d" ? data.trend30d : data.trend30d.slice(-7)),
    [data.trend30d, windowKey]
  );
  const comparisonLabel =
    windowKey === "today" ? "vs yesterday" : windowKey === "7d" ? "vs prior 7d" : "vs prior 30d";

  const mixTotal = Math.max(
    1,
    activeMetrics.cash + activeMetrics.online + activeMetrics.credit
  );
  const cashPct = Math.round((activeMetrics.cash / mixTotal) * 100);
  const donutData = useMemo(
    () =>
      [
        { name: "Cash", value: activeMetrics.cash, color: "#10B981" },
        { name: "UPI / Online", value: activeMetrics.online, color: brand },
        { name: "Credit Udhari", value: activeMetrics.credit, color: "#F59E0B" },
      ].filter((d) => d.value > 0),
    [activeMetrics.cash, activeMetrics.online, activeMetrics.credit, brand]
  );

  const tripUtilizationPct =
    data.reconciliation.loadedQty > 0
      ? Math.min(
          100,
          Math.round((data.reconciliation.deliveredQty / data.reconciliation.loadedQty) * 100)
        )
      : 0;

  const qSearch = queueSearch.trim().toLowerCase();
  const filteredPendingEmpties = useMemo(() => {
    if (!qSearch) return data.openPendingEmptyRecords;
    return data.openPendingEmptyRecords.filter(
      (d) =>
        d.customerName.toLowerCase().includes(qSearch) ||
        d.productName.toLowerCase().includes(qSearch)
    );
  }, [data.openPendingEmptyRecords, qSearch]);

  const lSearch = deliverySearch.trim().toLowerCase();
  const filteredDeliveries = useMemo(() => {
    return data.todayDeliveries.filter((d) => {
      const hasPend = d.emptyPendingQty > 0 || d.pendingQty > 0;
      if (ledgerFilter === "pending" && !hasPend) return false;
      if (ledgerFilter === "done" && hasPend) return false;
      if (
        lSearch &&
        !d.customerName.toLowerCase().includes(lSearch) &&
        !d.productName.toLowerCase().includes(lSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [data.todayDeliveries, ledgerFilter, lSearch]);

  const { reconciliation, kpis } = data;
  const hasAlerts =
    kpis.totalShortToday > 0 ||
    kpis.totalOpenEmptyPendingQty > 0 ||
    data.todayCountRequest?.status === "APPROVED";

  const quickNavItems = [
    data.permissions.hasDeliveries && {
      label: data.labels.myDeliveries,
      href: "/delivery-boy/my-deliveries",
      icon: <Truck className="w-3.5 h-3.5" />,
    },
    data.permissions.hasDeliveries && {
      label: "UPI QR Collect",
      href: "/delivery-boy/upi-collect",
      icon: <QrCode className="w-3.5 h-3.5" />,
    },
    data.permissions.hasDeliveries && {
      label: "Load Request",
      href: "/delivery-boy/delivery-count",
      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
    },
    data.permissions.hasDeliveries && {
      label: "Cylinder Closing",
      href: `/delivery-boy/cylinder-closing?date=${encodeURIComponent(data.todayKey)}`,
      icon: <RotateCcw className="w-3.5 h-3.5" />,
    },
    data.permissions.hasDeliveries && {
      label: data.labels.deliveryLedger,
      href: "/delivery-boy/delivery-ledger",
      icon: <Package className="w-3.5 h-3.5" />,
    },
    data.permissions.hasCustomers && {
      label: data.labels.creditLedger,
      href: "/delivery-boy/credit-ledger",
      icon: <DollarSign className="w-3.5 h-3.5" />,
    },
    data.permissions.hasDeliveries && {
      label: "Monthly Report",
      href: "/delivery-boy/monthly-report",
      icon: <BarChart3 className="w-3.5 h-3.5" />,
    },
  ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ReactNode }>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* ── Header Bar ───────────────────────────────────────────────────────── */}
        <ErpDashboardHeader
          title={`${data.labels.myDashboard}, ${data.driverName}`}
          agency={data.agency}
          todayDisplay={data.todayDisplay}
          lastSyncedTime={data.lastSyncedTime}
          autoSync={autoSync}
          isRefreshing={isRefreshing}
          onRefresh={refreshNow}
          onToggleAutoSync={() => setAutoSync((prev) => !prev)}
          windowKey={data.permissions.hasDeliveries ? windowKey : undefined}
          onWindowChange={data.permissions.hasDeliveries ? setWindowKey : undefined}
          actions={
            data.permissions.hasDeliveries ? (
              <>
                <Link
                  href={`/delivery-boy/cylinder-closing?date=${encodeURIComponent(data.todayKey)}`}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span>Closing Sheet</span>
                </Link>
                <Link
                  href="/delivery-boy/my-deliveries"
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: brand }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{data.labels.addDelivery}</span>
                </Link>
              </>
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
              {kpis.totalShortToday > 0 && (
                <span className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 font-mono tabular-nums text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  {kpis.totalShortToday} short cylinder{kpis.totalShortToday > 1 ? "s" : ""} on return
                </span>
              )}
              {kpis.totalOpenEmptyPendingQty > 0 && (
                <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-mono tabular-nums text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {kpis.totalOpenEmptyPendingQty} customer empties pending
                </span>
              )}
              {data.todayCountRequest?.status === "APPROVED" && (
                <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-300 text-[11px] font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  Load request approved — visit godown bay for loading
                </span>
              )}
            </div>
            <Link
              href={`/delivery-boy/cylinder-closing?date=${encodeURIComponent(data.todayKey)}`}
              className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0"
            >
              Manage Closing Sheet
            </Link>
          </div>
        )}

        {/* ── Top Attendance Desk Bar ─────────────────────────────────────────── */}
        <PunchWidget variant="bar" />

        {data.permissions.hasDeliveries ? (
          <>
            {/* ── ROW 1: 3-Column Analytics Hero (Exact Admin Grid: 3 + 4 + 5) ──── */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Col 1 (3 cols): Stacked Sparkline KPIs */}
              <div className="lg:col-span-3 flex flex-col gap-4">
                <ErpSparklineKpiCard
                  label={`Collection (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
                  value={formatCurrency(activeMetrics.totalRevenue)}
                  accentColor="#10B981"
                  icon={<Wallet className="w-4 h-4" />}
                  iconBgClass="bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  delta={activeMetrics.revenueDeltaPct}
                  deltaLabel={comparisonLabel}
                  subItems={[
                    `Cash ${formatCompactINR(activeMetrics.cash)}`,
                    `UPI ${formatCompactINR(activeMetrics.online)}`,
                    `Udhari ${formatCompactINR(activeMetrics.credit)}`,
                  ]}
                  sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
                  dataKey="totalRevenue"
                  mounted={mounted}
                />

                <ErpSparklineKpiCard
                  label={`Cylinders Delivered (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
                  value={activeMetrics.deliveredQty.toLocaleString("en-IN")}
                  accentColor={brand}
                  icon={<Package className="w-4 h-4" />}
                  delta={activeMetrics.deliveredDeltaPct}
                  deltaLabel={comparisonLabel}
                  subItems={[
                    `Empties ${activeMetrics.returnedQty}`,
                    `Pend ${kpis.totalPendingToday}`,
                    `Custs ${activeMetrics.customersCount}`,
                  ]}
                  sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
                  dataKey="deliveredQty"
                  mounted={mounted}
                />
              </div>

              {/* Col 2 (4 cols): SKU Delivered Horizontal BarChart */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Cylinder &amp; SKU Delivery Mix
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Delivered by SKU ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                    </p>
                  </div>
                  <Link href="/delivery-boy/my-deliveries" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    Deliveries
                  </Link>
                </div>

                <div className="h-[225px] w-full">
                  {activeProducts.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No deliveries logged in this period.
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
                                  {row.qty} cyl ({formatCurrency(row.revenue)})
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
                  <span>Total units delivered</span>
                  <span className="font-mono tabular-nums font-semibold" style={{ color: brand }}>
                    {activeProductUnitsTotal.toLocaleString("en-IN")} units
                  </span>
                </div>
              </div>

              {/* Col 3 (5 cols): Deliveries & Empties AreaChart */}
              <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Deliveries vs Empties Returned
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {windowKey === "30d" ? "30-day route performance" : "7-day route performance"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: brand }} /> Delivered
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" /> Empties
                    </span>
                  </div>
                </div>

                <div className="h-[225px] w-full">
                  {mounted ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <AreaChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="delivCylArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={brand} stopOpacity={0.2} />
                            <stop offset="95%" stopColor={brand} stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="delivRetArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#D97706" stopOpacity={0.18} />
                            <stop offset="95%" stopColor="#D97706" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} minTickGap={16} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as DeliveryTrendPoint;
                            return (
                              <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
                                <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                                <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
                                  <div className="flex justify-between gap-4">
                                    <span style={{ color: brand }}>Delivered</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{row.deliveredQty} cyl</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-amber-600 dark:text-amber-400">Empties</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{row.returnedQty} cyl</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-emerald-600 dark:text-emerald-400">Collection</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.totalRevenue)}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Area type="monotone" dataKey="deliveredQty" stroke={brand} strokeWidth={2} fill="url(#delivCylArea)" />
                        <Area type="monotone" dataKey="returnedQty" stroke="#D97706" strokeWidth={2} fill="url(#delivRetArea)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
                  )}
                </div>

                <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Cash Collected: {formatCurrency(activeMetrics.cash)}</span>
                  <span>
                    Loaded Today: <strong className="text-slate-800 dark:text-slate-200">{reconciliation.loadedQty}</strong>
                  </span>
                </div>
              </div>
            </section>

            {/* ── ROW 2: Payment Donut + Pending Empty Queue + 2x2 Field Tiles (4 + 4 + 4) ─ */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Col 1 (4 cols): Collection Mode Donut + Vehicle Progress */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-slate-500" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Collection Mode Breakdown
                    </h2>
                  </div>
                  <Link href="/delivery-boy/delivery-ledger" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    Ledger
                  </Link>
                </div>

                {donutData.length > 0 ? (
                  <>
                    <div className="flex items-center gap-4">
                      <div className="relative w-[140px] h-[140px] shrink-0">
                        {mounted && (
                          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                            <PieChart>
                              <Pie
                                data={donutData}
                                dataKey="value"
                                cx="50%"
                                cy="50%"
                                innerRadius={44}
                                outerRadius={62}
                                paddingAngle={3}
                                strokeWidth={0}
                              >
                                {donutData.map((entry, idx) => (
                                  <Cell key={idx} fill={entry.color} />
                                ))}
                              </Pie>
                            </PieChart>
                          </ResponsiveContainer>
                        )}
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                          <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {cashPct}%
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">Cash</span>
                        </div>
                      </div>

                      <div className="flex-1 space-y-2 text-xs">
                        {donutData.map((d) => (
                          <div key={d.name} className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                              <span className="truncate">{d.name}</span>
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                              {formatCompactINR(d.value)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Today&apos;s vehicle load utilization</span>
                      <ErpCircularProgressRing pct={tripUtilizationPct} color={brand} />
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No collections logged in this period yet.
                  </div>
                )}
              </div>

              {/* Col 2 (4 cols): Pending Empties & Closing Sheet Queue (Framer Motion Underline Tabs) */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
                <div className="px-4 pt-4 pb-2 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Empty Recovery &amp; Sheet Queue
                    </h2>
                    <Link
                      href={`/delivery-boy/cylinder-closing?date=${encodeURIComponent(data.todayKey)}`}
                      className="text-xs font-medium hover:underline"
                      style={{ color: brand }}
                    >
                      Closing Sheet
                    </Link>
                  </div>

                  <div className="flex items-center gap-4 overflow-x-auto scrollbar-none border-b border-slate-100 dark:border-slate-800 -mx-4 px-4">
                    {(
                      [
                        {
                          id: "empties",
                          label: "Empty Due",
                          count: data.openPendingEmptyRecords.length,
                          badgeClass: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
                        },
                        {
                          id: "sheet",
                          label: "SKU Sheet",
                          count: reconciliation.products.length,
                          badgeClass: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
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
                              layoutId="deliv-queue-tab"
                              className="absolute inset-x-0 bottom-0 h-[2px]"
                              style={{ backgroundColor: brand }}
                              transition={{ type: "spring", stiffness: 450, damping: 35 }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {queueTab === "empties" && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={queueSearch}
                        onChange={(e) => setQueueSearch(e.target.value)}
                        placeholder="Filter customer..."
                        aria-label="Filter pending empty customer"
                        className="h-7 w-full pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                      />
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto max-h-[260px] divide-y divide-slate-100 dark:divide-slate-800">
                  <AnimatePresence mode="wait">
                    {queueTab === "empties" && (
                      <motion.div key="empties" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        {filteredPendingEmpties.length === 0 ? (
                          <div className="py-10 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-4 h-4 inline mr-1" /> All customer empties collected
                          </div>
                        ) : (
                          filteredPendingEmpties.slice(0, 10).map((d) => (
                            <div
                              key={d.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-amber-500"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                    {d.emptyPendingQty > 0 ? `${d.emptyPendingQty} EMP` : `${d.pendingQty} DUE`}
                                  </span>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {d.customerName}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                  <span className="font-sans truncate">{d.productName}</span>
                                  <span>{formatDate(d.date)}</span>
                                  {d.customerPhone && (
                                    <a href={`tel:${d.customerPhone}`} className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline">
                                      <Phone className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                </div>
                              </div>
                              {d.emptyPendingQty > 0 && (
                                <div className="shrink-0">
                                  <PendingEmptyCollectButton
                                    deliveryId={d.id}
                                    customerName={d.customerName}
                                    pendingEmptyQty={d.emptyPendingQty}
                                  />
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </motion.div>
                    )}

                    {queueTab === "sheet" && (
                      <motion.div key="sheet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        {reconciliation.products.length === 0 ? (
                          <div className="py-10 text-center text-xs text-slate-400">No sheet entries today.</div>
                        ) : (
                          reconciliation.products.map((p) => (
                            <div
                              key={p.productId}
                              className={cn(
                                "px-4 py-2.5 flex items-center justify-between gap-2 text-xs border-l-2",
                                p.shortQty > 0 ? "border-l-rose-500" : "border-l-emerald-500"
                              )}
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{p.productName}</p>
                                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  L {p.loadedQty} | D {p.deliveredQty} | Ret {p.unsoldReturnedQty} | Emp {p.emptyReturnedQty}
                                </p>
                              </div>
                              <span
                                className={cn(
                                  "font-mono font-bold tabular-nums shrink-0",
                                  !reconciliation.hasReturnedTripOrClosing
                                    ? "text-slate-400"
                                    : p.shortQty > 0
                                      ? "text-rose-600 dark:text-rose-400"
                                      : "text-emerald-600 dark:text-emerald-400"
                                )}
                              >
                                {!reconciliation.hasReturnedTripOrClosing
                                  ? "Open"
                                  : p.shortQty > 0
                                    ? `-${p.shortQty} short`
                                    : "Balanced"}
                              </span>
                            </div>
                          ))
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Col 3 (4 cols): 2x2 Field Stat Tiles + Load Request Card */}
              <div className="lg:col-span-4 flex flex-col gap-3.5 justify-between">
                <div className="grid grid-cols-2 gap-3.5">
                  <ErpMiniStatTile
                    label={data.labels.deliveredToday}
                    value={kpis.totalDelivered}
                    unit="cyl"
                    subtext={`Loaded ${reconciliation.loadedQty} today`}
                    icon={<Package className="w-3.5 h-3.5 text-blue-500" />}
                    href="/delivery-boy/my-deliveries"
                    accentColor={brand}
                  />
                  <ErpMiniStatTile
                    label="Open Empty Due"
                    value={kpis.totalOpenEmptyPendingQty}
                    unit="cyl"
                    subtext={`${kpis.totalPendingToday} pending today`}
                    icon={<Clock className={cn("w-3.5 h-3.5", kpis.totalOpenEmptyPendingQty > 0 ? "text-amber-500" : "text-slate-400")} />}
                    accentColor={kpis.totalOpenEmptyPendingQty > 0 ? "#F59E0B" : undefined}
                  />
                  <ErpMiniStatTile
                    label="Sheet Variance"
                    value={
                      !reconciliation.hasReturnedTripOrClosing
                        ? "—"
                        : kpis.totalShortToday > 0
                          ? `-${kpis.totalShortToday}`
                          : kpis.totalShortToday < 0
                            ? `+${Math.abs(kpis.totalShortToday)}`
                            : 0
                    }
                    subtext={!reconciliation.hasReturnedTripOrClosing ? "Calculated on return" : kpis.totalShortToday > 0 ? "Short on sheet" : "Balanced"}
                    icon={<AlertTriangle className={cn("w-3.5 h-3.5", kpis.totalShortToday > 0 ? "text-rose-500" : "text-emerald-500")} />}
                    href={`/delivery-boy/cylinder-closing?date=${encodeURIComponent(data.todayKey)}`}
                    accentColor={kpis.totalShortToday > 0 ? "#E11D48" : undefined}
                  />
                  <ErpMiniStatTile
                    label={data.labels.customersVisited}
                    value={kpis.customersVisited}
                    unit="stops"
                    subtext={formatCurrency(kpis.totalCash)}
                    icon={<Users className="w-3.5 h-3.5 text-violet-500" />}
                    href="/delivery-boy/my-deliveries"
                  />
                </div>

                {/* Vehicle Load Request Strip Card */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">Vehicle Load Request</span>
                      {data.todayCountRequest ? (
                        <ErpStatusChip
                          status={data.todayCountRequest.status}
                          label={
                            data.todayCountRequest.status === "FULFILLED"
                              ? `Loaded (${data.todayCountRequest.totalLoaded})`
                              : undefined
                          }
                        />
                      ) : (
                        <ErpStatusChip status="UNPUNCHED" label="Not Requested" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-1 truncate">
                      {data.todayCountRequest
                        ? `Trip #${data.todayCountRequest.tripNumber || 1} · ${data.todayCountRequest.totalRequested} cylinders`
                        : "Request yard stock before loading"}
                    </p>
                  </div>
                  <Link
                    href="/delivery-boy/delivery-count"
                    className="inline-flex items-center gap-1 text-xs font-semibold hover:underline shrink-0"
                    style={{ color: brand }}
                  >
                    {data.todayCountRequest ? "Status" : "Request"} <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </section>

            {/* ── ROW 3: Vehicle Inventory Widget + PunchWidget (left 4) & Dense Deliveries Table (right 8) ─ */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4">
                <VehicleInventoryWidget
                  assignedVehicle={data.assignedVehicle}
                  todayTrip={data.todayTrip}
                  todayCountRequest={data.todayCountRequest}
                  totalDeliveredToday={kpis.totalDelivered}
                  reconciliation={reconciliation}
                  dateKey={data.todayKey}
                />
              </div>

              <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {data.labels.todayDeliveries} Ledger
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Delivered: {kpis.totalDelivered} | Cash: {formatCurrency(kpis.totalCash)} | Stops: {kpis.customersVisited}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px]">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "pending", label: "Pending" },
                          { id: "done", label: "Done" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLedgerFilter(f.id)}
                          className={cn(
                            "px-2 py-1 rounded-[3px] font-medium transition-colors cursor-pointer",
                            ledgerFilter === f.id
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
                        value={deliverySearch}
                        onChange={(e) => setDeliverySearch(e.target.value)}
                        placeholder="Search customer..."
                        aria-label="Filter deliveries"
                        className="h-7 w-36 sm:w-44 pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                      />
                    </div>

                    <Link href="/delivery-boy/my-deliveries" className="text-xs font-medium hover:underline whitespace-nowrap" style={{ color: brand }}>
                      {data.labels.viewAll}
                    </Link>
                  </div>
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">{data.labels.customer}</th>
                        <th className="py-2.5 px-3">{data.labels.product}</th>
                        <th className="py-2.5 px-3 text-right">{data.labels.qty}</th>
                        <th className="py-2.5 px-3 text-right">Empties</th>
                        <th className="py-2.5 px-3 text-right">{data.labels.cash}</th>
                        <th className="py-2.5 px-4 text-right">{data.labels.status}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredDeliveries.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                            No deliveries match this filter today.
                          </td>
                        </tr>
                      ) : (
                        filteredDeliveries.slice(0, 14).map((d) => {
                          const totalRowPend = d.emptyPendingQty + d.pendingQty;
                          return (
                            <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                              <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={cn(
                                      "w-2 h-2 rounded-full shrink-0",
                                      totalRowPend > 0 ? "bg-amber-500" : "bg-emerald-500"
                                    )}
                                  />
                                  <div className="min-w-0">
                                    <span className="truncate block">{d.customerName}</span>
                                    {d.customerPhone && (
                                      <span className="text-[11px] font-mono text-slate-400 block">{d.customerPhone}</span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{d.productName}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                                {d.deliveredQty}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {d.returnedQty}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(d.cashVal)}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <ErpStatusChip
                                  status={totalRowPend > 0 ? "PENDING" : "APPROVED"}
                                  label={
                                    d.emptyPendingQty > 0
                                      ? `${d.emptyPendingQty} Empty Due`
                                      : totalRowPend > 0
                                        ? data.labels.pending
                                        : data.labels.done
                                  }
                                />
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
          </>
        ) : (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <ShieldAlert className="w-5 h-5 text-slate-400 shrink-0" />
            <span>
              You do not have access to delivery operations. Please contact your agency administrator to update your role permissions.
            </span>
          </div>
        )}

        {/* ── Bottom Row: Quick Navigation ────────────────────────────────────── */}
        <ErpQuickNavBar items={quickNavItems} brand={brand} />
      </div>
    </MotionConfig>
  );
}
