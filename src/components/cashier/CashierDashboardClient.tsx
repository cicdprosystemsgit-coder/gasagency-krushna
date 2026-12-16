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
  Banknote,
  Calculator,
  CheckCircle2,
  Clock,
  CreditCard,
  Receipt,
  Search,
  ShieldCheck,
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

export type CashierWindowKey = ErpTimeWindow;

export interface CashierTrendPoint {
  dateKey: string;
  label: string;
  cash: number;
  online: number;
  grandTotal: number;
}

export interface CashierWindowMetrics {
  cash: number;
  online: number;
  office: number;
  udhari: number;
  grandTotal: number;
  receiptCount: number;
  verifiedCount: number;
  totalClosingsCount: number;
  cashDeltaPct: number | null;
  grandDeltaPct: number | null;
}

export interface CashierQueueRow {
  id: string;
  dateKey: string;
  cashOnHand: number;
  totalOnlinePayment: number;
  totalUdhari: number;
  grandVerifiedTotal: number;
  managerApprovedAt: string | null;
  cashierStatus: string;
  reportStatus: string | null;
}

export interface CashierLedgerRow {
  id: string;
  kind: "RECEIPT" | "OFFICE";
  title: string;
  subtitle: string;
  date: string;
  paymentMode: string;
  amount: number;
  refNo: string | null;
}

export interface CashierDashboardData {
  cashierName: string;
  agency: DashboardAgencyMeta;
  todayDisplay: string;
  lastSyncedTime: string;
  windows: Record<CashierWindowKey, CashierWindowMetrics>;
  trend30d: CashierTrendPoint[];
  channelMix: Record<CashierWindowKey, Array<{ name: string; amount: number }>>;
  kpis: {
    todayReceiptsCount: number;
    readyToVerifyCount: number;
    latestShortage: number;
    latestExcess: number;
    latestClosingDate: string | null;
    cashierStatusLabel: string;
  };
  queue: CashierQueueRow[];
  recentLedger: CashierLedgerRow[];
}

export function CashierDashboardClient({ data }: { data: CashierDashboardData }) {
  const mounted = useMounted();
  const { autoSync, setAutoSync, isRefreshing, refreshNow } = useDashboardLiveSync(true);

  const [windowKey, setWindowKey] = useState<CashierWindowKey>("today");
  const [queueTab, setQueueTab] = useState<"ready" | "all" | "verified">(() =>
    data.kpis.readyToVerifyCount > 0 ? "ready" : "all"
  );
  const [dateSearch, setDateSearch] = useState("");
  const [ledgerFilter, setLedgerFilter] = useState<"all" | "RECEIPT" | "OFFICE">("all");
  const [ledgerSearch, setLedgerSearch] = useState("");

  const brand = data.agency.themeColor || "#2563EB";
  const activeMetrics = data.windows[windowKey];
  const activeChannels = data.channelMix[windowKey];
  const chartSeries = useMemo(
    () => (windowKey === "30d" ? data.trend30d : data.trend30d.slice(-7)),
    [data.trend30d, windowKey]
  );
  const comparisonLabel =
    windowKey === "today" ? "vs yesterday" : windowKey === "7d" ? "vs prior 7d" : "vs prior 30d";

  const mixTotal = Math.max(
    1,
    activeMetrics.cash + activeMetrics.online + activeMetrics.office + activeMetrics.udhari
  );
  const cashPct = Math.round((activeMetrics.cash / mixTotal) * 100);
  const donutData = useMemo(
    () =>
      [
        { name: "Physical Cash", value: activeMetrics.cash, color: "#10B981" },
        { name: "UPI / Digital", value: activeMetrics.online, color: brand },
        { name: "Office Counter", value: activeMetrics.office, color: "#6366F1" },
        { name: "Credit Udhari", value: activeMetrics.udhari, color: "#F59E0B" },
      ].filter((d) => d.value > 0),
    [activeMetrics, brand]
  );

  const verifiedPct =
    activeMetrics.totalClosingsCount > 0
      ? Math.round((activeMetrics.verifiedCount / activeMetrics.totalClosingsCount) * 100)
      : 100;

  const qLower = dateSearch.trim().toLowerCase();
  const filteredQueue = useMemo(() => {
    return data.queue.filter((row) => {
      if (queueTab === "ready" && !(row.managerApprovedAt && row.cashierStatus === "PENDING")) {
        return false;
      }
      if (queueTab === "verified" && row.cashierStatus === "PENDING" && !row.reportStatus) {
        return false;
      }
      if (qLower && !row.dateKey.toLowerCase().includes(qLower) && !formatDate(row.dateKey).toLowerCase().includes(qLower)) {
        return false;
      }
      return true;
    });
  }, [data.queue, queueTab, qLower]);

  const lqLower = ledgerSearch.trim().toLowerCase();
  const filteredLedger = useMemo(() => {
    return data.recentLedger.filter((row) => {
      if (ledgerFilter !== "all" && row.kind !== ledgerFilter) return false;
      if (
        lqLower &&
        !row.title.toLowerCase().includes(lqLower) &&
        !row.subtitle.toLowerCase().includes(lqLower) &&
        !(row.refNo || "").toLowerCase().includes(lqLower)
      ) {
        return false;
      }
      return true;
    });
  }, [data.recentLedger, ledgerFilter, lqLower]);

  const hasAlerts = data.kpis.readyToVerifyCount > 0 || data.kpis.latestShortage > 0;

  const quickNavItems = [
    {
      label: "Cash & Payment Verification",
      href: "/cashier/verification",
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
      badge: data.kpis.readyToVerifyCount,
    },
    {
      label: "Office Transactions",
      href: "/cashier/office-transactions",
      icon: <Receipt className="w-3.5 h-3.5" />,
    },
    {
      label: "Payment Receipts",
      href: "/cashier/payment-receipts",
      icon: <Banknote className="w-3.5 h-3.5" />,
    },
    {
      label: "Credit Ledger & Daily Sheet",
      href: "/cashier/credit-ledger",
      icon: <CreditCard className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* ── Header Bar ───────────────────────────────────────────────────────── */}
        <ErpDashboardHeader
          title={`Welcome, ${data.cashierName}`}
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
            <Link
              href="/cashier/verification"
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: brand }}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verification Desk</span>
              {data.kpis.readyToVerifyCount > 0 && (
                <span className="px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums bg-white/20 text-white">
                  {data.kpis.readyToVerifyCount}
                </span>
              )}
            </Link>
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
              {data.kpis.readyToVerifyCount > 0 && (
                <Link
                  href="/cashier/verification"
                  className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 hover:underline font-medium text-[11px]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {data.kpis.readyToVerifyCount} Manager-approved closing{data.kpis.readyToVerifyCount > 1 ? "s" : ""} ready for denomination count
                </Link>
              )}
              {data.kpis.latestShortage > 0 && data.kpis.latestClosingDate && (
                <span className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 font-mono tabular-nums text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Latest shortage {formatCurrency(data.kpis.latestShortage)} ({formatDate(data.kpis.latestClosingDate)})
                </span>
              )}
            </div>
            <Link href="/cashier/verification" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0">
              Inspect closing
            </Link>
          </div>
        )}

        {/* ── Top Attendance Desk Bar ─────────────────────────────────────────── */}
        <PunchWidget variant="bar" />

        {/* ── ROW 1: 3-Column Analytics Hero (Exact Admin Grid: 3 + 4 + 5) ──── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (3 cols): Two Stacked Sparkline KPI Cards */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            <ErpSparklineKpiCard
              label={`Physical Cash (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
              value={formatCurrency(activeMetrics.cash)}
              accentColor="#10B981"
              icon={<Banknote className="w-4 h-4" />}
              iconBgClass="bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              delta={activeMetrics.cashDeltaPct}
              deltaLabel={comparisonLabel}
              subItems={[
                `UPI ${formatCompactINR(activeMetrics.online)}`,
                `Office ${formatCompactINR(activeMetrics.office)}`,
                `Credit ${formatCompactINR(activeMetrics.udhari)}`,
              ]}
              sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
              dataKey="cash"
              mounted={mounted}
            />

            <ErpSparklineKpiCard
              label={`Total Collection (${windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})`}
              value={formatCurrency(activeMetrics.grandTotal)}
              accentColor={brand}
              icon={<Wallet className="w-4 h-4" />}
              delta={activeMetrics.grandDeltaPct}
              deltaLabel={comparisonLabel}
              subItems={[
                `Receipts ${activeMetrics.receiptCount}`,
                `Verified ${activeMetrics.verifiedCount}/${activeMetrics.totalClosingsCount}`,
              ]}
              sparkData={chartSeries as unknown as Array<Record<string, string | number>>}
              dataKey="grandTotal"
              mounted={mounted}
            />
          </div>

          {/* Col 2 (4 cols): Channel Split Horizontal Bar Chart */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Collection Channel Split
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cash, UPI, Office &amp; Udhari ({windowKey === "today" ? "Today" : windowKey === "7d" ? "7 Days" : "30 Days"})
                </p>
              </div>
              <Link href="/cashier/payment-receipts" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                Receipts
              </Link>
            </div>

            <div className="h-[225px] w-full">
              {mounted ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={activeChannels} layout="vertical" margin={{ top: 2, right: 16, left: 4, bottom: 2 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactINR(Number(v))} />
                    <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: "rgba(37,99,235,0.05)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as { name: string; amount: number };
                        return (
                          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm">
                            <p className="font-semibold text-slate-900 dark:text-white">{row.name}</p>
                            <p className="font-mono tabular-nums mt-0.5 font-semibold" style={{ color: brand }}>
                              {formatCurrency(row.amount)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="amount"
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
              <span>Digital / UPI total</span>
              <span className="font-mono tabular-nums font-semibold" style={{ color: brand }}>
                {formatCurrency(activeMetrics.online)}
              </span>
            </div>
          </div>

          {/* Col 3 (5 cols): Cash vs Digital Area Chart */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cash vs Digital Verification
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {windowKey === "30d" ? "30-day closing reconciliation" : "7-day closing reconciliation"}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Cash
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: brand }} /> Digital/UPI
                </span>
              </div>
            </div>

            <div className="h-[225px] w-full">
              {mounted ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="cashierAreaCash" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="cashierAreaUpi" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={brand} stopOpacity={0.18} />
                        <stop offset="95%" stopColor={brand} stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactINR(Number(v))} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload as CashierTrendPoint;
                        return (
                          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
                            <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                            <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
                              <div className="flex justify-between gap-4">
                                <span className="text-emerald-600 dark:text-emerald-400">Cash</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.cash)}</span>
                              </div>
                              <div className="flex justify-between gap-4">
                                <span style={{ color: brand }}>Digital/UPI</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(row.online)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area type="monotone" dataKey="cash" stroke="#10B981" strokeWidth={2} fill="url(#cashierAreaCash)" />
                    <Area type="monotone" dataKey="online" stroke={brand} strokeWidth={2} fill="url(#cashierAreaUpi)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Status: {data.kpis.cashierStatusLabel}</span>
              <span>
                Ready Queue: <strong className="text-slate-800 dark:text-slate-200">{data.kpis.readyToVerifyCount}</strong>
              </span>
            </div>
          </div>
        </section>

        {/* ── ROW 2: Collection Donut + Closing Queue + Verification Metrics (4 + 4 + 4) ─ */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (4 cols): Collection Mix Donut */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cashier Drawer Mix
                </h2>
              </div>
              <Link href="/cashier/verification" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                Verify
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
                  <span className="text-slate-500 dark:text-slate-400">Closing verification completion</span>
                  <ErpCircularProgressRing pct={verifiedPct} color={verifiedPct === 100 ? "#10B981" : brand} />
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                No drawer collection recorded in this period.
              </div>
            )}
          </div>

          {/* Col 2 (4 cols): Daily Closing Queue (Admin Underline Tabs + border-l-2 Rows) */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 pt-4 pb-2 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Daily Closing Queue
                </h2>
                <Link href="/cashier/verification" className="text-xs font-medium hover:underline" style={{ color: brand }}>
                  View all
                </Link>
              </div>

              <div className="flex items-center gap-4 overflow-x-auto scrollbar-none border-b border-slate-100 dark:border-slate-800 -mx-4 px-4">
                {(
                  [
                    {
                      id: "ready",
                      label: "Ready",
                      count: data.kpis.readyToVerifyCount,
                      badgeClass: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
                    },
                    {
                      id: "all",
                      label: "All Closings",
                      count: data.queue.length,
                      badgeClass: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                    },
                    {
                      id: "verified",
                      label: "Verified",
                      count: activeMetrics.verifiedCount,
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
                          layoutId="cashier-queue-tab"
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
                  value={dateSearch}
                  onChange={(e) => setDateSearch(e.target.value)}
                  placeholder="Filter date..."
                  aria-label="Filter closing date"
                  className="h-7 w-full pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[260px] divide-y divide-slate-100 dark:divide-slate-800">
              <AnimatePresence mode="wait">
                <motion.div key={queueTab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {filteredQueue.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      No closing entries match this filter.
                    </div>
                  ) : (
                    filteredQueue.slice(0, 10).map((q) => {
                      const ready = Boolean(q.managerApprovedAt) && q.cashierStatus === "PENDING";
                      const statusStr = q.reportStatus ?? (q.managerApprovedAt ? "APPROVED" : "PENDING");
                      const statusLabel = q.reportStatus
                        ? undefined
                        : q.managerApprovedAt
                          ? "Ready"
                          : "Pending Mgr";
                      return (
                        <Link
                          key={q.id}
                          href={`/cashier/verification?date=${q.dateKey}`}
                          className={cn(
                            "px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors border-l-2",
                            ready ? "border-l-amber-500" : "border-l-emerald-500"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30">
                                CLOSING
                              </span>
                              <p className="text-xs font-semibold font-mono text-slate-900 dark:text-slate-100 truncate">
                                {formatDate(q.dateKey)}
                              </p>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                              Cash {formatCompactINR(q.cashOnHand)} | UPI {formatCompactINR(q.totalOnlinePayment)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <ErpStatusChip status={statusStr} label={statusLabel} />
                            <span className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {formatCompactINR(q.grandVerifiedTotal)}
                            </span>
                          </div>
                        </Link>
                      );
                    })
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Col 3 (4 cols): 2x2 Mini Stat Tiles + Verification Summary */}
          <div className="lg:col-span-4 flex flex-col gap-3.5 justify-between">
            <div className="grid grid-cols-2 gap-3.5">
              <ErpMiniStatTile
                label="Ready to Verify"
                value={data.kpis.readyToVerifyCount}
                unit="sheets"
                subtext="Approved by manager"
                icon={<Clock className={cn("w-3.5 h-3.5", data.kpis.readyToVerifyCount > 0 ? "text-amber-500" : "text-slate-400")} />}
                href="/cashier/verification"
                accentColor={data.kpis.readyToVerifyCount > 0 ? "#F59E0B" : "#10B981"}
              />
              <ErpMiniStatTile
                label="Today Receipts"
                value={data.kpis.todayReceiptsCount}
                unit="entries"
                subtext={`${activeMetrics.receiptCount} in window`}
                icon={<Receipt className="w-3.5 h-3.5 text-slate-400" />}
                href="/cashier/payment-receipts"
              />
              <ErpMiniStatTile
                label="Latest Variance"
                value={data.kpis.latestShortage > 0 ? formatCompactINR(data.kpis.latestShortage) : formatCompactINR(data.kpis.latestExcess)}
                unit={data.kpis.latestShortage > 0 ? "short" : data.kpis.latestExcess > 0 ? "excess" : ""}
                subtext={data.kpis.latestClosingDate ? formatDate(data.kpis.latestClosingDate) : "Balanced"}
                icon={<AlertTriangle className={cn("w-3.5 h-3.5", data.kpis.latestShortage > 0 ? "text-rose-500" : "text-emerald-500")} />}
                accentColor={data.kpis.latestShortage > 0 ? "#E11D48" : undefined}
              />
              <ErpMiniStatTile
                label="Commercial Udhari"
                value={formatCompactINR(activeMetrics.udhari)}
                subtext="Credit billed in period"
                icon={<CreditCard className="w-3.5 h-3.5 text-amber-500" />}
                href="/cashier/credit-ledger"
              />
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex-1 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Drawer Settlement Summary
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {windowKey === "today" ? "Today" : windowKey}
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
                <span>Office Counter: {formatCurrency(activeMetrics.office)}</span>
                <span>{verifiedPct}% verified</span>
              </div>
            </div>
          </div>
        </section>

        {/* ── ROW 3: Payment Receipts & Office Counter Ledger ────────────────── */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recent Payment Receipts &amp; Office Counter Ledger
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Receipts + Office Entries: {data.recentLedger.length} recent records
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px]">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "RECEIPT", label: "Receipts" },
                      { id: "OFFICE", label: "Office" },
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
                    placeholder="Search customer or receipt..."
                    aria-label="Search payment ledger"
                    className="h-7 w-40 sm:w-48 pl-8 pr-2.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--color-primary)]"
                  />
                </div>

                <Link href="/cashier/payment-receipts" className="text-xs font-medium hover:underline whitespace-nowrap" style={{ color: brand }}>
                  All Receipts
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Party / Description</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-4 text-right">Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-400">
                        No matching cashier transactions found.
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
                                row.kind === "RECEIPT" ? "bg-emerald-500" : "bg-blue-500"
                              )}
                            />
                            <div className="min-w-0">
                              <span className="truncate block">{row.title}</span>
                              <span className="text-[11px] text-slate-400 truncate block">
                                {row.subtitle}{row.refNo ? ` · #${row.refNo}` : ""}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {row.kind === "RECEIPT" ? "Payment Receipt" : "Office Counter"}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDate(row.date)}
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

        {/* ── Bottom Row: Quick Navigation ────────────────────────────────────── */}
        <ErpQuickNavBar items={quickNavItems} brand={brand} />
      </div>
    </MotionConfig>
  );
}
