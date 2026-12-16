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
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Navigation,
  Search,
  ShieldAlert,
  Truck,
  Warehouse,
} from "lucide-react";
import { PunchWidget } from "@/components/ui/PunchWidget";
import {
  ActivityFeedPanel,
  type FeedDeliveryRequest,
  type FeedGodownRecord,
  type FeedTripLog,
} from "@/components/godown-keeper/ActivityFeedPanel";
import {
  ErpCircularProgressRing,
  ErpDashboardHeader,
  ErpMiniStatTile,
  ErpQuickNavBar,
  ErpSparklineKpiCard,
  ErpStatusChip,
  type ErpTimeWindow,
  useDashboardLiveSync,
  useMounted,
} from "@/components/dashboard/DashboardErpPrimitives";
import type { DashboardAgencyMeta } from "@/lib/server/dashboard-agency";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

export type GodownWindowKey = ErpTimeWindow;

export interface GodownTrendPoint {
  dateKey: string;
  label: string;
  arrivals: number;
  filledIn: number;
  trips: number;
  cylsLoaded: number;
}

export interface GodownWindowMetrics {
  arrivalsCount: number;
  filledReceived: number;
  emptyReturned: number;
  pendingArrivals: number;
  tripsCount: number;
  cylsLoaded: number;
  cylsDelivered: number;
  returnedTripsCount: number;
  arrivalsDeltaPct: number | null;
  loadedDeltaPct: number | null;
}

export interface GodownFleetRow {
  id: string;
  vehicleNo: string;
  vehicleName: string;
  driverName: string;
  loadedCount: number;
  deliveredCount: number;
  tripCount: number;
  completionPct: number;
}

export interface GodownStockLedgerRow {
  productId: string;
  productName: string;
  isCylinder: boolean;
  godownFilled: number;
  godownEmpty: number;
  officeStock: number;
  totalFilled: number;
  saleRate: number;
  isLowStock: boolean;
}

export interface GodownDashboardData {
  keeperName: string;
  agency: DashboardAgencyMeta;
  todayDisplay: string;
  lastSyncedTime: string;
  permissions: {
    hasGodown: boolean;
    hasInventory: boolean;
  };
  windows: Record<GodownWindowKey, GodownWindowMetrics>;
  trend30d: GodownTrendPoint[];
  fleet: Record<
    GodownWindowKey,
    {
      activeVehicles: number;
      totalVehicles: number;
      totalLoaded: number;
      totalDelivered: number;
      vehicles: GodownFleetRow[];
    }
  >;
  kpis: {
    activeTripsCount: number;
    completedTripsCount: number;
    pendingApprovalsCount: number;
    totalVehicles: number;
    pendingRequestsCount: number;
    readyToLoadCount: number;
    lowStockCount: number;
  };
  stock: {
    items: GodownStockLedgerRow[];
    totalGodownFilled: number;
    totalGodownEmpty: number;
    totalOfficeStock: number;
  };
  pendingRequestsToAccept: Array<{ id: string; requestedByName: string }>;
  pendingDeliveryLoads: Array<{ id: string; requestedByName: string }>;
  todayTrips: Array<{
    id: string;
    tripNumber: number;
    vehicleNo: string;
    vehicleName: string;
    driverName: string;
    cylindersLoaded: number;
    tripStatus: string;
    statusLabel: string;
  }>;
  feedRecords: FeedGodownRecord[];
  feedTrips: FeedTripLog[];
  feedRequests: FeedDeliveryRequest[];
  labels: {
    title: string;
    goToOperations: string;
    officeStock: string;
    companyArrivals: string;
    outForDelivery: string;
    tripsCompleted: string;
    pendingApprovals: string;
    filled: string;
    empty: string;
    operationalChecklist: string;
    checklist: Array<{ title: string; desc: string }>;
  };
}

export function GodownDashboardClient({ data }: { data: GodownDashboardData }) {
  const mounted = useMounted();
  const { autoSync, setAutoSync, isRefreshing, refreshNow } = useDashboardLiveSync(true);

  const [windowKey, setWindowKey] = useState<GodownWindowKey>("today");
  const [queueTab, setQueueTab] = useState<"loads" | "arrivals" | "trips">(() =>
    data.kpis.readyToLoadCount + data.kpis.pendingRequestsCount > 0 ? "loads" : "arrivals"
  );
  const [queueSearch, setQueueSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "cylinders" | "low">("all");
  const [stockSearch, setStockSearch] = useState("");

  const brand = data.agency.themeColor || "#2563EB";
  const activeMetrics = data.windows[windowKey];
  const activeFleet = data.fleet[windowKey];
  const chartSeries = useMemo(
    () => (windowKey === "30d" ? data.trend30d : data.trend30d.slice(-7)),
    [data.trend30d, windowKey]
  );
  const comparisonLabel =
    windowKey === "today" ? "vs yesterday" : windowKey === "7d" ? "vs prior 7d" : "vs prior 30d";

  const cylinderBars = useMemo(
    () =>
      data.stock.items
        .filter((i) => i.isCylinder)
        .slice(0, 6)
        .map((i) => ({
          name: i.productName,
          filled: i.godownFilled,
          empty: i.godownEmpty,
        })),
    [data.stock.items]
  );

  const totalYardUnits = Math.max(
    1,
    data.stock.totalGodownFilled + data.stock.totalGodownEmpty + data.stock.totalOfficeStock
  );
  const filledPct = Math.round((data.stock.totalGodownFilled / totalYardUnits) * 100);
  const donutData = useMemo(
    () =>
      [
        { name: "Godown Filled", value: data.stock.totalGodownFilled, color: "#10B981" },
        { name: "Godown Empty", value: data.stock.totalGodownEmpty, color: "#F59E0B" },
        { name: "Office Stock", value: data.stock.totalOfficeStock, color: brand },
      ].filter((d) => d.value > 0),
    [data.stock, brand]
  );

  const qSearch = queueSearch.trim().toLowerCase();
  const filteredRequests = useMemo(() => {
    return data.feedRequests.filter(
      (r) =>
        !qSearch ||
        r.requestedBy.name.toLowerCase().includes(qSearch) ||
        (r.requestedBy.assignedVehicle?.vehicleNo || "").toLowerCase().includes(qSearch)
    );
  }, [data.feedRequests, qSearch]);

  const filteredArrivals = useMemo(() => {
    return data.feedRecords.filter(
      (r) =>
        !qSearch ||
        r.vehicleNo.toLowerCase().includes(qSearch) ||
        (r.ervNo || "").toLowerCase().includes(qSearch)
    );
  }, [data.feedRecords, qSearch]);

  const filteredTrips = useMemo(() => {
    return data.todayTrips.filter(
      (t) =>
        !qSearch ||
        t.vehicleNo.toLowerCase().includes(qSearch) ||
        t.driverName.toLowerCase().includes(qSearch)
    );
  }, [data.todayTrips, qSearch]);

  const filteredStock = useMemo(() => {
    const sq = stockSearch.trim().toLowerCase();
    return data.stock.items.filter((item) => {
      if (stockFilter === "cylinders" && !item.isCylinder) return false;
      if (stockFilter === "low" && !item.isLowStock) return false;
      if (sq && !item.productName.toLowerCase().includes(sq)) return false;
      return true;
    });
  }, [data.stock.items, stockFilter, stockSearch]);

  const hasAlerts =
    data.pendingRequestsToAccept.length > 0 ||
    data.pendingDeliveryLoads.length > 0 ||
    data.kpis.lowStockCount > 0;

  const quickNavItems = [
    data.permissions.hasGodown && {
      label: data.labels.goToOperations,
      href: "/godown-keeper/godown",
      icon: <Warehouse className="w-3.5 h-3.5" />,
    },
    data.permissions.hasGodown && {
      label: "Vehicle Loading",
      href: "/godown-keeper/delivery-requests",
      icon: <Truck className="w-3.5 h-3.5" />,
      badge: data.kpis.pendingRequestsCount + data.kpis.readyToLoadCount,
    },
    data.permissions.hasGodown && {
      label: "Godown Day End",
      href: "/godown-keeper/day-end",
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    data.permissions.hasGodown && {
      label: "Stock Register",
      href: "/godown-keeper/stock",
      icon: <Boxes className="w-3.5 h-3.5" />,
    },
    data.permissions.hasInventory && {
      label: data.labels.officeStock,
      href: "/godown-keeper/inventory",
      icon: <Boxes className="w-3.5 h-3.5" />,
    },
  ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ReactNode; badge?: number }>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* ── Header Bar ───────────────────────────────────────────────────────── */}
        <ErpDashboardHeader
          title={`${data.labels.title} — ${data.keeperName}`}
          agency={data.agency}
          todayDisplay={data.todayDisplay}
          lastSyncedTime={data.lastSyncedTime}
          autoSync={autoSync}
          isRefreshing={isRefreshing}
          onRefresh={refreshNow}
          onToggleAutoSync={() => setAutoSync((prev) => !prev)}
          windowKey={data.permissions.hasGodown ? windowKey : undefined}
          onWindowChange={data.permissions.hasGodown ? setWindowKey : undefined}
          actions={
            data.permissions.hasGodown ? (
              <>
                <Link
                  href="/godown-keeper/day-end"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Day End</span>
                </Link>

                <Link
                  href="/godown-keeper/delivery-requests"
                  className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: brand }}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Vehicle Loading</span>
                  {data.kpis.pendingRequestsCount + data.kpis.readyToLoadCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums bg-white/20 text-white">
                      {data.kpis.pendingRequestsCount + data.kpis.readyToLoadCount}
                    </span>
                  )}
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
              {data.pendingRequestsToAccept.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-medium text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {data.pendingRequestsToAccept.length} load request{data.pendingRequestsToAccept.length > 1 ? "s" : ""} awaiting acceptance
                </span>
              )}
              {data.pendingDeliveryLoads.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-300 font-medium text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  {data.pendingDeliveryLoads.length} approved vehicle{data.pendingDeliveryLoads.length > 1 ? "s" : ""} ready to load
                </span>
              )}
              {data.kpis.lowStockCount > 0 && (
                <Link href="/godown-keeper/stock" className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300 hover:underline text-[11px] font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  {data.kpis.lowStockCount} low-stock SKU{data.kpis.lowStockCount > 1 ? "s" : ""}
                </Link>
              )}
            </div>
            <Link href="/godown-keeper/delivery-requests" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0">
              Open Loading Queue
            </Link>
          </div>
        )}

        {/* ── Top Attendance Desk Bar ─────────────────────────────────────────── */}
        <PunchWidget variant="bar" />

        {data.permissions.hasGodown ? (
          <>
            {/* ── ROW 1: 3-Column Analytics Hero (Exact Admin Grid: 3 + 4 + 5) ──── */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Col 1 (3 cols): Stacked Sparkline KPIs */}
              <div className="lg:col-span-3 flex flex-col gap-4">
                <ErpSparklineKpiCard
                  label={`Plant Inward (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
                  value={activeMetrics.filledReceived.toLocaleString("en-IN")}
                  accentColor={brand}
                  icon={<Warehouse className="w-4 h-4" />}
                  delta={activeMetrics.arrivalsDeltaPct}
                  deltaLabel={comparisonLabel}
                  subItems={[
                    `Trucks ${activeMetrics.arrivalsCount}`,
                    `Empty Out ${activeMetrics.emptyReturned}`,
                    `Pend ${activeMetrics.pendingArrivals}`,
                  ]}
                  sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
                  dataKey="filledIn"
                  mounted={mounted}
                />

                <ErpSparklineKpiCard
                  label={`Cylinders Loaded (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
                  value={activeMetrics.cylsLoaded.toLocaleString("en-IN")}
                  accentColor="#D97706"
                  icon={<Truck className="w-4 h-4" />}
                  iconBgClass="bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  delta={activeMetrics.loadedDeltaPct}
                  deltaLabel={comparisonLabel}
                  subItems={[
                    `Trips ${activeMetrics.tripsCount}`,
                    `Deliv ${activeMetrics.cylsDelivered}`,
                    `Ret ${activeMetrics.returnedTripsCount}`,
                  ]}
                  sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
                  dataKey="cylsLoaded"
                  mounted={mounted}
                />
              </div>

              {/* Col 2 (4 cols): Yard Filled Stock Horizontal BarChart */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Cylinder Yard Stock Distribution
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Filled vs Empty by SKU in godown
                    </p>
                  </div>
                  <Link href="/godown-keeper/stock" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    Stock Register
                  </Link>
                </div>

                <div className="h-[225px] w-full">
                  {cylinderBars.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No cylinder SKUs configured.
                    </div>
                  ) : mounted ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart data={cylinderBars} layout="vertical" margin={{ top: 2, right: 16, left: 4, bottom: 2 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                        <XAxis type="number" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} />
                        <Tooltip
                          cursor={{ fill: "rgba(37,99,235,0.05)" }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as { name: string; filled: number; empty: number };
                            return (
                              <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm font-mono">
                                <p className="font-sans font-semibold text-slate-900 dark:text-white">{row.name}</p>
                                <p style={{ color: brand }}>{data.labels.filled}: {row.filled}</p>
                                <p className="text-amber-600 dark:text-amber-400">{data.labels.empty}: {row.empty}</p>
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="filled"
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

                <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Godown Filled: <strong className="text-slate-800 dark:text-slate-200">{data.stock.totalGodownFilled}</strong></span>
                  <span>Empty Yard: <strong className="text-amber-600 dark:text-amber-400">{data.stock.totalGodownEmpty}</strong></span>
                </div>
              </div>

              {/* Col 3 (5 cols): Plant Inward vs Dispatched Trend AreaChart */}
              <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Plant Inward vs Fleet Loadings
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {windowKey === "30d" ? "30-day cylinder yard movement" : "7-day cylinder yard movement"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: brand }} /> Plant Inward
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" /> Loaded Out
                    </span>
                  </div>
                </div>

                <div className="h-[225px] w-full">
                  {mounted ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <AreaChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="godownInArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={brand} stopOpacity={0.2} />
                            <stop offset="95%" stopColor={brand} stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="godownOutArea" x1="0" y1="0" x2="0" y2="1">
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
                            const row = payload[0]?.payload as GodownTrendPoint;
                            return (
                              <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
                                <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                                <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
                                  <div className="flex justify-between gap-4">
                                    <span style={{ color: brand }}>Plant Inward</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{row.filledIn} cyl</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-amber-600 dark:text-amber-400">Loaded Out</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{row.cylsLoaded} cyl</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Area type="monotone" dataKey="filledIn" stroke={brand} strokeWidth={2} fill="url(#godownInArea)" />
                        <Area type="monotone" dataKey="cylsLoaded" stroke="#D97706" strokeWidth={2} fill="url(#godownOutArea)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
                  )}
                </div>

                <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Pending Approvals: {data.kpis.pendingApprovalsCount}</span>
                  <span>Ready Loads: <strong className="text-slate-800 dark:text-slate-200">{data.kpis.readyToLoadCount}</strong></span>
                </div>
              </div>
            </section>

            {/* ── ROW 2: Yard Stock Donut + Gate Queue + Fleet Utilization Rings (4 + 4 + 4) ─ */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Col 1 (4 cols): Yard Composition Donut */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-slate-500" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Godown Yard Composition
                    </h2>
                  </div>
                  <Link href="/godown-keeper/stock" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    Inspect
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
                            {filledPct}%
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">Filled</span>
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
                              {d.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Operational Shift Checklist ({data.labels.checklist.length} Steps)
                      </p>
                      <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {data.labels.checklist.slice(0, 2).map((c, idx) => (
                          <div key={idx} className="flex items-center gap-2 truncate">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span className="truncate">{c.title}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center text-xs text-slate-400">Yard stock telemetry empty.</div>
                )}
              </div>

              {/* Col 2 (4 cols): Gate Dispatch & Requests Queue (Admin Underline Tabs + border-l-2) */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
                <div className="px-4 pt-4 pb-2 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Gate Dispatch &amp; Load Queue
                    </h2>
                    <Link href="/godown-keeper/delivery-requests" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                      View all
                    </Link>
                  </div>

                  <div className="flex items-center gap-4 overflow-x-auto scrollbar-none border-b border-slate-100 dark:border-slate-800 -mx-4 px-4">
                    {(
                      [
                        {
                          id: "loads",
                          label: "Load Requests",
                          count: data.feedRequests.length,
                          badgeClass: "bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300",
                        },
                        {
                          id: "arrivals",
                          label: "Plant Trucks",
                          count: data.feedRecords.length,
                          badgeClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                        },
                        {
                          id: "trips",
                          label: "Today Trips",
                          count: data.todayTrips.length,
                          badgeClass: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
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
                              layoutId="godown-queue-tab"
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
                      value={queueSearch}
                      onChange={(e) => setQueueSearch(e.target.value)}
                      placeholder="Filter driver or truck..."
                      aria-label="Filter gate queue"
                      className="h-7 w-full pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto max-h-[260px] divide-y divide-slate-100 dark:divide-slate-800">
                  <AnimatePresence mode="wait">
                    {queueTab === "loads" && (
                      <motion.div key="loads" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        {filteredRequests.length === 0 ? (
                          <div className="py-10 text-center text-xs text-slate-400">No pending load requests.</div>
                        ) : (
                          filteredRequests.map((req) => (
                            <Link
                              key={req.id}
                              href="/godown-keeper/delivery-requests"
                              className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-cyan-500"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30">
                                    LOAD
                                  </span>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {req.requestedBy.name}
                                  </p>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                                  {formatDate(req.date)} | {req.totalRequested} cyl
                                </p>
                              </div>
                              <ErpStatusChip status={req.status} />
                            </Link>
                          ))
                        )}
                      </motion.div>
                    )}

                    {queueTab === "arrivals" && (
                      <motion.div key="arrivals" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        {filteredArrivals.length === 0 ? (
                          <div className="py-10 text-center text-xs text-slate-400">No plant truck arrivals logged.</div>
                        ) : (
                          filteredArrivals.slice(0, 12).map((r) => (
                            <Link
                              key={r.id}
                              href="/godown-keeper/godown"
                              className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-emerald-500"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30">
                                    TRUCK
                                  </span>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {r.vehicleNo}
                                  </p>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                                  {formatDate(r.entryDate)} | +{r.filledCylindersReceived}F / -{r.emptyCylindersReturned}E
                                </p>
                              </div>
                              <ErpStatusChip status={r.status} />
                            </Link>
                          ))
                        )}
                      </motion.div>
                    )}

                    {queueTab === "trips" && (
                      <motion.div key="trips" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        {filteredTrips.length === 0 ? (
                          <div className="py-10 text-center text-xs text-slate-400">No vehicle trips today.</div>
                        ) : (
                          filteredTrips.map((tr) => (
                            <div
                              key={tr.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2 border-l-amber-500"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                    #{tr.tripNumber}
                                  </span>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {tr.vehicleNo} · {tr.driverName}
                                  </p>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                  Loaded: {tr.cylindersLoaded} cylinders
                                </p>
                              </div>
                              <ErpStatusChip status={tr.tripStatus} label={tr.statusLabel} />
                            </div>
                          ))
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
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
                  <Link href="/godown-keeper/godown" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    View all
                  </Link>
                </div>

                {activeFleet.vehicles.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">No active fleet registered.</div>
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

            {/* ── ROW 3: Punch Desk + 2x2 KPIs (4 cols) & Live Stock Ledger (8 cols) ── */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4 space-y-4">
                <div className="grid grid-cols-2 gap-3.5">
                  <ErpMiniStatTile
                    label={data.labels.outForDelivery}
                    value={data.kpis.activeTripsCount}
                    unit={`/ ${data.kpis.totalVehicles}`}
                    subtext="Active fleet vehicles"
                    icon={<Navigation className="w-3.5 h-3.5 text-amber-500" />}
                    href="/godown-keeper/godown"
                  />
                  <ErpMiniStatTile
                    label="Ready to Load"
                    value={data.kpis.readyToLoadCount}
                    unit="reqs"
                    subtext={`${data.kpis.pendingRequestsCount} awaiting accept`}
                    icon={<Clock className={cn("w-3.5 h-3.5", data.kpis.readyToLoadCount > 0 ? "text-blue-500" : "text-slate-400")} />}
                    href="/godown-keeper/delivery-requests"
                    accentColor={data.kpis.readyToLoadCount > 0 ? brand : undefined}
                  />
                  <ErpMiniStatTile
                    label={data.labels.tripsCompleted}
                    value={data.kpis.completedTripsCount}
                    unit="trips"
                    subtext="Returned today"
                    icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                  />
                  <ErpMiniStatTile
                    label={data.labels.pendingApprovals}
                    value={data.kpis.pendingApprovalsCount}
                    unit="docs"
                    subtext="Awaiting validation"
                    icon={<ClipboardCheck className="w-3.5 h-3.5 text-violet-500" />}
                    href="/godown-keeper/godown"
                  />
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-500" />
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {data.labels.operationalChecklist}
                      </h2>
                    </div>
                    <Link href="/godown-keeper/day-end" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                      Day End
                    </Link>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.labels.checklist.map((item, idx) => (
                      <div key={idx} className="py-2 flex items-start gap-2.5 text-xs">
                        <span className="w-5 h-5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0 text-[10px] font-mono font-bold mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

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
                          { id: "low", label: `Low (${data.kpis.lowStockCount})` },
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

                    <Link href="/godown-keeper/stock" className="text-xs font-medium hover:underline whitespace-nowrap" style={{ color: brand }}>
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
                        <th className="py-2.5 px-3 text-right">Sale Rate</th>
                        <th className="py-2.5 px-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStock.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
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

            {/* ── ROW 4: Live Activity Stream ──────────────────────────────────── */}
            <section>
              <ActivityFeedPanel
                recentRecords={data.feedRecords}
                todayTrips={data.feedTrips}
                deliveryRequests={data.feedRequests}
              />
            </section>
          </>
        ) : (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <ShieldAlert className="w-5 h-5 text-slate-400 shrink-0" />
            <span>
              You do not have access to godown keeper features. Please contact your agency administrator to update your role permissions.
            </span>
          </div>
        )}

        {/* ── Bottom Row: Quick Navigation ────────────────────────────────────── */}
        <ErpQuickNavBar items={quickNavItems} brand={brand} />
      </div>
    </MotionConfig>
  );
}
