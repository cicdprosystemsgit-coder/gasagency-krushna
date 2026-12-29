"use client";

import { useState, useTransition, useMemo, Fragment } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import {
  FileSpreadsheet,
  Save,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  TrendingUp,
  Wallet,
  Users,
  Truck,
  Package,
  Landmark,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Search,
  Fuel,
  Receipt,
  CalendarDays,
  Lock,
  BookOpen,
  X,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import {
  saveMonthlyMasterSheet,
  getMonthlyDaySheet,
  type MonthlyMasterSheetData,
  type DailyGodownSheetData,
} from "@/app/actions/monthly-records";
import DailyGodownSheet from "./DailyGodownSheet";
import { ExportActions } from "@/components/ui/ExportActions";
import { PageTabs, type PageTabItem } from "@/components/ui/PageTabs";
import {
  exportMonthlyMasterPDF,
  exportMonthlyMasterExcel,
  exportDailyGodownDayPDF,
  exportDailyGodownDayExcel,
} from "@/lib/exports/monthly-records-export";

interface Props {
  initialData: MonthlyMasterSheetData;
  userRole?: string;
}

export function MonthlyMasterClient({ initialData, userRole = "ADMIN" }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const monthKey = `${initialData.year}-${initialData.month}`;

  const [activeTab, setActiveTab] = useState<
    "summary" | "salary" | "credit" | "distribution" | "stock" | "fleetDigital"
  >("summary");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("monthlyRecords");
  const MM_TABS = ["summary", "salary", "credit", "distribution", "stock", "fleetDigital"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, MM_TABS);
  const [isPending, startTransition] = useTransition();
  const [lockedMonthKeys, setLockedMonthKeys] = useState<Set<string>>(() => new Set());
  const isLocked = initialData.isLocked || lockedMonthKeys.has(monthKey);

  // Day Browser state
  const [viewMode, setViewMode] = useState<"monthly" | "daily">("monthly");
  const [rawSelectedDay, setSelectedDay] = useState<number>(() => new Date().getDate());
  const [dailySheetState, setDailySheetState] = useState<{
    key: string;
    data: DailyGodownSheetData;
  } | null>(null);
  const [isDailyLoading, setIsDailyLoading] = useState(false);

  // Search filters & expanded profit days (keyed by month so URL navigation resets cleanly)
  const [creditSearch, setCreditSearch] = useState("");
  const [stockSearch, setStockSearch] = useState("");
  const [profitDaysState, setProfitDaysState] = useState<{
    key: string;
    days: Set<number>;
  } | null>(null);

  const defaultExpandedProfitDays = useMemo(() => {
    const active = initialData.dailyProfits.filter(
      (dp) => dp.productBreakdown.length > 0 || dp.serviceRevenue > 0
    );
    if (active.length <= 5) return new Set(active.map((d) => d.dayNumber));
    return active.length > 0 ? new Set([active[active.length - 1].dayNumber]) : new Set<number>();
  }, [initialData]);

  const expandedProfitDays =
    profitDaysState?.key === monthKey ? profitDaysState.days : defaultExpandedProfitDays;

  const setExpandedProfitDays = (
    updater: Set<number> | ((prev: Set<number>) => Set<number>)
  ) => {
    setProfitDaysState((prev) => {
      const base = prev?.key === monthKey ? prev.days : defaultExpandedProfitDays;
      const next = typeof updater === "function" ? updater(base) : updater;
      return { key: monthKey, days: next };
    });
  };

  const toggleProfitDay = (dayNumber: number) => {
    setExpandedProfitDays((prev) => {
      const next = new Set(prev);
      if (next.has(dayNumber)) next.delete(dayNumber);
      else next.add(dayNumber);
      return next;
    });
  };

  const {
    year,
    month,
    monthLabel,
    dateRangeStr,
    salaryAdvances,
    creditLedgers,
    driverDistributions,
    specialPoints,
    dailyProfits,
    productProfits,
    profitSummary,
    stockDetails,
    vehicleExpenses,
    digitalCollections,
    bankAccounts,
    counterServices,
    grandReconciliation,
  } = initialData;

  const daysInMonth = new Date(year, month, 0).getDate();
  const selectedDay = Math.min(Math.max(1, rawSelectedDay), daysInMonth);
  const dailySheetData = dailySheetState?.key === monthKey ? dailySheetState.data : null;

  // Month navigation
  const handleMonthChange = (offset: number) => {
    let nextMonth = month + offset;
    let nextYear = year;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    } else if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    if (viewMode === "daily") {
      setViewMode("monthly");
    }
    startTransition(() => {
      router.push(`${pathname}?year=${nextYear}&month=${nextMonth}`);
    });
  };

  const handleExportPDF = async () => {
    if (viewMode === "daily" && dailySheetData) {
      await exportDailyGodownDayPDF(dailySheetData);
      return;
    }
    await exportMonthlyMasterPDF(initialData);
  };

  const handleExportExcel = async () => {
    if (viewMode === "daily" && dailySheetData) {
      await exportDailyGodownDayExcel(dailySheetData);
      return;
    }
    await exportMonthlyMasterExcel(initialData);
  };

  const handleSaveMonth = () => {
    startTransition(async () => {
      const res = await saveMonthlyMasterSheet({
        year,
        month,
        lock: true,
      });

      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Monthly Master Sheet for ${monthLabel} locked & saved!`);
        setLockedMonthKeys((prev) => new Set(prev).add(monthKey));
        router.refresh();
      }
    });
  };

  // Day Browser: load data for a specific day
  const handleDayChange = async (newDay: number) => {
    if (newDay < 1 || newDay > daysInMonth) return;
    setSelectedDay(newDay);
    setIsDailyLoading(true);
    const result = await getMonthlyDaySheet(year, month, newDay);
    setIsDailyLoading(false);
    if ("error" in result) {
      toast.error(result.error);
    } else {
      setDailySheetState({ key: monthKey, data: result });
    }
  };

  const handleEnterDayBrowser = async () => {
    setViewMode("daily");
    if (!dailySheetData) {
      await handleDayChange(selectedDay);
    }
  };

  const handleExitDayBrowser = () => {
    setViewMode("monthly");
  };

  // Filtered lists
  const filteredCredits = useMemo(() => {
    if (!creditSearch) return creditLedgers;
    const q = creditSearch.toLowerCase();
    return creditLedgers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.routeOrArea && c.routeOrArea.toLowerCase().includes(q))
    );
  }, [creditLedgers, creditSearch]);

  const filteredStocks = useMemo(() => {
    if (!stockSearch) return stockDetails;
    const q = stockSearch.toLowerCase();
    return stockDetails.filter((s) => s.productName.toLowerCase().includes(q));
  }, [stockDetails, stockSearch]);

  const canLockMonth = ["ADMIN", "MANAGER"].includes(userRole);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5 min-w-0">
      {/* ── TOP ACTION BAR & MONTH SELECTOR ─────────────────────────────────── */}
      <div className="flex flex-col gap-3 p-3.5 sm:p-4 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 min-w-0">
        {/* Row 1: Month Title & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 w-full min-w-0">
          {/* Month Title */}
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight whitespace-nowrap">
                  {monthLabel}
                </h2>
                <span className="font-mono text-[11px] sm:text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                  {dateRangeStr}
                </span>
                {isLocked && (
                  <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-500/30 whitespace-nowrap">
                    <Lock className="w-3 h-3" /> Locked
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Monthly Executive Ledger: P&amp;L, Payroll, Inventory &amp; Fleet Records
              </p>
            </div>
          </div>

          {/* Month Arrows & Actions */}
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end border-t lg:border-t-0 pt-3 lg:pt-0 border-slate-100 dark:border-slate-800 print:hidden">
            <div className="inline-flex items-center h-9 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700 shrink-0">
              <button
                type="button"
                onClick={() => handleMonthChange(-1)}
                disabled={isPending}
                className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 transition-all disabled:opacity-50 cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-bold text-slate-700 dark:text-slate-200 min-w-[100px] text-center flex items-center justify-center gap-1.5 whitespace-nowrap">
                {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => handleMonthChange(1)}
                disabled={isPending}
                className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 transition-all disabled:opacity-50 cursor-pointer"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <ExportActions
              onExportPDF={handleExportPDF}
              onExportExcel={handleExportExcel}
              pdfLabel={viewMode === "daily" ? "Day PDF" : "Master PDF"}
              excelLabel={viewMode === "daily" ? "Day Excel" : "Master Excel"}
              disabled={viewMode === "daily" && !dailySheetData}
              size="md"
            />

            {viewMode === "daily" ? (
              <button
                onClick={handleExitDayBrowser}
                type="button"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 transition cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Monthly View</span>
              </button>
            ) : (
              <button
                onClick={handleEnterDayBrowser}
                type="button"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition cursor-pointer shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Day Browser</span>
              </button>
            )}

            {canLockMonth && (
              <button
                onClick={handleSaveMonth}
                disabled={isPending}
                type="button"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isPending ? "Locking..." : isLocked ? "Update Lock" : "Lock Month"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Consistent Single-Row Segmented Tabs inside top control bar */}
        {viewMode === "monthly" && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 w-full min-w-0 print:hidden">
            {noTabsPermitted ? (
              <NoTabsPermittedBanner pageName="Monthly Master Executive Ledger" />
            ) : (
              <PageTabs
                tabs={[
                  ...(isTabAllowed("summary")
                    ? [{
                        id: "summary" as const,
                        label: "1. Cash Flow & P&L",
                        icon: <Receipt className="w-4 h-4" />,
                        activeClassName: "text-blue-700 dark:text-blue-400",
                      }]
                    : []),
                  ...(isTabAllowed("salary")
                    ? [{
                        id: "salary" as const,
                        label: `2. Advances & Salary (${salaryAdvances.length})`,
                        icon: <Users className="w-4 h-4" />,
                        activeClassName: "text-emerald-700 dark:text-emerald-400",
                      }]
                    : []),
                  ...(isTabAllowed("credit")
                    ? [{
                        id: "credit" as const,
                        label: `3. Credit Ledger (${creditLedgers.length})`,
                        icon: <CreditCard className="w-4 h-4" />,
                        activeClassName: "text-amber-700 dark:text-amber-400",
                      }]
                    : []),
                  ...(isTabAllowed("distribution")
                    ? [{
                        id: "distribution" as const,
                        label: "4. Distribution",
                        icon: <Truck className="w-4 h-4" />,
                        activeClassName: "text-indigo-700 dark:text-indigo-400",
                      }]
                    : []),
                  ...(isTabAllowed("stock")
                    ? [{
                        id: "stock" as const,
                        label: `5. Stock (${stockDetails.length})`,
                        icon: <Package className="w-4 h-4" />,
                        activeClassName: "text-purple-700 dark:text-purple-400",
                      }]
                    : []),
                  ...(isTabAllowed("fleetDigital")
                    ? [{
                        id: "fleetDigital" as const,
                        label: "6. Fleet, Digital & Bank",
                        icon: <Landmark className="w-4 h-4" />,
                        activeClassName: "text-teal-700 dark:text-teal-400",
                      }]
                    : []),
                ] as PageTabItem<"summary" | "salary" | "credit" | "distribution" | "stock" | "fleetDigital">[]}
                activeTab={effectiveTab as "summary" | "salary" | "credit" | "distribution" | "stock" | "fleetDigital"}
                onChange={(id) => setActiveTab(id)}
              />
            )}
          </div>
        )}
      </div>

      {/* ── DAY BROWSER MODE ──────────────────────────────────────────────────── */}
      {viewMode === "daily" && (
        <div className="space-y-4">
          {/* Day browser header bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60">
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-sm font-black text-blue-900 dark:text-blue-200">
                Day Browser — {monthLabel}
              </span>
              <span className="text-xs text-blue-600 dark:text-blue-300 font-medium">
                (Daily Godown Sheet)
              </span>
            </div>
            <button
              type="button"
              onClick={handleExitDayBrowser}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-200 hover:text-red-600 hover:bg-red-50 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer"
              title="Back to Monthly View"
            >
              <X className="w-3.5 h-3.5" />
              <span>Back to Monthly</span>
            </button>
          </div>

          {dailySheetData ? (
            <DailyGodownSheet
              data={dailySheetData}
              year={year}
              month={month}
              day={selectedDay}
              daysInMonth={daysInMonth}
              onDayChange={handleDayChange}
              isLoading={isDailyLoading}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              {isDailyLoading ? (
                <>
                  <div className="w-8 h-8 rounded-full border-4 border-blue-200 border-t-blue-600 animate-spin mb-3" />
                  <p className="text-sm font-medium">Loading day data...</p>
                </>
              ) : (
                <>
                  <CalendarDays className="w-10 h-10 mb-3 opacity-30" />
                  <p className="text-sm font-medium">Select a day to view godown sheet</p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── MONTHLY VIEW ──────────────────────────────────────────────────────── */}
      {viewMode === "monthly" && (
        <div className="space-y-4">

      {/* ── KPI METRICS RIBBON ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-3.5">
        {/* Opening Cash */}
        <div className="rounded-xl p-3 sm:p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Opening Cash</p>
            <div className="w-5 h-5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Wallet className="w-3 h-3" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-blue-700 dark:text-blue-400">
            ₹{grandReconciliation.openingCash.toLocaleString()}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Opening cash on 1st</p>
        </div>

        {/* Cylinder Revenue */}
        <div className="rounded-xl p-3 sm:p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Cylinder Revenue</p>
            <div className="w-5 h-5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Package className="w-3 h-3" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-indigo-700 dark:text-indigo-400">
            ₹{Math.round(grandReconciliation.cylinderRevenue).toLocaleString()}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Total cylinder sales</p>
        </div>

        {/* Vehicle Fuel & Repairs */}
        <div className="rounded-xl p-3 sm:p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Fuel &amp; Fleet Repairs</p>
            <div className="w-5 h-5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Fuel className="w-3 h-3" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-amber-700 dark:text-amber-400">
            ₹{grandReconciliation.vehicleFuelAndRepairs.toLocaleString()}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Fuel &amp; fleet maintenance</p>
        </div>

        {/* Total Monthly Profit */}
        <div className="rounded-xl p-3 sm:p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Gross Profit</p>
            <div className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
              grandReconciliation.totalProfitMonth >= 0
                ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400"
            }`}>
              <TrendingUp className="w-3 h-3" />
            </div>
          </div>
          <p className={`text-lg sm:text-xl font-extrabold ${
            grandReconciliation.totalProfitMonth >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"
          }`}>
            ₹{grandReconciliation.totalProfitMonth.toLocaleString()}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            Selling − Unit Cost · Net: ₹{profitSummary.netProfit.toLocaleString()}
          </p>
        </div>

        {/* Closing Cash in Hand */}
        <div className="rounded-xl p-3 sm:p-3.5 bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-700/60 shadow-2xs col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Closing Cash</p>
            <div className="w-5 h-5 rounded bg-emerald-200 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3 h-3" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-emerald-900 dark:text-emerald-300">
            ₹{grandReconciliation.closingCashInHand.toLocaleString()}
          </p>
          <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">Net physical safe cash</p>
        </div>
      </div>

      {/* ── KPIs continue cleanly below the unified toolbar ──────────────────── */}

      {/* ── TAB 1: GRAND CASH P&L ───────────────────────────────────────────── */}
      {!noTabsPermitted && effectiveTab === "summary" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Left: 14-point Grand Cash Statement */}
          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Monthly Cash Flow Reconciliation</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Consolidated cash inflows, outflows, credit recovery &amp; physical safe balance
                </p>
              </div>
              <span className="badge badge-neutral text-xs font-mono font-bold shrink-0">{monthLabel}</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {/* Line 1 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-bold shrink-0">1</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Opening Cash Balance (01/{String(month).padStart(2, "0")}/{year})</span>
                </div>
                <span className="font-extrabold text-slate-900 dark:text-slate-100 text-sm whitespace-nowrap shrink-0">₹{grandReconciliation.openingCash.toLocaleString()}</span>
              </div>

              {/* Line 2 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 bg-blue-50/20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-bold shrink-0">2</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Total Monthly Cylinder Revenue</span>
                </div>
                <span className="font-extrabold text-blue-700 dark:text-blue-400 text-sm whitespace-nowrap shrink-0">₹{grandReconciliation.cylinderRevenue.toLocaleString()}</span>
              </div>

              {/* Line 3 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-[10px] font-bold shrink-0">3</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Vehicle Diesel, Petrol &amp; Repairs</span>
                </div>
                <span className="font-bold text-red-600 dark:text-red-400 text-sm whitespace-nowrap shrink-0">- ₹{grandReconciliation.vehicleFuelAndRepairs.toLocaleString()}</span>
              </div>

              {/* Line 4 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-[10px] font-bold shrink-0">4</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">New Credit Given (Monthly Udhari)</span>
                </div>
                <span className="font-bold text-slate-700 dark:text-slate-300 text-sm whitespace-nowrap shrink-0">₹{creditLedgers.reduce((s, c) => s + c.currentCredit, 0).toLocaleString()}</span>
              </div>

              {/* Line 5 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 bg-emerald-50/20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-bold shrink-0">5</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Credit Recovered (Monthly Deposits)</span>
                </div>
                <span className="font-extrabold text-emerald-700 dark:text-emerald-400 text-sm whitespace-nowrap shrink-0">+ ₹{grandReconciliation.creditRecovered.toLocaleString()}</span>
              </div>

              {/* Line 6 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-purple-100 text-purple-700 flex items-center justify-center text-[10px] font-bold shrink-0">6</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Online Payments Settled Directly to Bank</span>
                </div>
                <span className="font-bold text-purple-700 dark:text-purple-400 text-sm whitespace-nowrap shrink-0">₹{grandReconciliation.digitalReceivedTotal.toLocaleString()}</span>
              </div>

              {/* Line 7 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-bold shrink-0">7</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Non-Cylinder Revenue (Stoves, Pipes &amp; Accessories)</span>
                </div>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 text-sm whitespace-nowrap shrink-0">+ ₹{grandReconciliation.nonCylinderRevenue.toLocaleString()}</span>
              </div>

              {/* Line 8 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-[10px] font-bold shrink-0">8</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Other Office Receipts</span>
                </div>
                <span className="font-bold text-slate-700 dark:text-slate-300 text-sm whitespace-nowrap shrink-0">+ ₹{grandReconciliation.otherOfficeReceipts.toLocaleString()}</span>
              </div>

              {/* Line 9 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-red-100 text-red-700 flex items-center justify-center text-[10px] font-bold shrink-0">9</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Other Office Expenses</span>
                </div>
                <span className="font-bold text-red-600 dark:text-red-400 text-sm whitespace-nowrap shrink-0">- ₹{grandReconciliation.otherOfficeExpenses.toLocaleString()}</span>
              </div>

              {/* Line 10 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-red-100 text-red-700 flex items-center justify-center text-[10px] font-bold shrink-0">10</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Office Expenses (Rent, Labour, Electricity)</span>
                </div>
                <span className="font-bold text-red-600 dark:text-red-400 text-sm whitespace-nowrap shrink-0">- ₹{grandReconciliation.officeExpenses.toLocaleString()}</span>
              </div>

              {/* Line 11 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-[10px] font-bold shrink-0">11</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Staff Advances Paid</span>
                </div>
                <span className="font-bold text-amber-700 dark:text-amber-400 text-sm whitespace-nowrap shrink-0">- ₹{grandReconciliation.salaryAdvancePaidTotal.toLocaleString()}</span>
              </div>

              {/* Line 12 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-[10px] font-bold shrink-0">12</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Partner Drawings &amp; Settlements</span>
                </div>
                <span className="font-bold text-slate-800 dark:text-slate-200 text-sm whitespace-nowrap shrink-0">₹{grandReconciliation.partnerDrawings.toLocaleString()}</span>
              </div>

              {/* Line 13 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-bold shrink-0">13</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">19 KG Commercial Cylinder Amount (Tracked Separately)</span>
                </div>
                <span className="font-bold text-indigo-700 dark:text-indigo-400 text-sm whitespace-nowrap shrink-0">₹{grandReconciliation.commercial19KgAmount.toLocaleString()}</span>
              </div>

              {/* Line 14 */}
              <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-bold shrink-0">14</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Cash Deposited into Bank</span>
                </div>
                <span className="font-bold text-blue-700 dark:text-blue-400 text-sm whitespace-nowrap shrink-0">- ₹{grandReconciliation.bankDeposits.toLocaleString()}</span>
              </div>

              {/* Final Result: Net Physical Cash */}
              <div className="p-3.5 sm:p-4 bg-emerald-50/90 dark:bg-emerald-950/40 flex flex-wrap items-center justify-between gap-3 border-t-2 border-emerald-300 dark:border-emerald-700/70">
                <div>
                  <p className="font-black text-emerald-950 dark:text-emerald-200 text-sm uppercase tracking-wider">
                    Net Physical Cash in Safe
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Calculated physical cash balance at end of month</p>
                </div>
                <span className="text-lg sm:text-xl font-black text-emerald-900 dark:text-emerald-200 bg-white dark:bg-[#0F172A] px-3.5 py-1 rounded-xl shadow-xs border border-emerald-300 dark:border-emerald-700/70 whitespace-nowrap shrink-0">
                  ₹{grandReconciliation.closingCashInHand.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Profit / Day (01 to 31) Calendar List */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex flex-col min-w-0">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Profit / Day</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Customer Sell Price − (Qty × Product Unit Cost) · Tap any active date for breakdown
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {dailyProfits.some((dp) => dp.productBreakdown.length > 0 || dp.serviceRevenue > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      const activeDays = dailyProfits
                        .filter((dp) => dp.productBreakdown.length > 0 || dp.serviceRevenue > 0)
                        .map((dp) => dp.dayNumber);
                      const allExpanded = activeDays.every((d) => expandedProfitDays.has(d));
                      setExpandedProfitDays(allExpanded ? new Set() : new Set(activeDays));
                    }}
                    className="text-[10px] font-bold text-slate-600 dark:text-slate-200 hover:text-slate-900 bg-white dark:bg-slate-800 hover:bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    {dailyProfits
                      .filter((dp) => dp.productBreakdown.length > 0 || dp.serviceRevenue > 0)
                      .every((dp) => expandedProfitDays.has(dp.dayNumber))
                      ? "Collapse All"
                      : "Expand All"}
                  </button>
                )}
                <span className={`text-xs font-extrabold px-2.5 py-1 rounded-lg border whitespace-nowrap ${
                  grandReconciliation.totalProfitMonth >= 0
                    ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                    : "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800"
                }`}>
                  Total: ₹{grandReconciliation.totalProfitMonth.toLocaleString()}
                </span>
              </div>
            </div>

            {profitSummary.missingCostProducts.length > 0 && (
              <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Unit cost is ₹0 for:{" "}
                  <strong className="font-semibold">
                    {profitSummary.missingCostProducts.map((m) => m.productName).join(", ")}
                  </strong>
                  . Set unit cost in Products for exact profit.
                </span>
              </div>
            )}

            <div className="max-h-[560px] overflow-x-auto overflow-y-auto touch-scroll-x flex-1">
              <table className="w-full min-w-[440px] text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100/90 z-10 border-b border-slate-200">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-2 text-center">Qty</th>
                    <th className="py-2.5 px-2.5 text-right">Sales</th>
                    <th className="py-2.5 px-2.5 text-right">Unit Cost</th>
                    <th className="py-2.5 px-3 text-right bg-emerald-50/50 text-emerald-900">Profit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyProfits.map((dp) => {
                    const hasBreakdown = dp.productBreakdown.length > 0 || dp.serviceRevenue > 0;
                    const isExpanded = hasBreakdown && expandedProfitDays.has(dp.dayNumber);

                    return (
                      <Fragment key={dp.dayNumber}>
                        <tr
                          onClick={() => hasBreakdown && toggleProfitDay(dp.dayNumber)}
                          className={`${hasBreakdown ? "cursor-pointer hover:bg-slate-50" : "hover:bg-slate-50/40"} ${
                            isExpanded ? "bg-slate-50/80" : ""
                          }`}
                        >
                          <td className="py-2 px-3 font-mono font-bold text-slate-800">
                            <span className="inline-flex items-center gap-1.5">
                              {hasBreakdown ? (
                                isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )
                              ) : (
                                <span className="w-3.5 inline-block" />
                              )}
                              <span>{dp.dateStr}</span>
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center text-slate-600 font-medium">
                            {dp.qtySold || dp.deliveriesCount || "—"}
                          </td>
                          <td className="py-2 px-2.5 text-right font-medium text-slate-700">
                            {dp.revenue > 0 ? `₹${dp.revenue.toLocaleString()}` : "—"}
                          </td>
                          <td className="py-2 px-2.5 text-right font-medium text-slate-500">
                            {dp.cost > 0 ? `₹${dp.cost.toLocaleString()}` : "—"}
                          </td>
                          <td className={`py-2 px-3 text-right font-extrabold bg-emerald-50/30 ${
                            dp.profit < 0 ? "text-red-600" : "text-emerald-700"
                          }`}>
                            {dp.revenue > 0 || dp.cost > 0 ? `₹${dp.profit.toLocaleString()}` : "—"}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={5} className="px-3 pb-2.5 pt-1">
                              <div className="rounded-lg border border-slate-200/80 bg-white overflow-hidden">
                                <div className="grid grid-cols-12 gap-1 px-2.5 py-1 bg-slate-100/70 border-b border-slate-200/70 text-[9px] font-bold uppercase tracking-wider text-slate-500">
                                  <div className="col-span-5">Product Breakdown</div>
                                  <div className="col-span-1 text-center">Qty</div>
                                  <div className="col-span-2 text-right">Sell</div>
                                  <div className="col-span-2 text-right">Cost</div>
                                  <div className="col-span-2 text-right">Profit</div>
                                </div>
                                <div className="divide-y divide-slate-100">
                                  {dp.productBreakdown.map((prod) => (
                                    <div
                                      key={prod.productId}
                                      className="grid grid-cols-12 items-center gap-1 px-2.5 py-1.5 text-[11px] hover:bg-slate-50/70"
                                    >
                                      <div className="col-span-5 font-semibold text-slate-800 truncate pr-1 flex items-center gap-1">
                                        <span className="truncate" title={prod.productName}>
                                          {prod.productName}
                                        </span>
                                        {prod.missingUnitCost && (
                                          <span className="text-[9px] px-1 py-0.5 rounded bg-amber-100 text-amber-800 font-bold shrink-0">
                                            No Cost
                                          </span>
                                        )}
                                      </div>
                                      <div className="col-span-1 text-center font-semibold text-slate-600">
                                        {prod.qtySold}
                                      </div>
                                      <div className="col-span-2 text-right text-slate-700">
                                        <div className="font-semibold">₹{prod.revenue.toLocaleString()}</div>
                                        <div className="text-[9px] text-slate-400">@{prod.avgSellingRate.toLocaleString()}</div>
                                      </div>
                                      <div className="col-span-2 text-right text-slate-500">
                                        <div>₹{prod.cost.toLocaleString()}</div>
                                        <div className="text-[9px] text-slate-400">@{prod.unitCost.toLocaleString()}</div>
                                      </div>
                                      <div className={`col-span-2 text-right font-bold ${
                                        prod.profit < 0 ? "text-red-600" : "text-emerald-700"
                                      }`}>
                                        <div>₹{prod.profit.toLocaleString()}</div>
                                        <div className="text-[9px] text-slate-400 font-medium">{prod.marginPercent.toFixed(1)}%</div>
                                      </div>
                                    </div>
                                  ))}
                                  {dp.serviceRevenue > 0 && (
                                    <div className="grid grid-cols-12 items-center gap-1 px-2.5 py-1.5 text-[11px] bg-slate-50/50">
                                      <div className="col-span-5 font-medium text-slate-600 truncate">
                                        Counter Service Fees
                                      </div>
                                      <div className="col-span-1 text-center text-slate-400">—</div>
                                      <div className="col-span-2 text-right font-semibold text-slate-700">
                                        ₹{dp.serviceRevenue.toLocaleString()}
                                      </div>
                                      <div className="col-span-2 text-right text-slate-400">₹0</div>
                                      <div className="col-span-2 text-right font-bold text-emerald-700">
                                        ₹{dp.serviceProfit.toLocaleString()}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Full Width: Product-Wise Profit Breakdown (All Products) */}
          <div className="lg:col-span-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Package className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Product-Wise Profit Breakdown</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Delivery Boy + Commercial + Counter sales minus Product Unit Cost across every cylinder &amp; non-cylinder item
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                  Sales: ₹{profitSummary.totalRevenue.toLocaleString()}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                  Unit Cost: ₹{profitSummary.totalCost.toLocaleString()}
                </span>
                <span className={`px-2.5 py-1 rounded-lg border whitespace-nowrap ${
                  profitSummary.grossProfit >= 0
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                    : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800"
                }`}>
                  Gross Profit: ₹{profitSummary.grossProfit.toLocaleString()} ({profitSummary.grossMarginPercent.toFixed(1)}%)
                </span>
                <span className={`px-2.5 py-1 rounded-lg border whitespace-nowrap ${
                  profitSummary.netProfit >= 0
                    ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800"
                    : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800"
                }`}>
                  Net (After Expenses): ₹{profitSummary.netProfit.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto touch-scroll-x">
              <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">Product</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Qty Sold</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Avg Sell Rate</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Unit Cost</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Sales (₹)</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Cost (₹)</th>
                    <th className="py-2.5 px-4 text-right bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-300 whitespace-nowrap">Profit (₹)</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {productProfits.map((p) => (
                    <tr key={p.productId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span>{p.productName}</span>
                          {p.missingUnitCost && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              No Unit Cost
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">{p.qtySold}</td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">₹{p.avgSellingRate.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">₹{p.unitCost.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">₹{p.revenue.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right text-red-600 dark:text-red-400 font-medium whitespace-nowrap">- ₹{p.cost.toLocaleString()}</td>
                      <td className={`py-2.5 px-4 text-right font-extrabold bg-emerald-50/30 dark:bg-emerald-950/20 whitespace-nowrap ${
                        p.profit < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
                      }`}>
                        ₹{p.profit.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">{p.marginPercent.toFixed(1)}%</td>
                    </tr>
                  ))}
                  {profitSummary.serviceRevenue > 0 && (
                    <tr className="hover:bg-slate-50/60 bg-slate-50/40">
                      <td className="py-2.5 px-4 font-semibold text-slate-700">Counter Service Fees (No Stock Product)</td>
                      <td className="py-2.5 px-3 text-right text-slate-500">—</td>
                      <td className="py-2.5 px-3 text-right text-slate-500">—</td>
                      <td className="py-2.5 px-3 text-right text-slate-500">₹0</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-800">₹{profitSummary.serviceRevenue.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right text-slate-500">₹0</td>
                      <td className="py-2.5 px-4 text-right font-extrabold text-emerald-700 bg-emerald-50/30">₹{profitSummary.serviceProfit.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-600">100.0%</td>
                    </tr>
                  )}
                  {productProfits.length === 0 && profitSummary.serviceRevenue === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400">
                        No sales recorded for {monthLabel} yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: STAFF ADVANCES & SALARIES ──────────────────────────────── */}
      {!noTabsPermitted && effectiveTab === "salary" && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
          <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Staff Advances &amp; Salary Ledger</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Formula: <code className="bg-slate-200/60 dark:bg-slate-800 px-1.5 py-0.5 rounded font-mono text-[11px]">Balance = (Prev Advance + Month Advance − Repaid) − Monthly Salary</code>
              </p>
            </div>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-lg shrink-0">
              {salaryAdvances.length} Employees Active
            </span>
          </div>

          <div className="overflow-x-auto touch-scroll-x">
            <table className="w-full min-w-[640px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Employee Name</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Prev Advance</th>
                  <th className="py-3 px-3 text-right bg-amber-50/40 dark:bg-amber-950/25 text-amber-900 dark:text-amber-300 whitespace-nowrap">Month Advance</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Repaid</th>
                  <th className="py-3 px-3 text-right bg-blue-50/40 dark:bg-blue-950/25 text-blue-900 dark:text-blue-300 whitespace-nowrap">Monthly Salary</th>
                  <th className="py-3 px-4 text-right bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-950 dark:text-indigo-200 font-extrabold whitespace-nowrap">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {salaryAdvances.map((emp) => {
                  const isDueFromStaff = emp.netBalance > 0;
                  const isPayableToStaff = emp.netBalance < 0;

                  return (
                    <tr key={emp.employeeId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-bold text-slate-900 dark:text-slate-100">{emp.employeeName}</p>
                        <p className="text-[10px] text-slate-400 capitalize">{emp.employeeRole.toLowerCase()}</p>
                      </td>
                      <td className="py-3 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        ₹{emp.prevAdvance.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-amber-700 dark:text-amber-400 bg-amber-50/20 dark:bg-amber-950/15 whitespace-nowrap">
                        ₹{emp.monthAdvance.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        ₹{emp.advanceRepaid.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-blue-700 dark:text-blue-400 bg-blue-50/20 dark:bg-blue-950/15 whitespace-nowrap">
                        ₹{emp.monthlySalary.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold bg-indigo-50/30 dark:bg-indigo-950/20 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-black ${
                            isDueFromStaff
                              ? "bg-red-100 text-red-700"
                              : isPayableToStaff
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {isPayableToStaff
                            ? `-₹${Math.abs(emp.netBalance).toLocaleString()} (Payable)`
                            : isDueFromStaff
                            ? `₹${emp.netBalance.toLocaleString()} (Due)`
                            : "₹0"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/90 dark:bg-slate-800/90 font-black border-t-2 border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
                  <td className="py-3.5 px-4 uppercase tracking-wider whitespace-nowrap">Total</td>
                  <td className="py-3.5 px-3 text-right whitespace-nowrap">
                    ₹{salaryAdvances.reduce((s, a) => s + a.prevAdvance, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3 text-right text-amber-800 dark:text-amber-300 whitespace-nowrap">
                    ₹{salaryAdvances.reduce((s, a) => s + a.monthAdvance, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3 text-right text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                    ₹{salaryAdvances.reduce((s, a) => s + a.advanceRepaid, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3 text-right text-blue-800 dark:text-blue-300 whitespace-nowrap">
                    ₹{salaryAdvances.reduce((s, a) => s + a.monthlySalary, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-4 text-right text-indigo-950 dark:text-indigo-200 font-black text-sm whitespace-nowrap">
                    ₹{salaryAdvances.reduce((s, a) => s + a.netBalance, 0).toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 3: CUSTOMER & COMMERCIAL CREDIT LEDGER ────────────────────────── */}
      {!noTabsPermitted && effectiveTab === "credit" && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
          <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Customer, Village Point &amp; Commercial Credit Ledger</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Formula: <code className="bg-slate-200/60 dark:bg-slate-800 px-1.5 py-0.5 rounded font-mono text-[11px]">Closing Due = Opening Credit + New Credit − Recovered</code>
              </p>
            </div>

            {/* Search */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={creditSearch}
                onChange={(e) => setCreditSearch(e.target.value)}
                placeholder="Search account / route..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="overflow-x-auto touch-scroll-x">
            <table className="w-full min-w-[600px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Customer / Route Name</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Opening Credit</th>
                  <th className="py-3 px-3 text-right bg-amber-50/40 dark:bg-amber-950/25 text-amber-900 dark:text-amber-300 whitespace-nowrap">New Credit</th>
                  <th className="py-3 px-3 text-right bg-emerald-50/40 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-300 whitespace-nowrap">Recovered</th>
                  <th className="py-3 px-4 text-right bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-950 dark:text-indigo-200 font-extrabold whitespace-nowrap">Closing Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCredits.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No credit accounts found matching filter.
                    </td>
                  </tr>
                ) : (
                  filteredCredits.map((c) => (
                    <tr key={c.accountId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <p>{c.name}</p>
                        {c.routeOrArea && <p className="text-[10px] font-medium text-slate-400">{c.routeOrArea}</p>}
                      </td>
                      <td className="py-3 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        ₹{c.openingCredit.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-amber-700 dark:text-amber-400 bg-amber-50/20 dark:bg-amber-950/15 whitespace-nowrap">
                        ₹{c.currentCredit.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/20 dark:bg-emerald-950/15 whitespace-nowrap">
                        ₹{c.creditDeposited.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-indigo-950 dark:text-indigo-200 bg-indigo-50/30 dark:bg-indigo-950/20 whitespace-nowrap">
                        ₹{c.closingCredit.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/90 dark:bg-slate-800/90 font-black border-t-2 border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
                  <td className="py-3.5 px-4 uppercase tracking-wider whitespace-nowrap">Total</td>
                  <td className="py-3.5 px-3 text-right whitespace-nowrap">
                    ₹{creditLedgers.reduce((s, c) => s + c.openingCredit, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3 text-right text-amber-800 dark:text-amber-300 whitespace-nowrap">
                    ₹{creditLedgers.reduce((s, c) => s + c.currentCredit, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3 text-right text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                    ₹{creditLedgers.reduce((s, c) => s + c.creditDeposited, 0).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-4 text-right text-indigo-950 dark:text-indigo-200 font-black text-sm whitespace-nowrap">
                    ₹{creditLedgers.reduce((s, c) => s + c.closingCredit, 0).toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: MONTHLY CYLINDER DISTRIBUTION ──────────────────────────────── */}
      {!noTabsPermitted && effectiveTab === "distribution" && (
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Driver-wise Monthly Cylinder Delivery Breakdown</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Month-long distribution for each delivery boy and special points
                </p>
              </div>
            </div>

            <div className="overflow-x-auto touch-scroll-x">
              <table className="w-full min-w-[580px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 whitespace-nowrap">Sr. No / Driver Name</th>
                    <th className="py-3 px-4 text-center bg-blue-50/40 dark:bg-blue-950/25 text-blue-900 dark:text-blue-300 whitespace-nowrap">14.2 kg (Domestic)</th>
                    <th className="py-3 px-4 text-center bg-indigo-50/40 dark:bg-indigo-950/25 text-indigo-900 dark:text-indigo-300 whitespace-nowrap">19 kg (Commercial)</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">5 kg (Dom / Com)</th>
                    <th className="py-3 px-4 text-center font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 whitespace-nowrap">Total Cylinders</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {/* Delivery Boys */}
                  {driverDistributions.map((d, idx) => (
                    <tr key={d.driverId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[10px] font-mono shrink-0">
                            {idx + 1}
                          </span>
                          <span>{d.driverName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-extrabold text-blue-700 dark:text-blue-400 bg-blue-50/20 dark:bg-blue-950/15 text-sm whitespace-nowrap">
                        {d.cylinder14Qty}
                      </td>
                      <td className="py-3 px-4 text-center font-extrabold text-indigo-700 dark:text-indigo-400 bg-indigo-50/20 dark:bg-indigo-950/15 text-sm whitespace-nowrap">
                        {d.cylinder19Qty}
                      </td>
                      <td className="py-3 px-4 text-center font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {d.cylinder5DomQty + d.cylinder5ComQty}
                      </td>
                      <td className="py-3 px-4 text-center font-black text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800/50 text-sm whitespace-nowrap">
                        {d.totalCylinders}
                      </td>
                    </tr>
                  ))}

                  {/* Special Points Header */}
                  <tr className="bg-slate-100/70 dark:bg-slate-800/80 font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    <td colSpan={5} className="py-2.5 px-4 uppercase tracking-wider">
                      Special Distribution Points
                    </td>
                  </tr>

                  {specialPoints.map((sp) => (
                    <tr key={sp.driverId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 bg-indigo-50/10">
                      <td className="py-3 px-4 font-bold text-indigo-950 dark:text-indigo-200 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                          <span>{sp.driverName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-extrabold text-blue-700 dark:text-blue-400 text-sm whitespace-nowrap">
                        {sp.cylinder14Qty}
                      </td>
                      <td className="py-3 px-4 text-center font-extrabold text-indigo-700 dark:text-indigo-400 text-sm whitespace-nowrap">
                        {sp.cylinder19Qty}
                      </td>
                      <td className="py-3 px-4 text-center font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">0</td>
                      <td className="py-3 px-4 text-center font-black text-indigo-950 dark:text-indigo-200 text-sm whitespace-nowrap">
                        {sp.totalCylinders}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/90 font-black border-t-2 border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
                    <td className="py-3.5 px-4 uppercase tracking-wider whitespace-nowrap">Grand Total</td>
                    <td className="py-3.5 px-4 text-center text-blue-800 dark:text-blue-300 text-base whitespace-nowrap">
                      {driverDistributions.reduce((s, d) => s + d.cylinder14Qty, 0) +
                        specialPoints.reduce((s, p) => s + p.cylinder14Qty, 0)}
                    </td>
                    <td className="py-3.5 px-4 text-center text-indigo-800 dark:text-indigo-300 text-base whitespace-nowrap">
                      {driverDistributions.reduce((s, d) => s + d.cylinder19Qty, 0) +
                        specialPoints.reduce((s, p) => s + p.cylinder19Qty, 0)}
                    </td>
                    <td className="py-3.5 px-4 text-center text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {driverDistributions.reduce((s, d) => s + d.cylinder5DomQty + d.cylinder5ComQty, 0)}
                    </td>
                    <td className="py-3.5 px-4 text-center text-slate-950 dark:text-white font-black text-base whitespace-nowrap">
                      {driverDistributions.reduce((s, d) => s + d.totalCylinders, 0) +
                        specialPoints.reduce((s, p) => s + p.totalCylinders, 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 5: MONTHLY STOCK DETAILS & VALUATION ────────────────────────── */}
      {!noTabsPermitted && effectiveTab === "stock" && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
          <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Package className="w-4 h-4 text-purple-600 shrink-0" />
                <span>Monthly Stock, Loads, Sales &amp; Valuation</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Formula: <code className="bg-slate-200/60 dark:bg-slate-800 px-1 py-0.5 rounded font-mono text-[11px]">Closing = Opening + Load − Sale − NC</code> and <code className="bg-slate-200/60 dark:bg-slate-800 px-1 py-0.5 rounded font-mono text-[11px]">Amount = Closing × Rate</code>
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Search cylinder, stove, fitting..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="overflow-x-auto touch-scroll-x">
            <table className="w-full min-w-[700px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Product Category &amp; Item</th>
                  <th className="py-3 px-3 text-center bg-amber-50/40 dark:bg-amber-950/25 text-amber-900 dark:text-amber-300 whitespace-nowrap">Opening Stock</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">Load (Inward)</th>
                  <th className="py-3 px-3 text-center bg-blue-50/40 dark:bg-blue-950/25 text-blue-900 dark:text-blue-300 whitespace-nowrap">Sale (Sold)</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">NC (New Conn)</th>
                  <th className="py-3 px-3 text-center bg-purple-50/40 dark:bg-purple-950/25 text-purple-900 dark:text-purple-300 font-extrabold whitespace-nowrap">Closing Stock</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Rate (₹)</th>
                  <th className="py-3 px-4 text-right bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-200 font-extrabold whitespace-nowrap">Amount (Valuation)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStocks.map((stk) => (
                  <tr key={stk.productId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-bold text-slate-900 dark:text-slate-100">{stk.productName}</p>
                      <span className="text-[10px] text-slate-400 uppercase font-semibold">{stk.category}</span>
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-amber-800 dark:text-amber-300 bg-amber-50/20 dark:bg-amber-950/15 whitespace-nowrap">
                      {stk.openingStock}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {stk.loadQty}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-blue-700 dark:text-blue-400 bg-blue-50/20 dark:bg-blue-950/15 whitespace-nowrap">
                      {stk.saleQty}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {stk.ncQty}
                    </td>
                    <td className="py-3 px-3 text-center font-black text-purple-900 dark:text-purple-300 bg-purple-50/30 dark:bg-purple-950/20 whitespace-nowrap">
                      {stk.closingStock}
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      ₹{stk.rate.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-emerald-950 dark:text-emerald-200 bg-emerald-50/30 dark:bg-emerald-950/20 whitespace-nowrap">
                      ₹{stk.amount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/90 dark:bg-slate-800/90 font-black border-t-2 border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
                  <td className="py-3.5 px-4 uppercase tracking-wider whitespace-nowrap">Total Valuation</td>
                  <td className="py-3.5 px-3 text-center whitespace-nowrap">
                    {stockDetails.reduce((s, x) => s + x.openingStock, 0)}
                  </td>
                  <td className="py-3.5 px-3 text-center whitespace-nowrap">
                    {stockDetails.reduce((s, x) => s + x.loadQty, 0)}
                  </td>
                  <td className="py-3.5 px-3 text-center text-blue-800 dark:text-blue-300 whitespace-nowrap">
                    {stockDetails.reduce((s, x) => s + x.saleQty, 0)}
                  </td>
                  <td className="py-3.5 px-3 text-center whitespace-nowrap">
                    {stockDetails.reduce((s, x) => s + x.ncQty, 0)}
                  </td>
                  <td className="py-3.5 px-3 text-center text-purple-900 dark:text-purple-300 font-black whitespace-nowrap">
                    {stockDetails.reduce((s, x) => s + x.closingStock, 0)}
                  </td>
                  <td className="py-3.5 px-3 text-right">—</td>
                  <td className="py-3.5 px-4 text-right text-emerald-950 dark:text-emerald-200 font-black text-sm whitespace-nowrap">
                    ₹{stockDetails.reduce((s, x) => s + x.amount, 0).toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 6: FLEET, DIGITAL, BANKS & COUNTER ──────────────────────────── */}
      {!noTabsPermitted && effectiveTab === "fleetDigital" && (
        <div className="space-y-4 sm:space-y-5">
          {/* Row 1: Vehicle Maintenance & Diesel */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Fuel className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Vehicle Maintenance &amp; Fuel Expenses</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Per-vehicle maintenance and diesel cost breakdown</p>
              </div>
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-1 rounded-lg border border-amber-200 dark:border-amber-800 whitespace-nowrap shrink-0">
                Total: ₹{vehicleExpenses.reduce((s, v) => s + v.totalExpense, 0).toLocaleString()}
              </span>
            </div>

            <div className="overflow-x-auto touch-scroll-x">
              <table className="w-full min-w-[520px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">Vehicle No / Name</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Maintenance</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Diesel</th>
                    <th className="py-2.5 px-4 text-right font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 whitespace-nowrap">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {vehicleExpenses.map((v) => (
                    <tr key={v.vehicleId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <span>{v.vehicleNo}</span>
                        <span className="text-slate-400 font-sans text-[11px] ml-2">({v.vehicleName})</span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        ₹{v.maintenanceExpense.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        ₹{v.dieselExpense.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800/50 whitespace-nowrap">
                        ₹{v.totalExpense.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Row 2: Digital Collections & Bank Accounts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            {/* Digital Collections */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
              <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>Digital Payment Channels</span>
                </h4>
              </div>
              <div className="overflow-x-auto touch-scroll-x">
                <table className="w-full min-w-[420px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Channel</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Reported</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Settled</th>
                      <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {digitalCollections.map((dc) => (
                      <tr key={dc.channel} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3.5 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">{dc.channelLabel}</td>
                        <td className="py-2.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          ₹{dc.recordedAmount.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          ₹{dc.receivedAmount.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {dc.variance === 0 ? "✓ 0" : `₹${dc.variance.toLocaleString()}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/90 dark:bg-slate-800/90 font-black border-t border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
                      <td className="py-2.5 px-3.5 uppercase whitespace-nowrap">Total</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        ₹{digitalCollections.reduce((s, d) => s + d.recordedAmount, 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                        ₹{digitalCollections.reduce((s, d) => s + d.receivedAmount, 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-black whitespace-nowrap">
                        ₹{digitalCollections.reduce((s, d) => s + d.variance, 0).toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Bank Accounts */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
              <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Agency Bank Accounts</span>
                </h4>
              </div>
              <div className="overflow-x-auto touch-scroll-x">
                <table className="w-full min-w-[460px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Bank Name</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Opening</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Credit</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Debit</th>
                      <th className="py-2.5 px-3.5 text-right font-extrabold bg-blue-50/40 dark:bg-blue-950/25 text-blue-950 dark:text-blue-200 whitespace-nowrap">Closing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bankAccounts.map((b) => (
                      <tr key={b.accountId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3.5 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">{b.bankName}</td>
                        <td className="py-2.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">₹{b.openingBalance.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">₹{b.creditAmount.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">₹{b.debitAmount.toLocaleString()}</td>
                        <td className="py-2.5 px-3.5 text-right font-extrabold text-blue-900 dark:text-blue-300 bg-blue-50/20 dark:bg-blue-950/15 whitespace-nowrap">₹{b.closingBalance.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Row 3: Counter Extra Services */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden min-w-0">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Counter Services (eKYC, Name Change, Form, Refill Fees)</span>
              </h4>
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800 whitespace-nowrap shrink-0">
                Total: ₹{counterServices.reduce((s, c) => s + c.totalAmount, 0).toLocaleString()}
              </span>
            </div>
            <div className="overflow-x-auto touch-scroll-x">
              <table className="w-full min-w-[580px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">Operator / Staff Name</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">eKYC</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Name Change</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Form KYC</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Refill Service</th>
                    <th className="py-2.5 px-4 text-right font-extrabold bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-200 whitespace-nowrap">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {counterServices.map((cs) => (
                    <tr key={cs.staffId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">{cs.staffName}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">₹{cs.ekycAmount}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">₹{cs.nameChangeAmount}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">₹{cs.formAmount}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">₹{cs.refillService.toLocaleString()}</td>
                      <td className="py-2.5 px-4 text-right font-black text-emerald-950 dark:text-emerald-200 bg-emerald-50/20 dark:bg-emerald-950/15 whitespace-nowrap">₹{cs.totalAmount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

        </div>
      )}
    </div>
  );
}

