"use client";

import { useState, useTransition, useEffect } from "react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Calendar,
  Wallet,
  Car,
  Package,
  ArrowRight,
  Plus,
  Edit,
  Trash2,
  AlertTriangle,
  FileText,
  User,
  ExternalLink,
  ChevronRight,
  PieChart,
  RefreshCw,
  Banknote,
  Download,
} from "lucide-react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart as RechartsPieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { toast } from "sonner";
import { getFinancialSummary, getExpenseBreakdown, updateAsset, generateAssetsReport, getAssetsExcelSpec } from "@/app/actions/assets";
import { ExportActions } from "@/components/ui/ExportActions";
import { exportSheetsToExcel } from "@/lib/download-client";
import { openPdfBase64Preview } from "@/lib/export-preview-bridge";
import { createCompanyPayment, getCompanyPayments } from "@/app/actions/company-payments";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

interface FinancialSummaryData {
  domesticRevenue: number;
  commercialRevenue: number;
  officeRevenue: number;
  totalRevenue: number;
  totalCOGS: number;
  grossProfit: number;
  operationalExpenses: number;
  payrollExpenses: number;
  totalOpEx: number;
  netProfit: number;
  totalReceivables: number;
  cashOnHand: number;
  physicalAssetsValue: number;
  stockValuation: number;
}

interface AssetsManagementClientProps {
  initialSummary: FinancialSummaryData;
  initialTrend: Array<{
    month: string;
    label: string;
    domestic: number;
    commercial: number;
    office: number;
    cogs: number;
    revenue: number;
    netProfit: number;
  }>;
  initialExpenses: Array<{ name: string; value: number }>;
  initialAssets: Array<{
    id: string;
    assetType: "VEHICLE" | "AGENCY";
    name: string;
    registrationDate: string | Date;
    lastRenewalDate: string | Date | null;
    nextRenewalDate: string | Date | null;
    price: number;
    comment: string | null;
    isActive: boolean;
    daysLeft: number | null;
    renewalStatus: "normal" | "warning" | "critical";
  }>;
  initialInventory: Array<{
    id: string;
    name: string;
    closingStock: number;
    unitCost: number;
    saleRate: number;
    stockValue: number;
    potentialRevenue: number;
  }>;
  initialTotalInventoryValue: number;
  initialPayroll: {
    totalSalaryObligation: number;
    paidThisMonth: number;
    outstandingAdvances: number;
  };
  initialDebtors: Array<{
    id: string;
    name: string;
    phone: string;
    type: string;
    balance: number;
  }>;
  recentPayments: Array<{
    id: string;
    date: string | Date;
    amount: number;
    paymentMode: string;
    referenceNo: string | null;
    invoiceNo: string | null;
    qtyCylinders: number | null;
    oilCompany: string | null;
    description: string | null;
    product: { name: string } | null;
    addedBy: { name: string };
  }>;
  products: { id: string; name: string }[];
  canEdit: boolean;
  defaultFrom: string;
  defaultTo: string;
}

const COLORS = ["#2563EB", "#16A34A", "#D97706", "#7C3AED", "#EC4899", "#0891B2", "#EA580C", "#14B8A6"];

export function AssetsManagementClient({
  initialSummary,
  initialTrend,
  initialExpenses,
  initialAssets,
  initialInventory,
  initialTotalInventoryValue,
  initialPayroll,
  initialDebtors,
  recentPayments,
  products,
  canEdit,
  defaultFrom,
  defaultTo,
}: AssetsManagementClientProps) {
  const [summary, setSummary] = useState<FinancialSummaryData>(initialSummary);
  const [trend, setTrend] = useState(initialTrend);
  const [expensesBreakdown, setExpensesBreakdown] = useState(initialExpenses);
  const [assets, setAssets] = useState(initialAssets);
  const [inventory, setInventory] = useState(initialInventory);
  const [totalInventoryValue, setTotalInventoryValue] = useState(initialTotalInventoryValue);
  const [payroll, setPayroll] = useState(initialPayroll);
  const [debtors, setDebtors] = useState(initialDebtors);
  const [payments, setPayments] = useState(recentPayments);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Tabs state
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "expenses" | "physical" | "stock">("overview");
  const { filterTabs, resolveActive, noTabsPermitted } = useTabAccess("assets");
  const ASSET_TABS = ["overview", "payments", "expenses", "physical", "stock"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, ASSET_TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);

  // Date Range state
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);

  const [isPending, startTransition] = useTransition();
  const [isExporting, startExportTransition] = useTransition();

  // Synchronize state with URL search params on mount or change
  useEffect(() => {
    const urlFrom = searchParams.get("from");
    const urlTo = searchParams.get("to");
    if (urlFrom) setFrom(urlFrom);
    if (urlTo) setTo(urlTo);
  }, [searchParams]);

  // Company Payment Modal State
  const [quickPayModal, setQuickPayModal] = useState(false);
  const [error, setError] = useState("");
  const [payForm, setPayForm] = useState({
    date: new Date().toISOString().split("T")[0],
    amount: "",
    paymentMode: "NEFT",
    referenceNo: "",
    invoiceNo: "",
    productId: "NONE",
    qtyCylinders: "",
    oilCompany: "HP Gas",
    description: "",
  });

  // Edit Physical Asset Modal State
  const [editAssetModal, setEditAssetModal] = useState(false);
  const [activeAsset, setActiveAsset] = useState<any>(null);
  const [assetForm, setAssetForm] = useState({
    nextRenewalDate: "",
    price: "",
    comment: "",
  });

  async function handleDateFilter(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const summaryRes = await getFinancialSummary(from, to);
      const expenseRes = await getExpenseBreakdown(from, to);
      if (summaryRes.summary) {
        setSummary(summaryRes.summary);
      }
      if (expenseRes.data) {
        setExpensesBreakdown(expenseRes.data);
      }
      // Update URL search parameters
      const params = new URLSearchParams(searchParams.toString());
      params.set("from", from);
      params.set("to", to);
      router.push(`${pathname}?${params.toString()}`);
      toast.success("Financial filters applied successfully");
    });
  }

  async function handleExportPDF() {
    const result = await generateAssetsReport(from, to);
    if ("error" in result) {
      throw new Error(result.error || "Export failed");
    }
    openPdfBase64Preview({
      filename: result.filename,
      title: `Assets & Finance Report (${from} to ${to})`,
      base64: result.base64,
    });
  }

  async function handleExportExcel() {
    const spec = await getAssetsExcelSpec(from, to);
    if ("error" in spec) {
      throw new Error(spec.error || "Excel preview failed");
    }
    await exportSheetsToExcel(spec.filename, spec.sheets);
  }

  async function handleQuickPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payForm.date) { setError("Date is required"); return; }
    if (!payForm.amount || Number(payForm.amount) <= 0) { setError("Valid amount is required"); return; }

    const fd = new FormData();
    Object.entries(payForm).forEach(([k, v]) => fd.append(k, v));

    startTransition(async () => {
      const result = await createCompanyPayment(fd);
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success("Company payment recorded");
      setQuickPayModal(false);
      
      // Refresh current summary and payments lists
      const [summaryRes, paymentsRes] = await Promise.all([
        getFinancialSummary(from, to),
        getCompanyPayments(),
      ]);
      if (summaryRes.summary) setSummary(summaryRes.summary);
      if (paymentsRes.payments) setPayments(paymentsRes.payments.slice(0, 5) as any);
    });
  }

  async function handleAssetUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAsset) return;

    startTransition(async () => {
      const result = await updateAsset(activeAsset.id, {
        nextRenewalDate: assetForm.nextRenewalDate ? new Date(assetForm.nextRenewalDate) : null,
        price: Number(assetForm.price) || 0,
        comment: assetForm.comment || null,
      });

      if (result.error) {
        toast.error(result.error);
        return;
      }

      toast.success("Asset details updated");
      setEditAssetModal(false);
      
      // Update local state
      setAssets((prev) =>
        prev.map((a) =>
          a.id === activeAsset.id
            ? {
                ...a,
                nextRenewalDate: assetForm.nextRenewalDate ? new Date(assetForm.nextRenewalDate) : null,
                price: Number(assetForm.price) || 0,
                comment: assetForm.comment || null,
              }
            : a
        )
      );
    });
  }

  function openEditAssetModal(asset: any) {
    setActiveAsset(asset);
    setAssetForm({
      nextRenewalDate: asset.nextRenewalDate ? new Date(asset.nextRenewalDate).toISOString().split("T")[0] : "",
      price: asset.price.toString(),
      comment: asset.comment || "",
    });
    setEditAssetModal(true);
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Date controls and presets */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
        <form onSubmit={handleDateFilter} className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">From Date</label>
              <CalendarPicker
                value={from}
                onChange={setFrom}
                className="w-40"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">To Date</label>
              <CalendarPicker
                value={to}
                onChange={setTo}
                minDate={from || undefined}
                className="w-40"
              />
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md self-end h-[34px] flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isPending ? "animate-spin" : ""}`} />
              Apply Range
            </button>
          </div>

          <div className="flex items-center gap-2 self-end md:self-auto flex-wrap">
            <ExportActions
              onExportPDF={handleExportPDF}
              onExportExcel={handleExportExcel}
            />
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setPayForm({
                    date: new Date().toISOString().split("T")[0],
                    amount: "",
                    paymentMode: "NEFT",
                    referenceNo: "",
                    invoiceNo: "",
                    productId: "NONE",
                    qtyCylinders: "",
                    oilCompany: "HP Gas",
                    description: "",
                  });
                  setQuickPayModal(true);
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white py-2 px-3.5 text-xs flex items-center gap-1.5 rounded-md font-semibold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Record Company Payment
              </button>
            )}
          </div>
        </form>
      </div>

      {isPending ? (
        <div className="space-y-5">
          {/* Skeleton KPI summaries row — 8 cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 animate-pulse space-y-3">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded"></div>
                <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded"></div>
                <div className="h-2 w-20 bg-slate-200 dark:bg-slate-700 rounded"></div>
              </div>
            ))}
          </div>

          {/* Skeleton Tabs list */}
          <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex-1 py-4 bg-white dark:bg-slate-900 rounded-md opacity-60"></div>
            ))}
          </div>

          {/* Skeleton Tab content */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 animate-pulse space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded"></div>
              <div className="h-3 w-16 bg-slate-200 dark:bg-slate-700 rounded"></div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-4">
                <div className="h-4 w-full bg-slate-200 dark:bg-slate-700 rounded"></div>
                <div className="h-3 w-5/6 bg-slate-200 dark:bg-slate-700 rounded"></div>
                <div className="h-3 w-4/5 bg-slate-200 dark:bg-slate-700 rounded"></div>
                <div className="h-3 w-full bg-slate-200 dark:bg-slate-700 rounded"></div>
              </div>
              <div className="lg:col-span-2 h-64 bg-slate-100 dark:bg-slate-800 rounded-lg"></div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* KPI summaries row — 8 cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-blue-600 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Total Revenue</p>
          <p className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">{formatCurrency(summary.totalRevenue)}</p>
          <div className="flex items-center gap-1 mt-1 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium">
            <TrendingUp className="w-3 h-3" />
            <span>Sales Inflow</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-rose-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Company Paid (COGS)</p>
          <p className="font-mono tabular-nums text-base font-bold text-rose-600 dark:text-rose-400">{formatCurrency(summary.totalCOGS)}</p>
          <div className="flex items-center gap-1 mt-1 text-slate-500 dark:text-slate-400 text-[10px] font-medium">
            <Package className="w-3 h-3" />
            <span>Stock purchase</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-emerald-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Gross Profit</p>
          <p className={`font-mono tabular-nums text-base font-bold ${summary.grossProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{formatCurrency(summary.grossProfit)}</p>
          <div className={`flex items-center gap-1 mt-1 text-[10px] font-medium ${summary.grossProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
            {summary.grossProfit >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            <span>Rev − COGS</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-slate-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Operating Expenses</p>
          <p className="font-mono tabular-nums text-base font-bold text-slate-800 dark:text-slate-200">{formatCurrency(summary.totalOpEx)}</p>
          <div className="flex items-center gap-1 mt-1 text-slate-500 dark:text-slate-400 text-[10px] font-medium">
            <Wallet className="w-3 h-3" />
            <span>OpEx + Payroll</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-teal-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Net Profit</p>
          <p className={`font-mono tabular-nums text-base font-bold ${summary.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
            {formatCurrency(summary.netProfit)}
          </p>
          <div className={`flex items-center gap-1 mt-1 text-[10px] font-medium ${summary.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
            {summary.netProfit >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            <span>Net Earnings</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-amber-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Receivables (Udhari)</p>
          <p className="font-mono tabular-nums text-base font-bold text-amber-600 dark:text-amber-400">{formatCurrency(summary.totalReceivables)}</p>
          <div className="flex items-center gap-1 mt-1 text-amber-600 dark:text-amber-400 text-[10px] font-medium">
            <AlertTriangle className="w-3 h-3" />
            <span>Pending collection</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-violet-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Physical Assets</p>
          <p className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">{formatCurrency(summary.physicalAssetsValue)}</p>
          <div className="flex items-center gap-1 mt-1 text-slate-500 dark:text-slate-400 text-[10px] font-medium">
            <Car className="w-3 h-3" />
            <span>Active assets value</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-blue-500 p-3.5">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Cash on Hand</p>
          <p className="font-mono tabular-nums text-base font-bold text-blue-600 dark:text-blue-400">{formatCurrency(summary.cashOnHand)}</p>
          <div className="flex items-center gap-1 mt-1 text-blue-600 dark:text-blue-400 text-[10px] font-medium">
            <Banknote className="w-3 h-3" />
            <span>Last daily closing</span>
          </div>
        </div>
      </div>

      {/* Tabs list */}
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Agency Assets Management" />
      ) : (
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-full sm:w-auto">
        {filterTabs([
          { id: "overview", label: "P&L Overview", icon: <FileText className="w-3.5 h-3.5" /> },
          { id: "payments", label: "Company Payments", icon: <DollarSign className="w-3.5 h-3.5" /> },
          { id: "expenses", label: "Expenses & OpEx", icon: <Wallet className="w-3.5 h-3.5" /> },
          { id: "physical", label: "Physical Assets", icon: <Car className="w-3.5 h-3.5" /> },
          { id: "stock", label: "Stock & Payroll", icon: <Package className="w-3.5 h-3.5" /> },
        ]).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as "overview" | "payments" | "expenses" | "physical" | "stock")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              effectiveTab === t.id
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      )}

      {/* Tab contents */}
      {!noTabsPermitted && effectiveTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* P&L Statement Card */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] lg:col-span-1 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Income Statement</h4>
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">SELECTED PERIOD</span>
              </div>
              <div className="space-y-4">
                {/* Revenue section */}
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-2">
                    <span>Revenue</span>
                    <span className="font-mono tabular-nums">{formatCurrency(summary.totalRevenue)}</span>
                  </div>
                  <div className="space-y-1.5 pl-3 border-l border-slate-200 dark:border-slate-800">
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Domestic Sales</span>
                      <span className="font-mono tabular-nums">{formatCurrency(summary.domesticRevenue)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Commercial Sales</span>
                      <span className="font-mono tabular-nums">{formatCurrency(summary.commercialRevenue)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Office Transactions</span>
                      <span className="font-mono tabular-nums">{formatCurrency(summary.officeRevenue)}</span>
                    </div>
                  </div>
                </div>

                {/* COGS section */}
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-2">
                    <span>Cost of Goods (COGS)</span>
                    <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">({formatCurrency(summary.totalCOGS)})</span>
                  </div>
                  <div className="space-y-1.5 pl-3 border-l border-slate-200 dark:border-slate-800">
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Unit Cost of Sold Products</span>
                      <span className="font-mono tabular-nums">{formatCurrency(summary.totalCOGS)}</span>
                    </div>
                  </div>
                </div>

                {/* Gross Margin */}
                <div className="flex justify-between py-2 border-y border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white text-xs uppercase bg-slate-50 dark:bg-slate-900/60 px-2.5 rounded-md">
                  <span>Gross Profit</span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(summary.grossProfit)}
                  </span>
                </div>

                {/* OpEx section */}
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-2">
                    <span>Operating Expenses</span>
                    <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">({formatCurrency(summary.totalOpEx)})</span>
                  </div>
                  <div className="space-y-1.5 pl-3 border-l border-slate-200 dark:border-slate-800">
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>General &amp; Categories</span>
                      <span className="font-mono tabular-nums">{formatCurrency(summary.operationalExpenses)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Payroll Salaries</span>
                      <span className="font-mono tabular-nums">{formatCurrency(summary.payrollExpenses)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center bg-blue-50/60 dark:bg-blue-950/30 p-3 rounded-lg">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider block">Net Profit / Loss</span>
                <span className={`font-mono tabular-nums text-lg font-bold ${summary.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {formatCurrency(summary.netProfit)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider block">Net Margin</span>
                <span className={`font-mono tabular-nums text-xs font-bold ${summary.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {summary.totalRevenue > 0 ? ((summary.netProfit / summary.totalRevenue) * 100).toFixed(1) : 0}%
                </span>
              </div>
            </div>
          </div>

          {/* Revenue vs COGS Trend Line Chart */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] lg:col-span-2 p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Revenue vs Cost of Goods (COGS) Trend</h4>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.4} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 10, fill: "#64748B" }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v) => formatCurrency(v as number)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={2} name="Total Revenue" />
                  <Line type="monotone" dataKey="cogs" stroke="#EF4444" strokeWidth={2} name="Company Payments (COGS)" />
                  <Line type="monotone" dataKey="netProfit" stroke="#16A34A" strokeWidth={2} name="Gross Margin" strokeDasharray="3 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {!noTabsPermitted && effectiveTab === "payments" && (() => {
        const now = new Date();
        const msThisMonth = payments.filter((p) => new Date(p.date) >= new Date(now.getFullYear(), now.getMonth(), 1));
        const msLastMonth = payments.filter((p) => {
          const d = new Date(p.date);
          return d >= new Date(now.getFullYear(), now.getMonth() - 1, 1) && d < new Date(now.getFullYear(), now.getMonth(), 1);
        });
        const thisMonthTotal = msThisMonth.reduce((s, p) => s + p.amount, 0);
        const lastMonthTotal = msLastMonth.reduce((s, p) => s + p.amount, 0);
        const ytdTotal = payments.filter((p) => new Date(p.date).getFullYear() === now.getFullYear()).reduce((s, p) => s + p.amount, 0);
        const avgMonthly = trend.length > 0 ? trend.reduce((s, t) => s + t.cogs, 0) / trend.length : 0;
        return (
          <div className="space-y-5">
            {/* COGS Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-rose-500 p-4">
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">This Month</p>
                <p className="font-mono tabular-nums text-xl font-bold text-rose-600 dark:text-rose-400">{formatCurrency(thisMonthTotal)}</p>
                <p className="text-[10px] text-slate-400 mt-1">Paid to oil company</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-slate-500 p-4">
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Last Month</p>
                <p className="font-mono tabular-nums text-xl font-bold text-slate-800 dark:text-slate-200">{formatCurrency(lastMonthTotal)}</p>
                <p className="text-[10px] text-slate-400 mt-1">Prior period</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-blue-600 p-4">
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">YTD Total</p>
                <p className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">{formatCurrency(ytdTotal)}</p>
                <p className="text-[10px] text-slate-400 mt-1">This financial year</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] border-t-2 border-t-violet-500 p-4">
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider mb-1">Avg / Month</p>
                <p className="font-mono tabular-nums text-xl font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(avgMonthly)}</p>
                <p className="text-[10px] text-slate-400 mt-1">6-month average</p>
              </div>
            </div>

            {/* Trend Chart + Info */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Monthly Payment Trend (6 months)</h4>
                  <Link href="/admin/company-payments" className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold flex items-center gap-1">
                    Full Ledger <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.4} />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis tick={{ fontSize: 10, fill: "#64748B" }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v) => formatCurrency(v as number)} />
                      <Bar dataKey="cogs" fill="#EF4444" name="Paid to Oil Co." radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 lg:col-span-1 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Why Record These?</h4>
                <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 rounded-lg border border-amber-200 dark:border-amber-800/70 flex gap-2.5">
                    <AlertTriangle className="w-5 h-5 flex-shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                    <p className="text-[11px] leading-normal font-medium">These NEFT/RTGS transfers are your single largest cost. Without them, P&amp;L shows inflated profit.</p>
                  </div>
                  <p>Every receipt from the bank must be logged here with UTR number for accurate COGS calculation.</p>
                  <Link href="/admin/company-payments" className="w-full py-2 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition">
                    Open Full Ledger <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Full payments table */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Company Payment Ledger</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">All recorded bank transfers to oil company (up to 50 recent)</p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => { setError(""); setPayForm({ date: new Date().toISOString().split("T")[0], amount: "", paymentMode: "NEFT", referenceNo: "", invoiceNo: "", productId: "NONE", qtyCylinders: "", oilCompany: "HP Gas", description: "" }); setQuickPayModal(true); }}
                    className="bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-3 text-xs flex items-center gap-1.5 rounded-md font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Quick Add
                  </button>
                )}
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-slate-600 dark:text-slate-300 text-left uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Oil Company</th>
                      <th className="py-2.5 px-3 font-semibold">Invoice No.</th>
                      <th className="py-2.5 px-3 font-semibold">UTR / Ref</th>
                      <th className="py-2.5 px-3 font-semibold">Product</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                      <th className="py-2.5 px-3 font-semibold text-center">Mode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {payments.length === 0 ? (
                      <tr><td colSpan={8} className="py-10 text-center text-slate-400">No payments recorded. Click &quot;Quick Add&quot; to record the first transfer.</td></tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                          <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">{formatDate(p.date)}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">{p.oilCompany || "—"}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400">{p.invoiceNo || "—"}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400">{p.referenceNo || "—"}</td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{p.product?.name || <span className="text-slate-400 italic">Mixed</span>}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">{p.qtyCylinders ?? "—"}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-right font-bold text-rose-600 dark:text-rose-400">{formatCurrency(p.amount)}</td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-semibold">{p.paymentMode}</span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {!noTabsPermitted && effectiveTab === "expenses" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Expenses Donut Chart */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 lg:col-span-1 flex flex-col justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Category Breakdown</h4>
            {expensesBreakdown.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-400">No expenses recorded for selected range</div>
            ) : (
              <div className="space-y-4">
                <div className="h-44 flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartsPieChart>
                      <Pie
                        data={expensesBreakdown}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={70}
                        dataKey="value"
                        paddingAngle={2}
                      >
                        {expensesBreakdown.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => formatCurrency(v as number)} />
                    </RechartsPieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {expensesBreakdown.map((item, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                        <span className="text-slate-600 dark:text-slate-300 font-medium">{item.name}</span>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{formatCurrency(item.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Budget Info or Actions */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Running Expenses Controls</h4>
              <Link href="/admin/expenses" className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold flex items-center gap-1">
                Manage Expenses <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="space-y-3.5 text-xs text-slate-600 dark:text-slate-300">
              <p>
                Operational expenses are secondary outflows such as delivery vehicle repairs, vehicle fuel, office electricity, telephone, stationeries, and tea/hospitality costs.
              </p>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                <div className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900/50">
                  <div>
                    <h5 className="font-semibold text-slate-900 dark:text-white text-xs">Category-wise Budgets</h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Manage monthly expense thresholds per division</p>
                  </div>
                  <Link href="/admin/expense-categories" className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-[11px]">
                    Configure Categories
                  </Link>
                </div>
                <div className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900/50">
                  <div>
                    <h5 className="font-semibold text-slate-900 dark:text-white text-xs">Vehicle trip fuel tracking</h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Review logbooks of internal delivery trucks</p>
                  </div>
                  <Link href="/admin/expenses" className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-[11px]">
                    Track Vehicle Asset Costs
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!noTabsPermitted && effectiveTab === "physical" && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Physical Asset Registry &amp; Renewal Alarms</h4>
            <span className="font-mono tabular-nums text-xs px-2.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-semibold">{assets.length} Assets Registered</span>
          </div>

          {/* Mobile Vertical Cards (< 768px) */}
          <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
            {assets.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">No registered physical assets</div>
            ) : assets.map((a) => (
              <div key={`mob-ast-${a.id}`} className="py-3 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${a.assetType === "VEHICLE" ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}`}>
                      {a.assetType}
                    </span>
                    <p className="font-semibold text-slate-900 dark:text-white mt-1">{a.name}</p>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">{formatCurrency(a.price)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-300">
                  <div><p className="text-[10px] text-slate-400">Reg. Date</p><p className="font-mono tabular-nums">{formatDate(a.registrationDate)}</p></div>
                  <div><p className="text-[10px] text-slate-400">Next Renewal</p><p className="font-mono tabular-nums">{a.nextRenewalDate ? formatDate(a.nextRenewalDate) : "—"}</p></div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  {a.nextRenewalDate ? (
                    <span className={`text-[10px] px-2 py-0.5 rounded font-mono tabular-nums font-semibold ${a.renewalStatus === "critical" ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300" : a.renewalStatus === "warning" ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300" : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"}`}>
                      {a.daysLeft !== null && a.daysLeft < 0 ? `Expired (${Math.abs(a.daysLeft)}d ago)` : `${a.daysLeft} days left`}
                    </span>
                  ) : <span />}
                  {canEdit && (
                    <button type="button" onClick={() => openEditAssetModal(a)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs cursor-pointer">
                      <Edit className="w-3 h-3" /> Edit
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 text-left uppercase tracking-wider text-[11px]">
                  <th className="px-3.5 py-2.5 font-semibold">Asset Type</th>
                  <th className="px-3.5 py-2.5 font-semibold">Name / Reg. No.</th>
                  <th className="px-3.5 py-2.5 font-semibold">Registration Date</th>
                  <th className="px-3.5 py-2.5 font-semibold">Last Renewal</th>
                  <th className="px-3.5 py-2.5 font-semibold">Next Renewal Date</th>
                  <th className="px-3.5 py-2.5 font-semibold">Days Left</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">Valuation (₹)</th>
                  <th className="px-3.5 py-2.5 font-semibold">Comment</th>
                  {canEdit && <th className="px-3.5 py-2.5 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assets.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-14 text-center text-slate-400 text-xs">
                      No registered physical assets
                    </td>
                  </tr>
                ) : (
                  assets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="px-3.5 py-2.5 font-semibold text-xs">
                        <span className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${a.assetType === "VEHICLE" ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}`}>
                          {a.assetType}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-900 dark:text-white">{a.name}</td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">{formatDate(a.registrationDate)}</td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">{a.lastRenewalDate ? formatDate(a.lastRenewalDate) : "—"}</td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {a.nextRenewalDate ? formatDate(a.nextRenewalDate) : "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        {a.nextRenewalDate ? (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-mono tabular-nums font-semibold ${
                              a.renewalStatus === "critical"
                                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                                : a.renewalStatus === "warning"
                                ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                                : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                            }`}
                          >
                            {a.daysLeft !== null && a.daysLeft < 0 ? `Expired (${Math.abs(a.daysLeft)}d ago)` : `${a.daysLeft} days`}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(a.price)}</td>
                      <td className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">{a.comment || "—"}</td>
                      {canEdit && (
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openEditAssetModal(a)}
                            className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
                            title="Edit Asset / Next Renewal"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!noTabsPermitted && effectiveTab === "stock" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Inventory Valuation List */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Inventory Stock Valuation</h4>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold block">TOTAL VALUE</span>
                <span className="font-mono tabular-nums text-base font-bold text-blue-600 dark:text-blue-400">{formatCurrency(totalInventoryValue)}</span>
              </div>
            </div>

            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {inventory.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">No product stocks recorded</div>
              ) : inventory.map((item) => (
                <div key={`mob-invv-${item.id}`} className="py-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{item.name}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(item.stockValue)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div><p className="text-[10px] text-slate-400">Stock</p><p className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">{item.closingStock} units</p></div>
                    <div><p className="text-[10px] text-slate-400">Unit Cost</p><p className="font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatCurrency(item.unitCost)}</p></div>
                    <div><p className="text-[10px] text-slate-400">Potential Rev.</p><p className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(item.potentialRevenue)}</p></div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 text-left uppercase tracking-wider text-[11px]">
                    <th className="px-3.5 py-2.5 font-semibold">Product</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Closing Stock</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Unit Purchase Cost</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Total Valuation</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Retail Sale Rate</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Potential Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {inventory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-14 text-center text-slate-400 text-xs">
                        No product stocks recorded
                      </td>
                    </tr>
                  ) : (
                    inventory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 text-xs">
                        <td className="px-3.5 py-2.5 font-semibold text-slate-900 dark:text-white">{item.name}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">{item.closingStock} units</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatCurrency(item.unitCost)}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{formatCurrency(item.stockValue)}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">{formatCurrency(item.saleRate)}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(item.potentialRevenue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-1">
            {/* Payroll Summary Card */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3.5">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 flex items-center justify-between">
                <span>Payroll Liabilities</span>
                <Link href="/admin/salaries" className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-semibold">
                  Manage Payroll
                </Link>
              </h4>
              <div className="space-y-3">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Monthly Obligation</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(payroll.totalSalaryObligation)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Disbursed This Month</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(payroll.paidThisMonth)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Outstanding advances</span>
                  <span className="font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">{formatCurrency(payroll.outstandingAdvances)}</span>
                </div>
              </div>
            </div>

            {/* Top Debtors Credit Ledger Card */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                Top Outstanding Debts (Udhari)
              </h4>
              {debtors.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No outstanding debtors credit balance</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {debtors.map((d) => (
                    <div key={d.id} className="flex justify-between items-center text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5 last:border-0 last:pb-0">
                      <div>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{d.name}</span>
                        <span className="text-[9px] font-semibold text-slate-500 dark:text-slate-400 uppercase ml-2 px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded">
                          {d.type}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">{formatCurrency(d.balance)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Record Company Payment Modal */}
      <Modal open={quickPayModal} onClose={() => setQuickPayModal(false)} title="Record Oil Company Stock Payment" size="lg">
        <form onSubmit={handleQuickPayment} className="space-y-4">
          {error && <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs font-medium">{error}</div>}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Transfer Date *</label>
              <CalendarPicker
                value={payForm.date}
                onChange={(d) => setPayForm({ ...payForm, date: d })}
                clearable={false}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Amount Paid (₹) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                placeholder="0.00"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Oil Company *</label>
              <select
                value={payForm.oilCompany}
                onChange={(e) => setPayForm({ ...payForm, oilCompany: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="HP Gas">HP Gas</option>
                <option value="Indane">Indane</option>
                <option value="Bharat Gas">Bharat Gas</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Payment Mode *</label>
              <select
                value={payForm.paymentMode}
                onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Invoice / Bill Number</label>
              <input
                type="text"
                placeholder="e.g. HP/INV/2026/0045"
                value={payForm.invoiceNo}
                onChange={(e) => setPayForm({ ...payForm, invoiceNo: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">UTR / Txn Reference No.</label>
              <input
                type="text"
                placeholder="e.g. N123456789012"
                value={payForm.referenceNo}
                onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Associated Cylinder Product</label>
              <select
                value={payForm.productId}
                onChange={(e) => setPayForm({ ...payForm, productId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="NONE">None / Multiple / Mixed</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Quantity (Cylinders)</label>
              <input
                type="number"
                min="0"
                placeholder="e.g. 200"
                value={payForm.qtyCylinders}
                onChange={(e) => setPayForm({ ...payForm, qtyCylinders: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Description / Remarks</label>
            <textarea
              placeholder="Any additional notes..."
              value={payForm.description}
              onChange={(e) => setPayForm({ ...payForm, description: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setQuickPayModal(false)}
              className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
            >
              {isPending ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Physical Asset Details Modal */}
      <Modal open={editAssetModal} onClose={() => setEditAssetModal(false)} title="Update Physical Asset / Renewal Schedule" size="sm">
        <form onSubmit={handleAssetUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Asset Name / Reg. No.</label>
            <input
              type="text"
              disabled
              value={activeAsset?.name || ""}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs bg-slate-100 dark:bg-slate-800/70 cursor-not-allowed text-slate-500 dark:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Asset Type</label>
            <input
              type="text"
              disabled
              value={activeAsset?.assetType || ""}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs bg-slate-100 dark:bg-slate-800/70 cursor-not-allowed text-slate-500 dark:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Asset Price / Valuation (₹) *</label>
            <input
              type="number"
              min="0"
              required
              value={assetForm.price}
              onChange={(e) => setAssetForm({ ...assetForm, price: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Next Renewal Date</label>
            <CalendarPicker
              value={assetForm.nextRenewalDate}
              onChange={(d) => setAssetForm({ ...assetForm, nextRenewalDate: d })}
              allowFuture
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Comment / Note</label>
            <input
              type="text"
              value={assetForm.comment}
              onChange={(e) => setAssetForm({ ...assetForm, comment: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditAssetModal(false)}
              className="px-3.5 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-3.5 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
            >
              {isPending ? "Updating..." : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
