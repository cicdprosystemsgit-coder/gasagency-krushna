"use client";

import React, { useState, useTransition, useEffect, Fragment } from "react";
import Link from "next/link";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import {
  ClipboardCheck,
  Save,
  Truck,
  Layers,
  Banknote,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  Receipt,
  User,
  History,
  ArrowUpRight,
  ArrowDownLeft,
  Search,
  Sliders,
  ShieldAlert,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { ExportActions } from "@/components/ui/ExportActions";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { PageTabs, type PageTabItem } from "@/components/ui/PageTabs";
import { exportStockRegisterPDF, exportStockRegisterExcel } from "@/lib/exports/stock-export";
import {
  saveDailyStockAudit,
  updateAgencyStockLimits,
  CylinderCategorySummary,
  StaffStockBalance,
  DeliveryBoyUdhariRecord,
} from "@/app/actions/daily-stock-register";
import {
  getProductStockMovementHistory,
  ProductStockHistoryEvent,
} from "@/app/actions/product-stock-history";

interface ProductItem {
  id: string;
  name: string;
  unitCost: number;
  saleRate: number;
  isCylinder: boolean;
}

interface ExpenseItem {
  id: string;
  description: string;
  amount: number;
  category: string;
  addedByName: string;
}

interface ProductHistoryStats {
  totalLoadedIn: number;
  totalDelivered: number;
  totalReturnedEmpties: number;
  totalEmptiesToPlant: number;
  totalCancelled: number;
  totalOfficeSales: number;
  currentNetBalance: number;
  currentEmptyBalance: number;
}

interface StockRegisterClientProps {
  initialDate: string;
  initialData: {
    categories: CylinderCategorySummary[];
    staffBalances: StaffStockBalance[];
    cashNotes: Record<string, number>;
    expenses: ExpenseItem[];
    registerRecord: {
      physicalStock?: Record<string, { full?: number; empty?: number }>;
    } | null;
    deliveryBoyUdhariSummary?: DeliveryBoyUdhariRecord[];
  };
  products: ProductItem[];
  userRole: string;
}

export function StockRegisterClient({
  initialDate,
  initialData,
  products,
  userRole,
}: StockRegisterClientProps) {
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [activeTab, setActiveTab] = useState<"summary" | "staff" | "cash" | "delivery_udhari" | "product_history">("summary");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("stock");
  const SR_TABS = ["summary", "staff", "cash", "delivery_udhari", "product_history"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, SR_TABS);
  const [categories, setCategories] = useState(initialData.categories);
  const staffBalances = initialData.staffBalances;
  const expenses = initialData.expenses;
  const deliveryBoyUdhariList = initialData.deliveryBoyUdhariSummary || [];
  const totalShortageToday = deliveryBoyUdhariList.reduce((sum, d) => sum + (d.shortageAmount || 0), 0);
  const totalUdhariBooked = deliveryBoyUdhariList
    .filter((d) => d.shortageAddedToUdhari)
    .reduce((sum, d) => sum + (d.shortageAmount || 0), 0);
  const totalOutstandingUdhariSum = deliveryBoyUdhariList.reduce((sum, d) => sum + (d.totalOutstandingUdhari || 0), 0);
  const totalVehicleShortToday = categories.reduce(
    (s, c) => s + Math.max(0, c.shortCylindersToday ?? 0),
    0
  );
  const totalCustomerPendingToday = categories.reduce(
    (s, c) => s + (c.customerPendingToday ?? 0),
    0
  );
  const staffShortCount = staffBalances.filter((sb) => (sb.shortCylindersToday ?? 0) > 0).length;
  const rolePrefix =
    userRole === "MANAGER"
      ? "/manager"
      : userRole === "GODOWN_KEEPER"
      ? "/godown-keeper"
      : userRole === "STAFF"
      ? "/staff"
      : "/admin";

  const hasShortages = totalShortageToday > 0 || totalVehicleShortToday > 0;
  const [isPending, startTransition] = useTransition();
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Cash notes state
  const [cashNotes, setCashNotes] = useState<Record<string, number>>({
    n2000: initialData.cashNotes.n2000 || 0,
    n500: initialData.cashNotes.n500 || 0,
    n200: initialData.cashNotes.n200 || 0,
    n100: initialData.cashNotes.n100 || 0,
    n50: initialData.cashNotes.n50 || 0,
    n20: initialData.cashNotes.n20 || 0,
    n10: initialData.cashNotes.n10 || 0,
    coins: initialData.cashNotes.coins || 0,
  });

  // Physical stock count state (for physical audit differences)
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, { full: string; empty: string }>>(() => {
    const map: Record<string, { full: string; empty: string }> = {};
    initialData.categories.forEach((cat) => {
      const saved = initialData.registerRecord?.physicalStock?.[cat.categoryKey];
      map[cat.categoryKey] = {
        full: saved?.full !== undefined ? String(saved.full) : "",
        empty: saved?.empty !== undefined ? String(saved.empty) : "",
      };
    });
    return map;
  });

  // Product History Tab state
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || "");
  const [historyResult, setHistoryResult] = useState<{
    productId: string;
    events: ProductStockHistoryEvent[];
    stats: ProductHistoryStats | null;
    error?: string;
  } | null>(null);
  const [historySearch, setHistorySearch] = useState("");
  const historyLoading =
    effectiveTab === "product_history" &&
    Boolean(selectedProductId) &&
    historyResult?.productId !== selectedProductId;
  const productEvents = historyResult?.productId === selectedProductId ? historyResult.events : [];
  const productStats = historyResult?.productId === selectedProductId ? historyResult.stats : null;

  // Calculate Cash Total
  const cashTotal =
    (cashNotes.n2000 || 0) * 2000 +
    (cashNotes.n500 || 0) * 500 +
    (cashNotes.n200 || 0) * 200 +
    (cashNotes.n100 || 0) * 100 +
    (cashNotes.n50 || 0) * 50 +
    (cashNotes.n20 || 0) * 20 +
    (cashNotes.n10 || 0) * 10 +
    (cashNotes.coins || 0);

  // Fetch product movement history when viewing history tab or changing product
  useEffect(() => {
    if (!selectedProductId || effectiveTab !== "product_history") return;
    let active = true;

    getProductStockMovementHistory(selectedProductId)
      .then((res) => {
        if (!active) return;
        if (res.error) {
          setErrorMsg(res.error);
          setHistoryResult({
            productId: selectedProductId,
            events: [],
            stats: null,
            error: res.error,
          });
        } else {
          setHistoryResult({
            productId: selectedProductId,
            events: res.events || [],
            stats: res.stats || null,
          });
        }
      })
      .catch(() => {
        if (active) {
          setHistoryResult({
            productId: selectedProductId,
            events: [],
            stats: null,
            error: "Failed to load product movement history",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [selectedProductId, effectiveTab]);

  // Agency Owner Stock Limits State
  const isOwner = ["ADMIN", "MANAGER"].includes(userRole);
  const [isLimitsModalOpen, setIsLimitsModalOpen] = useState(false);
  const [limitsForm, setLimitsForm] = useState<Record<string, { minStock: number; maxStock: number }>>(() => {
    const map: Record<string, { minStock: number; maxStock: number }> = {};
    initialData.categories.forEach((cat) => {
      map[cat.categoryKey] = {
        minStock: cat.minStock ?? 0,
        maxStock: cat.maxStock ?? 0,
      };
    });
    return map;
  });

  const lowStockCategories = categories.filter(
    (c) => c.minStock !== undefined && c.minStock > 0 && c.closingFull < c.minStock
  );

  const handleSaveStockLimits = () => {
    setErrorMsg("");
    setSuccessMsg("");

    startTransition(async () => {
      const res = await updateAgencyStockLimits(limitsForm, selectedDate);
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg("Agency stock limits updated successfully!");
        setIsLimitsModalOpen(false);

        setCategories((prev) =>
          prev.map((cat) => {
            const updated = limitsForm[cat.categoryKey];
            if (!updated) return cat;
            const minStock = Number(updated.minStock) || 0;
            const maxStock = Number(updated.maxStock) || 0;
            let stockStatus: "LOW" | "NORMAL" | "OVERSTOCK" = "NORMAL";
            if (minStock > 0 && cat.closingFull < minStock) {
              stockStatus = "LOW";
            } else if (maxStock > 0 && cat.closingFull > maxStock) {
              stockStatus = "OVERSTOCK";
            }
            return {
              ...cat,
              minStock,
              maxStock,
              stockStatus,
            };
          })
        );
      }
    });
  };

  // Save audit counts & cash notes
  const handleSaveAudit = () => {
    setErrorMsg("");
    setSuccessMsg("");

    const formattedPhysical: Record<string, { full: number; empty: number }> = {};
    Object.entries(physicalCounts).forEach(([catKey, val]) => {
      formattedPhysical[catKey] = {
        full: parseInt(val.full || "0", 10),
        empty: parseInt(val.empty || "0", 10),
      };
    });

    startTransition(async () => {
      const res = await saveDailyStockAudit({
        date: selectedDate,
        cashNotes: { ...cashNotes, total: cashTotal },
        physicalStock: formattedPhysical,
        stockLimits: limitsForm,
        status: "VERIFIED",
      });

      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg("Daily Stock counts & Cash Tally saved successfully!");
      }
    });
  };

  // Filtered product history
  const filteredEvents = productEvents.filter((ev) => {
    if (!historySearch.trim()) return true;
    const term = historySearch.toLowerCase();
    return (
      ev.typeLabel.toLowerCase().includes(term) ||
      ev.sourceOrParty.toLowerCase().includes(term) ||
      ev.notes.toLowerCase().includes(term)
    );
  });

  return (
    <div className="max-w-[1600px] mx-auto space-y-5 min-w-0">
      {/* Unified Top Controls Bar: Calendar + Actions + Segmented Tabs */}
      <div className="bg-white dark:bg-[#0F172A] p-3.5 sm:p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3 min-w-0">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 w-full min-w-0">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                Daily Stock &amp; Cylinder Tally Register
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                  Live Daily Reconciliation
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Complete physical vs. computer stock balance, staff cylinder ledger, and daily cash denominations.
              </p>
            </div>
          </div>

          {/* Date Selector & Action buttons */}
          <div className="flex items-center gap-2 flex-wrap w-full xl:w-auto xl:justify-end border-t xl:border-t-0 pt-3 xl:pt-0 border-slate-100 dark:border-slate-800">
            <DateNavigationHeader
              selectedDate={selectedDate}
              onChange={(newDate) => {
                setSelectedDate(newDate);
                window.location.href = `?date=${newDate}`;
              }}
            />

            {isOwner && (
              <button
                type="button"
                onClick={() => setIsLimitsModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 hover:bg-slate-50 shadow-2xs transition cursor-pointer shrink-0"
                title="Set Minimum & Maximum Stock Limits"
              >
                <Sliders className="w-3.5 h-3.5 text-blue-600" />
                <span>Stock Limits</span>
              </button>
            )}

            <ExportActions
              size="md"
              onExportPDF={() =>
                exportStockRegisterPDF({
                  selectedDate,
                  categories,
                  staffBalances,
                  expenses,
                  deliveryBoyUdhariList,
                  cashNotes,
                  cashTotal,
                  physicalCounts,
                })
              }
              onExportExcel={() =>
                exportStockRegisterExcel({
                  selectedDate,
                  categories,
                  staffBalances,
                  expenses,
                  deliveryBoyUdhariList,
                  cashNotes,
                  cashTotal,
                  physicalCounts,
                })
              }
            />

            <button
              type="button"
              onClick={handleSaveAudit}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {isPending ? "Saving..." : "Save Daily Tally"}
            </button>
          </div>
        </div>

        {/* Row 2: Unified Single-Row Segmented Tabs */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 w-full min-w-0">
          {noTabsPermitted ? (
            <NoTabsPermittedBanner pageName="Daily Stock Register" />
          ) : (
            <PageTabs
              tabs={[
                ...(isTabAllowed("summary")
                  ? [{
                      id: "summary" as const,
                      label: "1. Cylinder Stock Balance",
                      icon: <Layers className="w-4 h-4" />,
                      activeClassName: "text-blue-600 dark:text-blue-400",
                    }]
                  : []),
                ...(isTabAllowed("staff")
                  ? [{
                      id: "staff" as const,
                      label: "2. Staff Empty & Short",
                      icon: <User className="w-4 h-4" />,
                      activeClassName: "text-indigo-600 dark:text-indigo-400",
                      badge:
                        staffBalances.length > 0 ? (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                              staffShortCount > 0 ? "bg-rose-100 text-rose-800" : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {staffShortCount > 0 ? `${staffShortCount} Short` : staffBalances.length}
                          </span>
                        ) : undefined,
                    }]
                  : []),
                ...(isTabAllowed("cash")
                  ? [{
                      id: "cash" as const,
                      label: "3. Cash & Expenses",
                      icon: <Banknote className="w-4 h-4" />,
                      activeClassName: "text-emerald-600 dark:text-emerald-400",
                    }]
                  : []),
                ...(isTabAllowed("delivery_udhari")
                  ? [{
                      id: "delivery_udhari" as const,
                      label: "4. Delivery Boy Cash & Udhari",
                      icon: <Receipt className="w-4 h-4" />,
                      activeClassName: "text-amber-600 dark:text-amber-400",
                      badge:
                        deliveryBoyUdhariList.length > 0 ? (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                              hasShortages ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {deliveryBoyUdhariList.length}
                          </span>
                        ) : undefined,
                    }]
                  : []),
                ...(isTabAllowed("product_history")
                  ? [{
                      id: "product_history" as const,
                      label: "5. Movement History",
                      icon: <History className="w-4 h-4" />,
                      activeClassName: "text-purple-600 dark:text-purple-400",
                    }]
                  : []),
              ] as PageTabItem<"summary" | "staff" | "cash" | "delivery_udhari" | "product_history">[]}
              activeTab={(effectiveTab ?? "summary") as "summary" | "staff" | "cash" | "delivery_udhari" | "product_history"}
              onChange={(id) => setActiveTab(id)}
            />
          )}
        </div>
      </div>

      {/* Success & Error Banners */}
      {successMsg && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs rounded-xl flex items-center justify-between gap-2">
          <span className="font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg("")} className="text-emerald-800 dark:text-emerald-300 font-bold cursor-pointer">
            ✕
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs rounded-xl flex items-center justify-between gap-2">
          <span className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg("")} className="text-rose-800 dark:text-rose-300 font-bold cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: CYLINDER STOCK BALANCE SUMMARY */}
      {!noTabsPermitted && effectiveTab === "summary" && (
        <div className="space-y-4 sm:space-y-6">
          {/* Vehicle Short / Customer Pending Cylinder Alert Strip */}
          {(totalVehicleShortToday > 0 || totalCustomerPendingToday > 0) && (
            <div className="p-3.5 sm:p-4 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-100 rounded-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div className="p-2.5 bg-amber-100 dark:bg-amber-500/20 text-rose-700 dark:text-rose-300 rounded-xl shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-2 flex-wrap">
                    Delivery Reconciliation Notice
                    {totalVehicleShortToday > 0 && (
                      <span className="text-[10px] bg-rose-100 text-rose-800 border border-rose-200 px-2 py-0.5 rounded-full font-bold">
                        {totalVehicleShortToday} Short Cylinder{totalVehicleShortToday > 1 ? "s" : ""}
                      </span>
                    )}
                    {totalCustomerPendingToday > 0 && (
                      <span className="text-[10px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full font-bold">
                        {totalCustomerPendingToday} Customer Empty Pending
                      </span>
                    )}
                  </h4>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                    {categories
                      .filter((c) => (c.shortCylindersToday ?? 0) > 0 || (c.customerPendingToday ?? 0) > 0)
                      .map((c) => `${c.label}: ${c.shortCylindersToday ?? 0} Short, ${c.customerPendingToday ?? 0} Cust Pending`)
                      .join(" • ")}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab("staff")}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 text-[11px] font-bold cursor-pointer"
                >
                  View Staff Ledger
                </button>
                <Link
                  href={`${rolePrefix}/daily-sheet?date=${encodeURIComponent(selectedDate)}`}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
                >
                  Manage Daily Sheet
                </Link>
              </div>
            </div>
          )}
          {/* Low Stock Warning Banner */}
          {lowStockCategories.length > 0 && (
            <div className="p-3.5 sm:p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-100 rounded-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 rounded-xl shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-rose-950 dark:text-rose-100 flex items-center gap-2 flex-wrap">
                    Low Stock Alert
                    <span className="text-[10px] bg-rose-200 text-rose-800 px-2 py-0.5 rounded-full font-bold">
                      {lowStockCategories.length} {lowStockCategories.length === 1 ? "Category" : "Categories"} below limit
                    </span>
                  </h4>
                  <p className="text-[11px] text-rose-800 dark:text-rose-300 mt-0.5">
                    {lowStockCategories.map((c) => `${c.label}: Current Full ${c.closingFull} (Min Limit: ${c.minStock})`).join(" • ")}
                  </p>
                </div>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setIsLimitsModalOpen(true)}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer shrink-0"
                >
                  Adjust Stock Limits
                </button>
              )}
            </div>
          )}

          <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-slate-100">
                  Cylinder Stock Balance &amp; Audit Sheet
                </h3>
                <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
                  Opening stock, truck receipts, deliveries, NC/TV, returned empties, and closing balance.
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xs font-mono font-bold text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-slate-700 whitespace-nowrap">
                  Date: {selectedDate}
                </span>
              </div>
            </div>

            {/* Mobile Vertical Category Cards (< 768px) with full editable audit fields */}
            <div className="block md:hidden divide-y divide-zinc-200 dark:divide-slate-800">
              {categories.map((c) => {
                const cur = physicalCounts[c.categoryKey] || { full: "", empty: "" };
                const diffFull = cur.full ? parseInt(cur.full, 10) - c.closingFull : 0;
                const diffEmpty = c.isCylinder && cur.empty ? parseInt(cur.empty, 10) - c.closingEmpty : 0;
                const isLow = c.minStock !== undefined && c.minStock > 0 && c.closingFull < c.minStock;
                const isOver = c.maxStock !== undefined && c.maxStock > 0 && c.closingFull > c.maxStock;
                const hasLimits = (c.minStock && c.minStock > 0) || (c.maxStock && c.maxStock > 0);
                const sh = c.shortCylindersToday ?? 0;

                return (
                  <div key={`mob-sr-${c.categoryKey}`} className="p-3.5 space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-zinc-900 dark:text-slate-100">{c.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isLow ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            LOW
                          </span>
                        ) : isOver ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            OVER
                          </span>
                        ) : hasLimits ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            OPTIMAL
                          </span>
                        ) : null}
                        <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                          Comp: {c.closingFull} F{c.isCylinder ? ` / ${c.closingEmpty} MT` : ""}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-zinc-50/70 dark:bg-slate-900/60 p-2.5 rounded-xl border border-zinc-200/70 dark:border-slate-800">
                      <div>
                        <p className="text-[10px] text-zinc-400">Opening Stock</p>
                        <p className="font-semibold text-zinc-800 dark:text-slate-200">{c.openingFull} Full{c.isCylinder ? ` / ${c.openingEmpty} MT` : ""}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-zinc-400">Plant Inward / Ret</p>
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                          +{c.loadReceivedFull} Full{c.isCylinder ? ` / -${c.loadReceivedEmpty} MT` : ""}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-zinc-400">Delivered / NC-TV</p>
                        <p className="font-semibold text-rose-600 dark:text-rose-400">
                          -{c.deliveredQty} Del · -{c.ncTvQty} NC/TV
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-zinc-400">Empties Ret / Short</p>
                        <p className="font-semibold text-blue-600 dark:text-blue-400">
                          {c.isCylinder ? `+${c.emptiesReceived} MT` : "—"} ·{" "}
                          <span className={sh > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
                            {sh > 0 ? `-${sh} Short` : "0 Balanced"}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Editable Physical Count & Variance on Mobile */}
                    <div className="grid grid-cols-3 gap-2 items-center bg-amber-50/40 dark:bg-amber-950/25 p-2.5 rounded-xl border border-amber-200/70 dark:border-amber-800/40">
                      <div>
                        <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 mb-1">
                          Phys Full
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder={String(c.closingFull)}
                          value={cur.full}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPhysicalCounts((prev) => ({
                              ...prev,
                              [c.categoryKey]: { ...(prev[c.categoryKey] || { empty: "" }), full: val },
                            }));
                          }}
                          className="w-full px-2 py-1 text-center text-xs font-bold border border-amber-300 dark:border-amber-700 rounded-lg bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 mb-1">
                          Phys MT
                        </label>
                        {c.isCylinder ? (
                          <input
                            type="number"
                            min="0"
                            placeholder={String(c.closingEmpty)}
                            value={cur.empty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPhysicalCounts((prev) => ({
                                ...prev,
                                [c.categoryKey]: { ...(prev[c.categoryKey] || { full: "" }), empty: val },
                              }));
                            }}
                            className="w-full px-2 py-1 text-center text-xs font-bold border border-amber-300 dark:border-amber-700 rounded-lg bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        ) : (
                          <div className="py-1 text-center text-zinc-400 font-semibold">—</div>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] font-bold text-zinc-500 dark:text-slate-400 mb-1">Variance</span>
                        <span className={`font-extrabold ${
                          diffFull < 0 || diffEmpty < 0
                            ? "text-rose-600 dark:text-rose-400"
                            : diffFull > 0 || diffEmpty > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-zinc-500 dark:text-slate-400"
                        }`}>
                          {diffFull > 0 ? `+${diffFull}` : diffFull} F
                          {c.isCylinder ? ` / ${diffEmpty > 0 ? `+${diffEmpty}` : diffEmpty} MT` : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto touch-scroll-x">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-100/75 dark:bg-slate-800/80 border-b border-zinc-200 dark:border-slate-700 text-zinc-600 dark:text-slate-300 font-bold uppercase tracking-wider text-[11px]">
                    <th className="px-4 py-3 min-w-[210px] whitespace-nowrap">Particulars</th>
                    {categories.map((c) => (
                      <th key={c.categoryKey} colSpan={2} className="px-3 py-2 text-center border-l border-zinc-200 dark:border-slate-700 whitespace-nowrap">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-zinc-50 dark:bg-slate-900/60 border-b border-zinc-200 dark:border-slate-700 text-zinc-500 dark:text-slate-400 font-bold text-[10px]">
                    <th className="px-4 py-2 whitespace-nowrap">Movement Category</th>
                    {categories.map((c) => (
                      <Fragment key={`sub-${c.categoryKey}`}>
                        <th className="px-2 py-1 text-center border-l border-zinc-200 dark:border-slate-700 bg-blue-50/50 dark:bg-blue-950/30 text-blue-900 dark:text-blue-300 whitespace-nowrap">
                          Full
                        </th>
                        <th className="px-2 py-1 text-center bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-300 whitespace-nowrap">
                          MT / Empty
                        </th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-slate-800 text-zinc-800 dark:text-slate-200">
                  {/* Row 1: Opening Stock */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 font-medium">
                    <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-slate-100">
                      Opening Stock
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`open-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center font-bold text-blue-700 dark:text-blue-400 border-l border-zinc-200 dark:border-slate-800">
                          {c.openingFull}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold text-zinc-600 dark:text-slate-300">
                          {c.isCylinder ? c.openingEmpty : "—"}
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 2: Truck Load Received (Filled Inward) */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 bg-emerald-50/30 dark:bg-emerald-950/15">
                    <td className="px-4 py-3 font-semibold text-emerald-800 dark:text-emerald-300">
                      <div className="flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Plant Truck Inward / Load</span>
                      </div>
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`load-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center font-bold text-emerald-700 dark:text-emerald-400 border-l border-zinc-200 dark:border-slate-800">
                          +{c.loadReceivedFull}
                        </td>
                        <td className="px-3 py-2 text-center text-zinc-400">
                          —
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 3: Deliveries / Outflow */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-orange-850 dark:text-orange-300">
                      <div className="flex items-center gap-1.5">
                        <ArrowUpRight className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                        <span>Dispatched / Delivered</span>
                      </div>
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`del-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center font-bold text-rose-600 dark:text-rose-400 border-l border-zinc-200 dark:border-slate-800">
                          -{c.deliveredQty}
                        </td>
                        <td className="px-3 py-2 text-center text-zinc-400">
                          —
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 4: New Connections & TV Out */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-purple-900 dark:text-purple-300">
                      New Connections &amp; TV Out (NC / TV)
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`nctv-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center font-bold text-purple-700 dark:text-purple-400 border-l border-zinc-200 dark:border-slate-800">
                          -{c.ncTvQty}
                        </td>
                        <td className="px-3 py-2 text-center text-zinc-400">
                          —
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 5: Empties Received */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 bg-blue-50/20 dark:bg-blue-950/15">
                    <td className="px-4 py-3 font-semibold text-blue-900 dark:text-blue-300">
                      <div className="flex items-center gap-1.5">
                        <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Empties Received / Deposited</span>
                      </div>
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`ret-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center text-zinc-400 border-l border-zinc-200 dark:border-slate-800">
                          —
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-blue-700 dark:text-blue-400">
                          {c.isCylinder ? `+${c.emptiesReceived}` : "—"}
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 5b: Empties Returned to Oil Company Plant */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 bg-amber-50/25 dark:bg-amber-950/15">
                    <td className="px-4 py-3 font-semibold text-amber-900 dark:text-amber-300">
                      <div className="flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Empties Returned to Plant</span>
                      </div>
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`plant-ret-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center text-zinc-400 border-l border-zinc-200 dark:border-slate-800">
                          —
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-amber-700 dark:text-amber-400">
                          {c.isCylinder ? `-${c.loadReceivedEmpty}` : "—"}
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 5c: Vehicle Unsold Full Returned & Customer Pending / Short Cylinders */}
                  <tr className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 bg-sky-50/25 dark:bg-sky-950/15">
                    <td className="px-4 py-3 font-semibold text-sky-900 dark:text-sky-300">
                      Vehicle Unsold Full Returned / Cust Pending Empty
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`veh-unsold-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center font-bold text-sky-700 dark:text-sky-400 border-l border-zinc-200 dark:border-slate-800">
                          {c.vehicleUnsoldReturnedToday ? `+${c.vehicleUnsoldReturnedToday}` : "0"}
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-amber-700 dark:text-amber-400">
                          {c.isCylinder ? (c.customerPendingToday ?? 0) : "—"}
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  <tr className={`hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 ${totalVehicleShortToday > 0 ? "bg-rose-50/40 dark:bg-rose-950/20" : ""}`}>
                    <td className="px-4 py-3 font-bold text-rose-900 dark:text-rose-300">
                      <div className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>Delivery Short Cylinders</span>
                      </div>
                    </td>
                    {categories.map((c) => {
                      const sh = c.shortCylindersToday ?? 0;
                      const dmg = c.damagedToday ?? 0;
                      return (
                        <Fragment key={`veh-short-${c.categoryKey}`}>
                          <td
                            colSpan={2}
                            className="px-3 py-2 text-center border-l border-zinc-200 dark:border-slate-800 font-bold"
                          >
                            {sh > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px]">
                                -{sh} Short{dmg > 0 ? ` (${dmg} Dmg)` : ""}
                              </span>
                            ) : sh < 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px]">
                                +{Math.abs(sh)} Surplus
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400 text-[11px]">
                                0 Balanced{dmg > 0 ? ` (${dmg} Dmg)` : ""}
                              </span>
                            )}
                          </td>
                        </Fragment>
                      );
                    })}
                  </tr>

                  {/* Row 6: Computer Calculated Closing Stock */}
                  <tr className="bg-zinc-100/90 dark:bg-slate-800/80 font-bold border-t-2 border-zinc-300 dark:border-slate-700">
                    <td className="px-4 py-3 font-bold text-zinc-900 dark:text-slate-100">
                      Computer Stock
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`comp-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center text-blue-900 dark:text-blue-300 border-l border-zinc-300 dark:border-slate-700 font-extrabold text-[13px]">
                          {c.closingFull}
                        </td>
                        <td className="px-3 py-2 text-center text-zinc-800 dark:text-slate-200 font-extrabold text-[13px]">
                          {c.isCylinder ? c.closingEmpty : "—"}
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 7: Physical Stock Input */}
                  <tr className="bg-amber-50/40 dark:bg-amber-950/20">
                    <td className="px-4 py-3 font-bold text-amber-900 dark:text-amber-300">
                      Physical Count
                    </td>
                    {categories.map((c) => {
                      const cur = physicalCounts[c.categoryKey] || { full: "", empty: "" };
                      return (
                        <Fragment key={`phys-${c.categoryKey}`}>
                          <td className="px-2 py-1.5 text-center border-l border-zinc-200 dark:border-slate-800">
                            <input
                              type="number"
                              min="0"
                              placeholder={String(c.closingFull)}
                              value={cur.full}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPhysicalCounts((prev) => ({
                                  ...prev,
                                  [c.categoryKey]: { ...(prev[c.categoryKey] || { empty: "" }), full: val },
                                }));
                              }}
                              className="w-16 px-1.5 py-1 text-center text-xs font-bold border border-amber-300 dark:border-amber-700/80 rounded bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            {c.isCylinder ? (
                              <input
                                type="number"
                                min="0"
                                placeholder={String(c.closingEmpty)}
                                value={cur.empty}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setPhysicalCounts((prev) => ({
                                    ...prev,
                                    [c.categoryKey]: { ...(prev[c.categoryKey] || { full: "" }), empty: val },
                                  }));
                                }}
                                className="w-16 px-1.5 py-1 text-center text-xs font-bold border border-amber-300 dark:border-amber-700/80 rounded bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                              />
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                        </Fragment>
                      );
                    })}
                  </tr>

                  {/* Row 8: Difference / Shortage */}
                  <tr className="bg-zinc-50 dark:bg-slate-900/50 font-bold border-t border-zinc-200 dark:border-slate-800">
                    <td className="px-4 py-3 font-semibold text-zinc-700 dark:text-slate-300">
                      Difference / Audit Variance
                    </td>
                    {categories.map((c) => {
                      const phys = physicalCounts[c.categoryKey];
                      const diffFull = phys?.full ? parseInt(phys.full, 10) - c.closingFull : 0;
                      const diffEmpty = c.isCylinder && phys?.empty ? parseInt(phys.empty, 10) - c.closingEmpty : 0;
                      return (
                        <Fragment key={`diff-${c.categoryKey}`}>
                          <td
                            className={`px-3 py-2 text-center border-l border-zinc-200 dark:border-slate-800 ${
                              diffFull < 0 ? "text-rose-600 dark:text-rose-400" : diffFull > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400"
                            }`}
                          >
                            {diffFull > 0 ? `+${diffFull}` : diffFull}
                          </td>
                          <td
                            className={`px-3 py-2 text-center ${
                              !c.isCylinder
                                ? "text-zinc-400"
                                : diffEmpty < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : diffEmpty > 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-zinc-400"
                            }`}
                          >
                            {!c.isCylinder ? "—" : diffEmpty > 0 ? `+${diffEmpty}` : diffEmpty}
                          </td>
                        </Fragment>
                      );
                    })}
                  </tr>

                  {/* Row 9: Minimum Stock Limit (Set by Agency Owner) */}
                  <tr className="bg-blue-50/25 dark:bg-blue-950/15 font-semibold border-t border-zinc-200 dark:border-slate-800">
                    <td className="px-4 py-2.5 text-zinc-700 dark:text-slate-300">
                      <div className="flex items-center justify-between gap-2">
                        <span>Min Stock Limit</span>
                        <span className="text-[10px] text-zinc-400 font-normal">Reorder alert</span>
                      </div>
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`min-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center border-l border-zinc-200 dark:border-slate-800 font-bold text-blue-900 dark:text-blue-300">
                          {c.minStock !== undefined && c.minStock > 0 ? c.minStock : "—"}
                        </td>
                        <td className="px-3 py-2 text-center text-zinc-400 text-[11px]">
                          —
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 10: Maximum Stock Limit (Set by Agency Owner) */}
                  <tr className="bg-blue-50/25 dark:bg-blue-950/15 font-semibold">
                    <td className="px-4 py-2.5 text-zinc-700 dark:text-slate-300">
                      <div className="flex items-center justify-between gap-2">
                        <span>Max Stock Limit</span>
                        <span className="text-[10px] text-zinc-400 font-normal">Storage limit</span>
                      </div>
                    </td>
                    {categories.map((c) => (
                      <Fragment key={`max-${c.categoryKey}`}>
                        <td className="px-3 py-2 text-center border-l border-zinc-200 dark:border-slate-800 font-bold text-blue-900 dark:text-blue-300">
                          {c.maxStock !== undefined && c.maxStock > 0 ? c.maxStock : "—"}
                        </td>
                        <td className="px-3 py-2 text-center text-zinc-400 text-[11px]">
                          —
                        </td>
                      </Fragment>
                    ))}
                  </tr>

                  {/* Row 11: Stock Health & Alert Status */}
                  <tr className="bg-zinc-50/90 dark:bg-slate-900/60 font-bold border-t border-zinc-200 dark:border-slate-800">
                    <td className="px-4 py-2.5 text-zinc-800 dark:text-slate-200">
                      <div className="flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Stock Health Status</span>
                      </div>
                    </td>
                    {categories.map((c) => {
                      const isLow = c.minStock !== undefined && c.minStock > 0 && c.closingFull < c.minStock;
                      const isOver = c.maxStock !== undefined && c.maxStock > 0 && c.closingFull > c.maxStock;
                      const hasLimits = (c.minStock && c.minStock > 0) || (c.maxStock && c.maxStock > 0);

                      return (
                        <td key={`status-${c.categoryKey}`} colSpan={2} className="px-2 py-2 text-center border-l border-zinc-200 dark:border-slate-800">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 shadow-2xs">
                              <AlertTriangle className="w-3 h-3 text-rose-600" />
                              LOW
                            </span>
                          ) : isOver ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shadow-2xs">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              OVER
                            </span>
                          ) : hasLimits ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-2xs">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              OPTIMAL
                            </span>
                          ) : (
                            <span className="text-zinc-400 text-[11px]">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: STAFF EMPTY & SHORT CYLINDER TALLY LEDGER */}
      {!noTabsPermitted && effectiveTab === "staff" && (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden space-y-4">
          <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
                Staff Empty &amp; Short Cylinder Tally Ledger
              </h3>
              <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
                Synced with Trips, Customer Deliveries &amp; Cylinder Closing: Short = Loaded − (Unsold Full + Empty Ret + Customer Pending + Damaged).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`${rolePrefix}/cylinder-closing?date=${encodeURIComponent(selectedDate)}`}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Manage Cylinder Closing
              </Link>
              <Link
                href={`${rolePrefix}/daily-sheet?date=${encodeURIComponent(selectedDate)}`}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 text-zinc-800 dark:text-slate-200 text-xs font-bold"
              >
                Manage Daily Sheet
              </Link>
            </div>
          </div>

          <div className="p-3.5 sm:p-4">
            {staffBalances.length === 0 ? (
              <div className="py-12 text-center text-zinc-400 border border-dashed border-zinc-200 dark:border-slate-800 rounded-xl bg-zinc-50 dark:bg-slate-900/40">
                <User className="w-8 h-8 mx-auto mb-2 opacity-40 text-zinc-400" />
                <p className="text-xs font-bold text-zinc-700 dark:text-slate-300">No staff deliveries logged for {selectedDate}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Deliveries made via mobile field app or office entries will automatically reflect here.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Vertical Cards (< 768px) */}
                <div className="block md:hidden space-y-3">
                  {staffBalances.map((sb) => {
                    const shortVal = sb.shortCylindersToday ?? 0;
                    return (
                      <div
                        key={`mob-sb-${sb.staffId}`}
                        className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                          shortVal > 0
                            ? "border-rose-300 dark:border-rose-800/60 bg-rose-50/30 dark:bg-rose-950/20"
                            : "border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-zinc-900 dark:text-slate-100 text-sm">{sb.staffName}</p>
                            {sb.closingStatus && (
                              <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                                Closing: {sb.closingStatus.replace(/_/g, " ")}
                              </span>
                            )}
                          </div>
                          {shortVal > 0 ? (
                            <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-extrabold text-[11px]">
                              -{shortVal} Short
                            </span>
                          ) : shortVal < 0 ? (
                            <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[11px]">
                              +{Math.abs(shortVal)} Surplus
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                              Balanced
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center bg-zinc-50 dark:bg-slate-900 rounded-lg p-2">
                          <div><span className="block text-[10px] text-zinc-400">Issued</span><strong className="text-blue-700 dark:text-blue-400">{sb.cylindersIssuedToday}</strong></div>
                          <div><span className="block text-[10px] text-zinc-400">Delivered</span><strong className="text-emerald-700 dark:text-emerald-400">{sb.cylindersDeliveredToday}</strong></div>
                          <div><span className="block text-[10px] text-zinc-400">Unsold Full</span><strong className="text-sky-700 dark:text-sky-400">{sb.fullReturnedToday ?? 0}</strong></div>
                          <div><span className="block text-[10px] text-zinc-400">Empties Ret</span><strong className="text-purple-700 dark:text-purple-400">{sb.emptiesReturnedToday}</strong></div>
                          <div><span className="block text-[10px] text-zinc-400">Cust Pending</span><strong className="text-amber-700 dark:text-amber-400">{sb.customerPendingToday ?? 0}</strong></div>
                          <div><span className="block text-[10px] text-zinc-400">Short</span><strong className={shortVal > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}>{shortVal}</strong></div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto touch-scroll-x">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-100 dark:bg-slate-800/80 text-zinc-600 dark:text-slate-300 font-bold uppercase tracking-wider text-[11px]">
                        <th className="px-4 py-3 whitespace-nowrap">Staff Name</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Loaded</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Delivered</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Unsold Full</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Empties Ret</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Cust Pending</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Short Cylinders</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Status &amp; Sheet</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {staffBalances.map((sb) => {
                        const shortVal = sb.shortCylindersToday ?? 0;
                        const prodEntries = Object.entries(sb.breakdownByProduct || {});
                        return (
                          <tr
                            key={sb.staffId}
                            className={`hover:bg-zinc-50 font-medium ${shortVal > 0 ? "bg-rose-50/30" : ""}`}
                          >
                            <td className="px-4 py-3">
                              <div className="font-bold text-zinc-900">{sb.staffName}</div>
                              {prodEntries.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {prodEntries.map(([pName, pv]) => (
                                    <span
                                      key={pName}
                                      className={`text-[10px] px-1.5 py-0.5 rounded border ${
                                        pv.short > 0
                                          ? "bg-rose-50 text-rose-700 border-rose-200 font-bold"
                                          : "bg-zinc-100 text-zinc-600 border-zinc-200"
                                      }`}
                                    >
                                      {pName}: L:{pv.issued} D:{pv.delivered} E:{pv.returned}
                                      {pv.short > 0 ? ` (Short ${pv.short})` : ""}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3 text-center font-semibold text-blue-700">
                              {sb.cylindersIssuedToday}
                            </td>
                            <td className="px-3 py-3 text-center font-bold text-emerald-700">
                              {sb.cylindersDeliveredToday}
                            </td>
                            <td className="px-3 py-3 text-center font-bold text-sky-700">
                              {sb.fullReturnedToday ?? 0}
                            </td>
                            <td className="px-3 py-3 text-center font-bold text-purple-800">
                              {sb.emptiesReturnedToday}
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                                  (sb.customerPendingToday ?? 0) > 0
                                    ? "bg-amber-100 text-amber-800"
                                    : "text-zinc-400"
                                }`}
                              >
                                {sb.customerPendingToday ?? 0}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span
                                className={`px-2.5 py-1 rounded-full font-extrabold text-xs ${
                                  shortVal > 0
                                    ? "bg-rose-100 text-rose-800 border border-rose-200"
                                    : shortVal < 0
                                    ? "bg-indigo-100 text-indigo-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {shortVal > 0 ? `-${shortVal} Short` : shortVal < 0 ? `+${Math.abs(shortVal)}` : 0}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <div className="flex flex-col items-center gap-1">
                                {shortVal > 0 ? (
                                  <span className="text-[11px] text-rose-600 font-bold flex items-center justify-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5" /> {shortVal} Short
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-emerald-600 font-semibold flex items-center justify-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Reconciled
                                  </span>
                                )}
                                <Link
                                  href={`${rolePrefix}/cylinder-closing?date=${encodeURIComponent(selectedDate)}`}
                                  className="text-[10px] font-bold text-indigo-600 hover:underline"
                                >
                                  {sb.closingStatus
                                    ? sb.closingStatus.replace(/_/g, " ")
                                    : "Open Closing Sheet"}
                                </Link>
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
        </div>
      )}

      {/* TAB 3: CASH DENOMINATIONS & GODOWN EXPENSES */}
      {!noTabsPermitted && effectiveTab === "cash" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* Left: Cash Notes Denomination Calculator */}
          <div className="bg-white dark:bg-[#0F172A] p-4 sm:p-5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
                  Cash Denominations Tally
                </h3>
                <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">Count of currency notes collected at closing</p>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap shrink-0">
                Total: {formatCurrency(cashTotal)}
              </span>
            </div>

            <div className="border border-zinc-200 dark:border-slate-800 rounded-xl overflow-x-auto touch-scroll-x">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 dark:bg-slate-800/80 border-b border-zinc-200 dark:border-slate-700 text-zinc-500 dark:text-slate-400">
                    <th className="py-2 px-3 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Denomination</th>
                    <th className="py-2 px-3 text-[10px] font-bold uppercase tracking-wider text-center whitespace-nowrap">Count</th>
                    <th className="py-2 px-3 text-[10px] font-bold uppercase tracking-wider text-right whitespace-nowrap">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                  {[
                    { label: "₹2,000 Notes", key: "n2000", multiplier: 2000 },
                    { label: "₹500 Notes", key: "n500", multiplier: 500 },
                    { label: "₹200 Notes", key: "n200", multiplier: 200 },
                    { label: "₹100 Notes", key: "n100", multiplier: 100 },
                    { label: "₹50 Notes", key: "n50", multiplier: 50 },
                    { label: "₹20 Notes", key: "n20", multiplier: 20 },
                    { label: "₹10 Notes", key: "n10", multiplier: 10 },
                    { label: "Coins", key: "coins", multiplier: 1 },
                  ].map((note) => {
                    const count = cashNotes[note.key] || 0;
                    const lineTotal = count * note.multiplier;
                    return (
                      <tr key={note.key} className={count > 0 ? "bg-emerald-50/30 dark:bg-emerald-950/15" : ""}>
                        <td className="py-2 px-3 font-semibold text-zinc-700 dark:text-slate-200 whitespace-nowrap">{note.label}</td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            min="0"
                            value={count === 0 ? "" : count}
                            placeholder="0"
                            onChange={(e) => {
                              const val = parseInt(e.target.value || "0", 10);
                              setCashNotes((prev) => ({ ...prev, [note.key]: Math.max(0, val) }));
                            }}
                            className="w-20 sm:w-24 text-center font-bold px-2 py-1 border border-zinc-200 dark:border-slate-700 rounded-lg text-xs bg-zinc-50 dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-zinc-900 dark:text-slate-100 text-right whitespace-nowrap">
                          {formatCurrency(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="font-bold text-sm text-zinc-900 dark:text-slate-100">Grand Total Cash:</span>
              <span className="font-extrabold text-base text-emerald-700 dark:text-emerald-400 font-mono whitespace-nowrap">
                {formatCurrency(cashTotal)}
              </span>
            </div>
          </div>

          {/* Right: Daily Godown & Loading Expenses */}
          <div className="bg-white dark:bg-[#0F172A] p-4 sm:p-5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-orange-600 shrink-0" />
                  Daily Godown &amp; Field Expenses
                </h3>
                <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">Loading/unloading labour, local tempo fuel, and daily site costs.</p>
              </div>
            </div>

            {expenses.length === 0 ? (
              <div className="py-12 text-center text-zinc-400 border border-dashed border-zinc-200 dark:border-slate-800 rounded-xl bg-zinc-50 dark:bg-slate-900/40">
                <Receipt className="w-8 h-8 mx-auto mb-2 opacity-40 text-zinc-400" />
                <p className="text-xs font-bold text-zinc-700 dark:text-slate-300">No field expenses recorded for {selectedDate}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Logged expenses under Finance ➔ Expenses will display here automatically.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-slate-800 text-xs">
                {expenses.map((exp) => (
                  <div key={exp.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-zinc-900 dark:text-slate-100">{exp.description}</p>
                      <span className="text-[10px] text-zinc-400 font-medium">
                        Category: {exp.category} · Logged by: {exp.addedByName}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">
                      -{formatCurrency(exp.amount)}
                    </span>
                  </div>
                ))}
                <div className="pt-3 flex items-center justify-between font-bold text-zinc-900 dark:text-slate-100">
                  <span>Total Day Expenses:</span>
                  <span className="text-rose-700 dark:text-rose-400 font-mono text-sm whitespace-nowrap">
                    {formatCurrency(expenses.reduce((s, e) => s + e.amount, 0))}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: DELIVERY BOY CASH & UDHARI RECONCILIATION */}
      {!noTabsPermitted && effectiveTab === "delivery_udhari" && (
        <div className="space-y-4 sm:space-y-5">
          {/* KPI Header Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-rose-500 flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold shrink-0">
                <TrendingDown className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Today&apos;s Cash Shortage</p>
                <p className="font-mono tabular-nums text-lg font-bold text-rose-600 dark:text-rose-400">{formatCurrency(totalShortageToday)}</p>
                <p className="text-[10px] text-slate-400">Total cash shortage</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-amber-500 flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold shrink-0">
                <Receipt className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Added to Delivery Udhari</p>
                <p className="font-mono tabular-nums text-lg font-bold text-amber-600 dark:text-amber-400">{formatCurrency(totalUdhariBooked)}</p>
                <p className="text-[10px] text-slate-400">Booked to udhari ledger</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-violet-500 flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-purple-50 dark:bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold shrink-0">
                <User className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Staff Udhari Balance</p>
                <p className="font-mono tabular-nums text-lg font-bold text-purple-700 dark:text-purple-400">{formatCurrency(totalOutstandingUdhariSum)}</p>
                <p className="text-[10px] text-slate-400">Total outstanding udhari</p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-blue-600 flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold shrink-0">
                <CheckCircle2 className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Active Closings</p>
                <p className="font-mono tabular-nums text-lg font-bold text-blue-700 dark:text-blue-400">
                  {deliveryBoyUdhariList.filter((d) => d.submissionStatus === "APPROVED").length} / {deliveryBoyUdhariList.length}
                </p>
                <p className="text-[10px] text-slate-400">Approved by Admin</p>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3.5 sm:p-4 bg-zinc-50 dark:bg-slate-900/50 border-b border-zinc-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-slate-100">
                  Delivery Boy Cash Reconciliation &amp; Udhari Register
                </h3>
                <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
                  Tracks actual cash submitted to manager, automatically transfers shortages into delivery boy udhari, and records manager &amp; admin verification.
                </p>
              </div>
            </div>

            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-zinc-200 dark:divide-slate-800">
              {deliveryBoyUdhariList.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-zinc-400">
                  No delivery boy closings submitted for this date yet.
                </div>
              ) : deliveryBoyUdhariList.map((row) => (
                <div key={`mob-dbu-${row.id}`} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-zinc-900 dark:text-slate-100 text-sm">{row.deliveryBoyName}</p>
                      {row.deliveryBoyPhone && <p className="text-[11px] text-zinc-400">{row.deliveryBoyPhone}</p>}
                    </div>
                    {row.shortageAmount > 0 ? (
                      <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-lg shrink-0">-{formatCurrency(row.shortageAmount)}</span>
                    ) : row.excessAmount > 0 ? (
                      <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg shrink-0">+{formatCurrency(row.excessAmount)}</span>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-600 shrink-0">Balanced</span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 bg-zinc-50/70 dark:bg-slate-900/50 rounded-xl p-2">
                    <div><p className="text-[10px] text-zinc-400">Del / Ret</p><p className="font-bold text-blue-600 dark:text-blue-400">{row.totalDelivered} / {row.returnedQty}</p></div>
                    <div><p className="text-[10px] text-zinc-400">Expected</p><p className="font-bold">{formatCurrency(row.expectedCash)}</p></div>
                    <div><p className="text-[10px] text-zinc-400">Given</p><p className="font-black text-blue-700 dark:text-blue-400">{formatCurrency(row.actualCashGiven)}</p></div>
                    <div><p className="text-[10px] text-zinc-400">Online</p><p className="font-semibold text-purple-700 dark:text-purple-400">{formatCurrency(row.onlineAmount)}</p></div>
                    <div><p className="text-[10px] text-zinc-400">Cust Udhari</p><p className="font-semibold text-amber-700 dark:text-amber-400">{formatCurrency(row.customerUdhari)}</p></div>
                    <div><p className="text-[10px] text-zinc-400">Staff Udhari</p><p className="font-bold text-purple-700 dark:text-purple-400">{formatCurrency(row.totalOutstandingUdhari)}</p></div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {row.shortageAmount > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                        <Receipt className="w-3 h-3 text-amber-600" />
                        Added to Udhari ({formatCurrency(row.shortageAmount)})
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-400">No shortage transferred</span>
                    )}
                    {row.submissionStatus === "APPROVED" ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        ✓ Confirmed by Admin
                      </span>
                    ) : row.submissionStatus === "VERIFIED_BY_MANAGER" ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                        2/3 Manager Verified
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                        1/3 Submitted by Boy
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto touch-scroll-x">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-600 font-bold uppercase text-[10px] tracking-wider">
                    <th className="px-4 py-3">Delivery Boy</th>
                    <th className="px-4 py-3 text-center">Delivered / Empties</th>
                    <th className="px-4 py-3 text-right">Online / Cust. Udhari</th>
                    <th className="px-4 py-3 text-right">Expected Cash</th>
                    <th className="px-4 py-3 text-right font-black text-blue-700">Actual Cash Given</th>
                    <th className="px-4 py-3 text-right">Cash Shortage</th>
                    <th className="px-4 py-3 text-center">Shortage to Udhari</th>
                    <th className="px-4 py-3 text-right">Outstanding Udhari</th>
                    <th className="px-4 py-3 text-center">Verification Flow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {deliveryBoyUdhariList.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-zinc-400">
                        No delivery boy closings submitted for this date yet.
                      </td>
                    </tr>
                  ) : (
                    deliveryBoyUdhariList.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/60 transition">
                        <td className="px-4 py-3 font-semibold text-zinc-800">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold text-[10px] flex items-center justify-center">
                              {row.deliveryBoyName.charAt(0)}
                            </div>
                            <div>
                              <span>{row.deliveryBoyName}</span>
                              {row.deliveryBoyPhone && (
                                <span className="block text-[10px] text-zinc-400 font-normal">{row.deliveryBoyPhone}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="font-bold text-blue-600">{row.totalDelivered}</span>
                          <span className="text-zinc-400"> / </span>
                          <span className="font-bold text-emerald-600">{row.returnedQty}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-zinc-500">
                          <div>Online: <span className="font-semibold text-purple-700">{formatCurrency(row.onlineAmount)}</span></div>
                          <div>Cust Udhari: <span className="font-semibold text-amber-700">{formatCurrency(row.customerUdhari)}</span></div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-zinc-700">
                          {formatCurrency(row.expectedCash)}
                        </td>
                        <td className="px-4 py-3 text-right font-black text-blue-700">
                          {formatCurrency(row.actualCashGiven)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {row.shortageAmount > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                              -{formatCurrency(row.shortageAmount)}
                            </span>
                          ) : row.excessAmount > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                              +{formatCurrency(row.excessAmount)}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-600">Balanced</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.shortageAmount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                              <Receipt className="w-3 h-3 text-amber-600" />
                              Added to Udhari ({formatCurrency(row.shortageAmount)})
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-400 font-medium">None</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-purple-700">
                          {formatCurrency(row.totalOutstandingUdhari)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            {row.submissionStatus === "APPROVED" ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                ✓ Confirmed by Admin
                              </span>
                            ) : row.submissionStatus === "VERIFIED_BY_MANAGER" ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                                2/3 Manager Verified
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                1/3 Submitted by Boy
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PER-PRODUCT MOVEMENT HISTORY AUDIT */}
      {!noTabsPermitted && effectiveTab === "product_history" && (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden space-y-4 sm:space-y-5 p-3.5 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-zinc-100 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
                <History className="w-4 h-4 text-blue-600 shrink-0" />
                Per-Product Movement Ledger
              </h3>
              <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
                Inspect every addition (+) and deduction (-) for any cylinder or accessory product.
              </p>
            </div>

            {/* Product dropdown selector */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label className="text-xs font-bold text-zinc-600 dark:text-slate-300 whitespace-nowrap">Select Product:</label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full sm:w-64 text-xs font-semibold px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.isCylinder ? "Cylinder" : "Accessory"})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Product Stats Summary Pills */}
          {productStats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/50 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-300 block">Filled Loaded In</span>
                <span className="text-base font-extrabold text-blue-900 dark:text-blue-200">+{productStats.totalLoadedIn}</span>
              </div>
              <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300 block">Delivered / Sold</span>
                <span className="text-base font-extrabold text-emerald-900 dark:text-emerald-200">-{productStats.totalDelivered}</span>
              </div>
              <div className="p-3 bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/50 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-purple-700 dark:text-purple-300 block">Counter OTC Sales</span>
                <span className="text-base font-extrabold text-purple-900 dark:text-purple-200">-{productStats.totalOfficeSales}</span>
              </div>
              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300 block">Empties Returned</span>
                <span className="text-base font-extrabold text-amber-900 dark:text-amber-200">+{productStats.totalReturnedEmpties}</span>
              </div>
              <div className="p-3 bg-zinc-100 dark:bg-slate-800/80 border border-zinc-200 dark:border-slate-700 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-zinc-600 dark:text-slate-400 block">Filled Balance</span>
                <span className="text-base font-extrabold text-zinc-900 dark:text-slate-100">{productStats.currentNetBalance}</span>
              </div>
              <div className="p-3 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 block">Empty Balance</span>
                <span className="text-base font-extrabold text-slate-900 dark:text-slate-100">{productStats.currentEmptyBalance ?? 0}</span>
              </div>
            </div>
          )}

          {/* Search bar inside history */}
          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Search movement type, customer, or note..."
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100"
            />
          </div>

          {/* Chronological Movement Trail Table */}
          <div className="overflow-x-auto touch-scroll-x border border-zinc-200 dark:border-slate-800 rounded-xl">
            {historyLoading ? (
              <div className="py-12 text-center text-xs text-zinc-400">Loading product movement history...</div>
            ) : filteredEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-400">No stock movements found for this item.</div>
            ) : (
              <table className="w-full min-w-[600px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-100 dark:bg-slate-800/80 text-zinc-600 dark:text-slate-300 font-bold uppercase tracking-wider text-[11px]">
                    <th className="px-4 py-2.5 whitespace-nowrap">Date &amp; Time</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Movement Type</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Party / Route / Staff</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Change Qty</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Reference / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-slate-800">
                  {filteredEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-zinc-50 dark:hover:bg-slate-800/40 font-medium">
                      <td className="px-4 py-2.5 text-zinc-500 dark:text-slate-400 whitespace-nowrap font-mono text-[11px]">
                        {new Date(ev.timestamp).toLocaleDateString()} {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                              ev.quantityChange > 0
                                ? "bg-emerald-100 text-emerald-800"
                                : ev.quantityChange < 0
                                ? "bg-rose-100 text-rose-800"
                                : "bg-zinc-200 text-zinc-800"
                            }`}
                          >
                            {ev.typeLabel}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              ev.stockCondition === "EMPTY"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {ev.stockCondition}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-bold text-zinc-800 dark:text-slate-100 whitespace-nowrap">{ev.sourceOrParty}</td>
                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`font-mono font-bold text-xs ${
                            ev.quantityChange > 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : ev.quantityChange < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-zinc-500"
                          }`}
                        >
                          {ev.quantityChange > 0 ? `+${ev.quantityChange}` : ev.quantityChange}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-500 dark:text-slate-400 text-[11px]">{ev.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Stock Limits Configuration Modal (Agency Owner / Manager) */}
      {isLimitsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0F172A] w-full max-w-2xl rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-zinc-50 dark:bg-slate-900/60 border-b border-zinc-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Sliders className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-zinc-900 dark:text-slate-100">
                    Set Agency Stock Limits
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-slate-400">
                    Agency Owner control: define Minimum safety stock and Maximum godown limit for each cylinder.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLimitsModalOpen(false)}
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-800 flex items-center justify-center font-bold text-sm transition cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 max-h-[70vh] overflow-y-auto space-y-4">
              <div className="p-3 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 rounded-xl text-blue-900 dark:text-blue-200 text-xs flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Owner Policy Enforcement</p>
                  <p className="text-[11px] text-blue-700 dark:text-blue-300 mt-0.5">
                    <strong>Minimum Limit</strong> triggers low-stock alerts when stock drops below safety margins.
                    <strong> Maximum Limit</strong> prevents over-ordering and godown congestion.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {categories.map((c) => {
                  const currentLim = limitsForm[c.categoryKey] || { minStock: 0, maxStock: 0 };
                  const minVal = Number(currentLim.minStock) || 0;
                  const maxVal = Number(currentLim.maxStock) || 0;
                  const isLow = minVal > 0 && c.closingFull < minVal;
                  const isOver = maxVal > 0 && c.closingFull > maxVal;

                  return (
                    <div
                      key={`modal-${c.categoryKey}`}
                      className="p-3.5 bg-white dark:bg-slate-900/50 border border-zinc-200 dark:border-slate-800 rounded-xl hover:border-zinc-300 transition-all shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold text-zinc-900 dark:text-slate-100">{c.label}</h4>
                          <span className="text-[11px] text-zinc-500 dark:text-slate-400">
                            Current Full Closing Stock: <strong className="text-zinc-800 dark:text-slate-200">{c.closingFull}</strong>
                          </span>
                        </div>
                        {isLow ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            Low Stock Risk
                          </span>
                        ) : isOver ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            Overstock Warning
                          </span>
                        ) : minVal > 0 || maxVal > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            ✓ Within Normal Range
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-300 mb-1">
                            Minimum Stock Limit
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              value={currentLim.minStock}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setLimitsForm((prev) => ({
                                  ...prev,
                                  [c.categoryKey]: { ...(prev[c.categoryKey] || { maxStock: 0 }), minStock: val },
                                }));
                              }}
                              className="w-full px-3 pr-16 py-1.5 text-xs font-bold border border-zinc-300 dark:border-slate-700 rounded-lg bg-zinc-50 dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder="e.g. 100"
                            />
                            <span className="absolute right-2.5 top-1.5 text-[10px] text-zinc-400 font-medium">cylinders</span>
                          </div>
                          <span className="text-[10px] text-zinc-400 mt-0.5 block">Alerts if stock drops below this</span>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-300 mb-1">
                            Maximum Stock Limit
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              value={currentLim.maxStock}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setLimitsForm((prev) => ({
                                  ...prev,
                                  [c.categoryKey]: { ...(prev[c.categoryKey] || { minStock: 0 }), maxStock: val },
                                }));
                              }}
                              className="w-full px-3 pr-16 py-1.5 text-xs font-bold border border-zinc-300 dark:border-slate-700 rounded-lg bg-zinc-50 dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder="e.g. 600"
                            />
                            <span className="absolute right-2.5 top-1.5 text-[10px] text-zinc-400 font-medium">cylinders</span>
                          </div>
                          <span className="text-[10px] text-zinc-400 mt-0.5 block">Alerts if storage exceeds this</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-zinc-50 dark:bg-slate-900/60 border-t border-zinc-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsLimitsModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveStockLimits}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {isPending ? "Saving Limits..." : "Save Stock Limits"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
