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
  Boxes,
  CheckCircle2,
  CreditCard,
  FileText,
  Receipt,
  Search,
  ShieldAlert,
  ShoppingCart,
  Wallet,
} from "lucide-react";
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

export type StaffWindowKey = ErpTimeWindow;

export interface StaffTrendPoint {
  dateKey: string;
  label: string;
  officeRevenue: number;
  commercialRevenue: number;
  totalRevenue: number;
  units: number;
}

export interface StaffWindowMetrics {
  officeCount: number;
  officeTotal: number;
  officeQty: number;
  salesCount: number;
  salesTotal: number;
  salesQty: number;
  combinedTotal: number;
  combinedCount: number;
  totalUnits: number;
  cash: number;
  online: number;
  udhari: number;
  revenueDeltaPct: number | null;
  unitsDeltaPct: number | null;
}

export interface StaffEntryRow {
  id: string;
  kind: "OFFICE" | "COMMERCIAL";
  title: string;
  subtitle: string;
  date: string;
  qty: number;
  amount: number;
  paymentMode: string;
}

export interface StaffDashboardData {
  staffName: string;
  agency: DashboardAgencyMeta;
  todayDisplay: string;
  lastSyncedTime: string;
  permissions: {
    hasTxn: boolean;
    hasCustomers: boolean;
    hasGst: boolean;
    hasInventory: boolean;
  };
  windows: Record<StaffWindowKey, StaffWindowMetrics>;
  trend30d: StaffTrendPoint[];
  productMix: Record<StaffWindowKey, Array<{ name: string; qty: number; revenue: number }>>;
  kpis: {
    activeCustomersCount: number;
    gstInvoicesToday: number;
    officeStockUnits: number;
  };
  recentEntries: StaffEntryRow[];
  labels: {
    hello: string;
    totalToday: string;
    allTransactions: string;
    transactionsCount: string;
    combinedToday: string;
    open: string;
    modules: {
      officeTransactions: string;
      commercialSales: string;
      creditLedger: string;
      gstInvoicing: string;
      inventory: string;
    };
  };
}

export function StaffDashboardClient({ data }: { data: StaffDashboardData }) {
  const mounted = useMounted();
  const { autoSync, setAutoSync, isRefreshing, refreshNow } = useDashboardLiveSync(true);

  const [windowKey, setWindowKey] = useState<StaffWindowKey>("today");
  const [queueTab, setQueueTab] = useState<"ALL" | "OFFICE" | "COMMERCIAL">("ALL");
  const [queueSearch, setQueueSearch] = useState("");
  const [ledgerFilter, setLedgerFilter] = useState<"ALL" | "OFFICE" | "COMMERCIAL">("ALL");
  const [ledgerSearch, setLedgerSearch] = useState("");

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

  const mixTotal = Math.max(1, activeMetrics.cash + activeMetrics.online + activeMetrics.udhari);
  const collectedPct = Math.round(((activeMetrics.cash + activeMetrics.online) / mixTotal) * 100);
  const donutData = useMemo(
    () =>
      [
        { name: "Cash", value: activeMetrics.cash, color: "#10B981" },
        { name: "UPI / Online", value: activeMetrics.online, color: brand },
        { name: "Credit Udhari", value: activeMetrics.udhari, color: "#F59E0B" },
      ].filter((d) => d.value > 0),
    [activeMetrics.cash, activeMetrics.online, activeMetrics.udhari, brand]
  );

  const qQueue = queueSearch.trim().toLowerCase();
  const filteredQueue = useMemo(() => {
    return data.recentEntries.filter((e) => {
      if (queueTab !== "ALL" && e.kind !== queueTab) return false;
      if (qQueue && !e.title.toLowerCase().includes(qQueue) && !e.subtitle.toLowerCase().includes(qQueue)) {
        return false;
      }
      return true;
    });
  }, [data.recentEntries, queueTab, qQueue]);

  const qLedger = ledgerSearch.trim().toLowerCase();
  const filteredLedger = useMemo(() => {
    return data.recentEntries.filter((e) => {
      if (ledgerFilter !== "ALL" && e.kind !== ledgerFilter) return false;
      if (qLedger && !e.title.toLowerCase().includes(qLedger) && !e.subtitle.toLowerCase().includes(qLedger)) {
        return false;
      }
      return true;
    });
  }, [data.recentEntries, ledgerFilter, qLedger]);

  const quickNavItems = [
    data.permissions.hasTxn && {
      label: data.labels.modules.officeTransactions,
      href: "/staff/office-transactions",
      icon: <Receipt className="w-3.5 h-3.5" />,
    },
    data.permissions.hasTxn && {
      label: data.labels.modules.commercialSales,
      href: "/staff/commercial-sales",
      icon: <ShoppingCart className="w-3.5 h-3.5" />,
    },
    data.permissions.hasCustomers && {
      label: data.labels.modules.creditLedger,
      href: "/staff/credit-ledger",
      icon: <CreditCard className="w-3.5 h-3.5" />,
    },
    data.permissions.hasGst && {
      label: data.labels.modules.gstInvoicing,
      href: "/staff/gst-invoicing",
      icon: <FileText className="w-3.5 h-3.5" />,
    },
    data.permissions.hasInventory && {
      label: data.labels.modules.inventory,
      href: "/staff/inventory",
      icon: <Boxes className="w-3.5 h-3.5" />,
    },
  ].filter(Boolean) as Array<{ label: string; href: string; icon: React.ReactNode }>;

  const primaryHref = data.permissions.hasTxn
    ? "/staff/office-transactions"
    : data.permissions.hasGst
      ? "/staff/gst-invoicing"
      : "/staff/inventory";

  const hasAnyAccess = quickNavItems.length > 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* ── Header Bar ───────────────────────────────────────────────────────── */}
        <ErpDashboardHeader
          title={`${data.labels.hello}, ${data.staffName}`}
          agency={data.agency}
          todayDisplay={data.todayDisplay}
          lastSyncedTime={data.lastSyncedTime}
          autoSync={autoSync}
          isRefreshing={isRefreshing}
          onRefresh={refreshNow}
          onToggleAutoSync={() => setAutoSync((prev) => !prev)}
          windowKey={data.permissions.hasTxn ? windowKey : undefined}
          onWindowChange={data.permissions.hasTxn ? setWindowKey : undefined}
          actions={
            hasAnyAccess ? (
              <Link
                href={primaryHref}
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: brand }}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{data.labels.modules.officeTransactions}</span>
              </Link>
            ) : null
          }
        />

        {/* ── Top Attendance Desk Bar ─────────────────────────────────────────── */}
        <PunchWidget variant="bar" />

        {data.permissions.hasTxn ? (
          <>
            {/* ── ROW 1: 3-Column Analytics Hero (Exact Admin Grid: 3 + 4 + 5) ──── */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Col 1 (3 cols): Stacked Sparkline KPIs */}
              <div className="lg:col-span-3 flex flex-col gap-4">
                <ErpSparklineKpiCard
                  label={`Counter & B2B Billing (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
                  value={formatCurrency(activeMetrics.combinedTotal)}
                  accentColor={brand}
                  icon={<Wallet className="w-4 h-4" />}
                  delta={activeMetrics.revenueDeltaPct}
                  deltaLabel={comparisonLabel}
                  subItems={[
                    `Cash ${formatCompactINR(activeMetrics.cash)}`,
                    `UPI ${formatCompactINR(activeMetrics.online)}`,
                    `Credit ${formatCompactINR(activeMetrics.udhari)}`,
                  ]}
                  sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
                  dataKey="totalRevenue"
                  mounted={mounted}
                />

                <ErpSparklineKpiCard
                  label="Cylinders & Units Billed"
                  value={activeMetrics.totalUnits.toLocaleString("en-IN")}
                  accentColor="#D97706"
                  icon={<Boxes className="w-4 h-4" />}
                  iconBgClass="bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  delta={activeMetrics.unitsDeltaPct}
                  deltaLabel={comparisonLabel}
                  subItems={[
                    `Office ${activeMetrics.officeQty}`,
                    `B2B ${activeMetrics.salesQty}`,
                    `Txns ${activeMetrics.combinedCount}`,
                  ]}
                  sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
                  dataKey="units"
                  mounted={mounted}
                />
              </div>

              {/* Col 2 (4 cols): SKU Counter Distribution Horizontal Bar Chart */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Cylinder &amp; SKU Counter Mix
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Billed by you ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                    </p>
                  </div>
                  <Link href="/staff/office-transactions" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    New Entry
                  </Link>
                </div>

                <div className="h-[225px] w-full">
                  {activeProducts.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No counter sales recorded in this period.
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
                  <span>Total units billed</span>
                  <span className="font-mono tabular-nums font-semibold" style={{ color: brand }}>
                    {activeProductUnitsTotal.toLocaleString("en-IN")} units
                  </span>
                </div>
              </div>

              {/* Col 3 (5 cols): Office Counter vs B2B Revenue Area Chart */}
              <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Office Counter vs Commercial B2B
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {windowKey === "30d" ? "30-day billing history" : "7-day billing history"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: brand }} /> Office
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> B2B
                    </span>
                  </div>
                </div>

                <div className="h-[225px] w-full">
                  {mounted ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <AreaChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="staffOffArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={brand} stopOpacity={0.2} />
                            <stop offset="95%" stopColor={brand} stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="staffCommArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.18} />
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} minTickGap={16} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactINR(Number(v))} />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as StaffTrendPoint;
                            return (
                              <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
                                <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                                <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
                                  <div className="flex justify-between gap-4">
                                    <span style={{ color: brand }}>Office</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.officeRevenue)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-emerald-600 dark:text-emerald-400">Commercial</span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.commercialRevenue)}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Area type="monotone" dataKey="officeRevenue" stroke={brand} strokeWidth={2} fill="url(#staffOffArea)" />
                        <Area type="monotone" dataKey="commercialRevenue" stroke="#10B981" strokeWidth={2} fill="url(#staffCommArea)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
                  )}
                </div>

                <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Office: {formatCurrency(activeMetrics.officeTotal)}</span>
                  <span>B2B: <strong className="text-slate-800 dark:text-slate-200">{formatCurrency(activeMetrics.salesTotal)}</strong></span>
                </div>
              </div>
            </section>

            {/* ── ROW 2: Payment Donut + Activity Stream + 2x2 Operational Tiles (4 + 4 + 4) ─ */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Col 1 (4 cols): Payment Mode Mix Donut */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-slate-500" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Billing Collection Mix
                    </h2>
                  </div>
                  <Link href="/staff/commercial-sales" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                    Sales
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
                            {collectedPct}%
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">Collected</span>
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
                      <span className="text-slate-500 dark:text-slate-400">Immediate cash/digital realization</span>
                      <ErpCircularProgressRing pct={collectedPct} color="#10B981" />
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No billing entries in this window yet.
                  </div>
                )}
              </div>

              {/* Col 2 (4 cols): Recent Activity Stream (Framer Motion Underline Tabs + border-l-2) */}
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
                <div className="px-4 pt-4 pb-2 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Counter &amp; Commercial Queue
                    </h2>
                    <Link href="/staff/office-transactions" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                      View all
                    </Link>
                  </div>

                  <div className="flex items-center gap-4 overflow-x-auto scrollbar-none border-b border-slate-100 dark:border-slate-800 -mx-4 px-4">
                    {(
                      [
                        {
                          id: "ALL",
                          label: "All",
                          count: data.recentEntries.length,
                          badgeClass: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                        },
                        {
                          id: "OFFICE",
                          label: "Office",
                          count: data.recentEntries.filter((r) => r.kind === "OFFICE").length,
                          badgeClass: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
                        },
                        {
                          id: "COMMERCIAL",
                          label: "Commercial",
                          count: data.recentEntries.filter((r) => r.kind === "COMMERCIAL").length,
                          badgeClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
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
                              layoutId="staff-queue-tab"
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
                      placeholder="Filter entry..."
                      aria-label="Filter recent entries"
                      className="h-7 w-full pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto max-h-[260px] divide-y divide-slate-100 dark:divide-slate-800">
                  <AnimatePresence mode="wait">
                    <motion.div key={queueTab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      {filteredQueue.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          No matching counter records.
                        </div>
                      ) : (
                        filteredQueue.slice(0, 12).map((entry) => (
                          <div
                            key={entry.id}
                            className={cn(
                              "px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 border-l-2",
                              entry.kind === "OFFICE" ? "border-l-blue-500" : "border-l-emerald-500"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={cn(
                                    "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0",
                                    entry.kind === "OFFICE"
                                      ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30"
                                      : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                                  )}
                                >
                                  {entry.kind === "OFFICE" ? "OFFICE" : "B2B"}
                                </span>
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {entry.title}
                                </p>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                                {formatDate(entry.date)} | Qty {entry.qty}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <ErpStatusChip status={entry.paymentMode} />
                              <span className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                                {formatCurrency(entry.amount)}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>

              {/* Col 3 (4 cols): 2x2 Operational Mini Stat Tiles + Counter Totals */}
              <div className="lg:col-span-4 flex flex-col gap-3.5 justify-between">
                <div className="grid grid-cols-2 gap-3.5">
                  <ErpMiniStatTile
                    label={data.labels.modules.officeTransactions}
                    value={activeMetrics.officeCount}
                    unit="txns"
                    subtext={formatCurrency(activeMetrics.officeTotal)}
                    icon={<Receipt className="w-3.5 h-3.5 text-blue-500" />}
                    href="/staff/office-transactions"
                    accentColor={brand}
                  />
                  <ErpMiniStatTile
                    label={data.labels.modules.commercialSales}
                    value={activeMetrics.salesCount}
                    unit="bills"
                    subtext={formatCurrency(activeMetrics.salesTotal)}
                    icon={<ShoppingCart className="w-3.5 h-3.5 text-emerald-500" />}
                    href="/staff/commercial-sales"
                    accentColor="#10B981"
                  />
                  <ErpMiniStatTile
                    label="Customers Directory"
                    value={data.kpis.activeCustomersCount}
                    unit="active"
                    subtext="Credit & B2B ledger"
                    icon={<CreditCard className="w-3.5 h-3.5 text-amber-500" />}
                    href={data.permissions.hasCustomers ? "/staff/credit-ledger" : undefined}
                  />
                  <ErpMiniStatTile
                    label={data.permissions.hasGst ? "GST Bills Today" : "Office Yard Stock"}
                    value={data.permissions.hasGst ? data.kpis.gstInvoicesToday : data.kpis.officeStockUnits}
                    unit={data.permissions.hasGst ? "issued" : "units"}
                    subtext={data.permissions.hasGst ? "Tax invoicing ready" : "Live office shelf"}
                    icon={<FileText className="w-3.5 h-3.5 text-slate-400" />}
                    href={
                      data.permissions.hasGst
                        ? "/staff/gst-invoicing"
                        : data.permissions.hasInventory
                          ? "/staff/inventory"
                          : undefined
                    }
                  />
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex-1 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      Channel Split ({windowKey === "today" ? "Today" : windowKey})
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {activeMetrics.combinedCount} total bills
                    </span>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden flex gap-0.5">
                    {donutData.length === 0 ? (
                      <div className="w-full h-full bg-slate-200 dark:bg-slate-700" />
                    ) : (
                      donutData.map((d) => (
                        <div
                          key={d.name}
                          style={{
                            width: `${Math.max(4, Math.round((d.value / mixTotal) * 100))}%`,
                            backgroundColor: d.color,
                          }}
                        />
                      ))
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>Cash: {formatCompactINR(activeMetrics.cash)}</span>
                    <span>Credit Due: {formatCompactINR(activeMetrics.udhari)}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* ── ROW 3: Dense Billing Ledger Table ──────────────────────────────── */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Counter &amp; Commercial Billing Ledger
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Recent entries logged by you: {data.recentEntries.length} rows
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px]">
                      {(
                        [
                          { id: "ALL", label: "All" },
                          { id: "OFFICE", label: "Office" },
                          { id: "COMMERCIAL", label: "B2B" },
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
                        value={ledgerSearch}
                        onChange={(e) => setLedgerSearch(e.target.value)}
                        placeholder="Search customer or SKU..."
                        aria-label="Search billing ledger"
                        className="h-7 w-40 sm:w-48 pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">Customer / Party</th>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-4 text-right">Mode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredLedger.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                            No matching billing records found.
                          </td>
                        </tr>
                      ) : (
                        filteredLedger.slice(0, 12).map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "w-2 h-2 rounded-full shrink-0",
                                    row.kind === "OFFICE" ? "bg-blue-500" : "bg-emerald-500"
                                  )}
                                />
                                <span className="truncate">{row.title}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                              {row.subtitle}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatDate(row.date)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {row.qty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                              {formatCurrency(row.amount)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <ErpStatusChip status={row.paymentMode} />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
            </section>
          </>
        ) : (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <ShieldAlert className="w-5 h-5 text-slate-400 shrink-0" />
            <span>
              You do not have access to office transaction counters. Use the shortcuts below or contact your administrator to update permissions.
            </span>
          </div>
        )}

        {/* ── Bottom Row: Quick Navigation ────────────────────────────────────── */}
        <ErpQuickNavBar items={quickNavItems} brand={brand} />
      </div>
    </MotionConfig>
  );
}
