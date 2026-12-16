"use client";

import { useState, useEffect } from "react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import {
  Wallet, TrendingUp, Clock, AlertTriangle,
  ChevronDown, ChevronUp, Calendar, Gift, CreditCard, Info,
  Banknote, Download, Loader2, CheckCircle2, XCircle, Plus, Coins, Check, FileText
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { generateSalarySlipPDF } from "@/lib/generateSalarySlipPDF";
import { createSalaryRequest } from "@/app/actions/salary-requests";
import { CalendarPicker } from "@/components/ui/CalendarPicker";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SalaryProfile {
  id: string;
  monthlySalary: number;
  effectiveFrom: Date | string;
  notes: string | null;
}

export interface Drawing {
  id: string;
  type: string;
  amount: number;
  month: number;
  year: number;
  date: Date | string;
  remarks: string | null;
}

export interface Advance {
  id: string;
  amount: number;
  recoveredAmount: number;
  balanceAmount: number;
  advanceDate: Date | string;
  reason: string | null;
  notes: string | null;
  status: string;
}

export interface Bonus {
  id: string;
  amount: number;
  bonusDate: Date | string;
  month: number;
  year: number;
  reason: string | null;
  remarks: string | null;
}

export interface SalaryPaymentRequest {
  id: string;
  type: string;
  amount: number;
  month: number | null;
  year: number | null;
  status: string;
  remarks: string | null;
  managerReviewNote: string | null;
  reviewNote: string | null;
  createdAt: Date | string;
  requestedBy: { name: string };
  reviewedBy: { name: string } | null;
  managerReviewedBy: { name: string } | null;
}

export interface MySalaryClientProps {
  profile: SalaryProfile | null;
  drawings: Drawing[];
  advances: Advance[];
  bonuses: Bonus[];
  requests?: SalaryPaymentRequest[];
  employeeId: string;
  employeeName: string;
  agencyName?: string;
  agencyAddress?: string;
  agencyPhone?: string;
  agencyGstin?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const TYPE_LABELS: Record<string, { label: string; color: string; cls: string; sign: 1 | -1 }> = {
  SALARY:           { label: "Salary",           color: "#2563EB", cls: "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60", sign: 1  },
  DRAWING:          { label: "Drawing",           color: "#7C3AED", cls: "bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/60", sign: 1  },
  ADVANCE:          { label: "Advance (Udhari)",  color: "#DC2626", cls: "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60", sign: -1 },
  ADVANCE_RECOVERY: { label: "Advance Recovery",  color: "#059669", cls: "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60", sign: 1  },
  BONUS:            { label: "Bonus",             color: "#D97706", cls: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60", sign: 1  },
};

const ADVANCE_STATUS: Record<string, { label: string; cls: string }> = {
  PENDING:   { label: "⏳ Pending",   cls: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60" },
  PARTIAL:   { label: "◑ Partial",    cls: "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" },
  RECOVERED: { label: "✓ Recovered",  cls: "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" },
};

const TABS = ["Overview", "Payslips", "Advances", "Bonuses", "My Requests"] as const;
type Tab = typeof TABS[number];

// ─── Component ────────────────────────────────────────────────────────────────

export function MySalaryClient({
  profile,
  drawings,
  advances,
  bonuses,
  requests = [],
  employeeId,
  employeeName,
  agencyName = "",
  agencyAddress = "",
  agencyPhone = "",
  agencyGstin = ""
}: MySalaryClientProps) {
  const [activeTab, setActiveTab] = useState<Tab>("Overview");
  const { filterStringTabs, resolveActive, noTabsPermitted } = useTabAccess("mySalary");
  const MY_SAL_TABS = ["Overview", "Payslips", "Advances", "Bonuses", "My Requests"] as const;
  const visibleTabs = filterStringTabs(MY_SAL_TABS);
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, MY_SAL_TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear());

  const now = new Date();
  const currentYear = now.getFullYear();

  // Derived values
  const netPay = profile ? profile.monthlySalary : 0;

  const pendingAdvanceBalance = advances
    .filter((a) => a.status !== "RECOVERED")
    .reduce((s, a) => s + a.balanceAmount, 0);

  const ytdBonus = bonuses
    .filter((b) => b.year === currentYear)
    .reduce((s, b) => s + b.amount, 0);

  const ytdSalaryDrawings = drawings
    .filter((d) => d.year === currentYear && (d.type === "SALARY" || d.type === "DRAWING"))
    .reduce((s, d) => s + d.amount, 0);

  const lastPayment = drawings
    .filter((d) => d.type === "SALARY" || d.type === "DRAWING")
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

  const availableYears = Array.from(new Set([
    ...drawings.map((d) => d.year),
    ...bonuses.map((b) => b.year),
    currentYear,
  ])).sort((a, b) => b - a);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Greeting */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5">
        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
          My Salary &amp; Earnings
        </h1>
        <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
          View your personal salary details, payment history, and advance balance.
        </p>
      </div>

      {/* Pending advance warning banner */}
      {pendingAdvanceBalance > 0 && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Advance (Udhari) Balance: <span className="font-mono tabular-nums">{formatCurrency(pendingAdvanceBalance)}</span>
            </p>
            <p className="text-xs mt-0.5 text-amber-700 dark:text-amber-300">
              This amount will be recovered from your upcoming salary payments.
            </p>
          </div>
        </div>
      )}

      {/* Quick stat strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Net Monthly Pay",
            val: profile ? formatCurrency(netPay) : "Not configured",
            icon: <Wallet className="w-4 h-4" />,
            accent: "#2563EB",
            iconCls: "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200/70 dark:border-blue-800/50",
            valCls: "text-blue-600 dark:text-blue-400",
            sub: profile ? "After all deductions" : "Ask admin to configure",
          },
          {
            label: "Last Salary Received",
            val: lastPayment ? formatCurrency(lastPayment.amount) : "—",
            icon: <Banknote className="w-4 h-4" />,
            accent: "#10B981",
            iconCls: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/50",
            valCls: "text-emerald-600 dark:text-emerald-400",
            sub: lastPayment ? formatDate(lastPayment.date) : "No payment yet",
          },
          {
            label: "Advance Balance",
            val: formatCurrency(pendingAdvanceBalance),
            icon: <CreditCard className="w-4 h-4" />,
            accent: pendingAdvanceBalance > 0 ? "#D97706" : "#10B981",
            iconCls: pendingAdvanceBalance > 0 ? "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200/70 dark:border-amber-800/50" : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/50",
            valCls: pendingAdvanceBalance > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
            sub: pendingAdvanceBalance > 0 ? "Pending recovery" : "No dues",
          },
          {
            label: `Bonus ${currentYear}`,
            val: formatCurrency(ytdBonus),
            icon: <Gift className="w-4 h-4" />,
            accent: "#7C3AED",
            iconCls: "bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 border-violet-200/70 dark:border-violet-800/50",
            valCls: "text-violet-600 dark:text-violet-400",
            sub: `${bonuses.filter((b) => b.year === currentYear).length} bonus(es) this year`,
          },
        ].map((s) => (
          <div key={s.label} className="rounded-lg p-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-t-2"
            style={{ borderTopColor: s.accent }}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{s.label}</p>
              <div className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${s.iconCls}`}>{s.icon}</div>
            </div>
            <p className={`text-lg font-bold font-mono tabular-nums leading-none mb-1 ${s.valCls}`}>{s.val}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="My Salary" />
      ) : (
      <>
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-fit">
        {visibleTabs.map((t) => (
          <button key={t} onClick={() => setActiveTab(t)}
            className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              effectiveTab === t ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}>
            {t}
          </button>
        ))}
      </div>

      {effectiveTab === "Overview"  && <OverviewTab profile={profile} netPay={netPay} ytdSalary={ytdSalaryDrawings} ytdBonus={ytdBonus} drawings={drawings} advances={advances} currentYear={currentYear} />}
      {effectiveTab === "Payslips"  && <PayslipsTab drawings={drawings} bonuses={bonuses} yearFilter={yearFilter} setYearFilter={setYearFilter} availableYears={availableYears} employeeName={employeeName} agencyName={agencyName} agencyAddress={agencyAddress} agencyPhone={agencyPhone} agencyGstin={agencyGstin} profile={profile} />}
      {effectiveTab === "Advances"  && <AdvancesTab advances={advances} pendingBalance={pendingAdvanceBalance} />}
      {effectiveTab === "Bonuses"   && <BonusesTab bonuses={bonuses} ytdBonus={ytdBonus} currentYear={currentYear} />}
      {effectiveTab === "My Requests" && <MyRequestsTab initialRequests={requests} employeeId={employeeId} />}
      </>
      )}
    </div>
  );
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────

function OverviewTab({ profile, netPay, ytdSalary, ytdBonus, drawings, advances, currentYear }: {
  profile: SalaryProfile | null;
  netPay: number;
  ytdSalary: number; ytdBonus: number;
  drawings: Drawing[]; advances: Advance[];
  currentYear: number;
}) {
  const recentPayments = drawings
    .filter((d) => d.type === "SALARY" || d.type === "DRAWING")
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 5);

  const pendingAdvances = advances.filter((a) => a.status !== "RECOVERED");

  return (
    <div className="grid lg:grid-cols-2 gap-5">
      {/* Left: Salary Card */}
      <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
        <div className="px-5 py-3.5 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="w-8 h-8 rounded-md flex items-center justify-center bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 text-blue-600 dark:text-blue-400">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Salary Configuration</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Monthly pay set by admin</p>
          </div>
        </div>

        {profile ? (
          <div className="p-5">
            {/* Net salary display */}
            <div className="flex items-center justify-between text-sm py-3.5 px-4 rounded-lg mb-4 bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white">
              <span className="font-semibold">Monthly Salary</span>
              <span className="font-bold font-mono tabular-nums text-xl text-blue-400">{formatCurrency(netPay)}</span>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs py-2 px-3 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Effective from</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{formatDate(profile.effectiveFrom)}</span>
              </div>
              {profile.notes && (
                <div className="px-3 py-2.5 rounded-md text-xs bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300">
                  <strong>Note:</strong> {profile.notes}
                </div>
              )}
            </div>

            <div className="mt-4 p-3 rounded-md text-xs bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300">
              <Info className="w-3.5 h-3.5 inline mr-1.5" />
              This is your configured monthly salary. Actual payment may vary based on advance deductions or bonuses.
            </div>
          </div>
        ) : (
          <div className="p-10 text-center">
            <Info className="w-8 h-8 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Salary profile not configured</p>
            <p className="text-xs mt-1 text-slate-400 dark:text-slate-500">Contact your admin to set up your salary.</p>
          </div>
        )}
      </div>

      {/* Right: YTD + Recent + Pending Advances */}
      <div className="space-y-5">
        {/* YTD Summary */}
        <div className="rounded-lg p-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Year-to-Date ({currentYear})</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Salary Paid", val: formatCurrency(ytdSalary), cls: "bg-blue-50 dark:bg-blue-950/30 border-blue-200/70 dark:border-blue-800/50 text-blue-700 dark:text-blue-300" },
              { label: "Bonuses",     val: formatCurrency(ytdBonus),  cls: "bg-amber-50 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-800/50 text-amber-700 dark:text-amber-300" },
              { label: "Payments",    val: drawings.filter((d) => d.year === currentYear && (d.type === "SALARY" || d.type === "DRAWING")).length, cls: "bg-violet-50 dark:bg-violet-950/30 border-violet-200/70 dark:border-violet-800/50 text-violet-700 dark:text-violet-300" },
              { label: "Advances",    val: advances.filter((a) => new Date(a.advanceDate).getFullYear() === currentYear).length, cls: "bg-rose-50 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/50 text-rose-700 dark:text-rose-300" },
            ].map((s) => (
              <div key={s.label} className={`rounded-md border px-3 py-2.5 text-center ${s.cls}`}>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">{s.label}</p>
                <p className="text-base font-bold font-mono tabular-nums">{s.val}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Recent payments */}
        <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Recent Payments</p>
          </div>
          {recentPayments.length === 0 ? (
            <div className="py-8 text-center">
              <Clock className="w-6 h-6 mx-auto mb-1.5 text-slate-300 dark:text-slate-600" />
              <p className="text-xs text-slate-400 dark:text-slate-500">No payment records yet</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentPayments.map((d) => {
                const t = TYPE_LABELS[d.type] ?? { label: d.type, color: "#52525B", cls: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700", sign: 1 as const };
                return (
                  <div key={d.id} className="flex items-center justify-between px-5 py-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {MONTHS[(d.month ?? 1) - 1]} {d.year}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums mt-0.5 text-slate-400 dark:text-slate-500">{formatDate(d.date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold font-mono tabular-nums" style={{ color: t.color }}>
                        {formatCurrency(d.amount)}
                      </p>
                      <span className={`inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded border font-semibold ${t.cls}`}>
                        {t.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pending advances summary */}
        {pendingAdvances.length > 0 && (
          <div className="rounded-lg p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">Pending Advances</p>
            </div>
            <div className="space-y-2">
              {pendingAdvances.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-xs">
                  <span className="text-amber-800 dark:text-amber-300">{formatDate(a.advanceDate)} — {a.reason ?? "Advance"}</span>
                  <span className="font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(a.balanceAmount)} due</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Payslips Tab ─────────────────────────────────────────────────────────────

function PayslipsTab({ drawings, bonuses, yearFilter, setYearFilter, availableYears, employeeName, agencyName, agencyAddress, agencyPhone, agencyGstin, profile }: {
  drawings: Drawing[];
  bonuses: Bonus[];
  yearFilter: number;
  setYearFilter: (y: number) => void;
  availableYears: number[];
  employeeName: string;
  agencyName: string;
  agencyAddress: string;
  agencyPhone: string;
  agencyGstin: string;
  profile: SalaryProfile | null;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const handleDownload = async (month: number, year: number, entry: { salary: Drawing[]; recoveries: Drawing[] }) => {
    const key = `${month}-${year}`;
    setDownloading(key);
    try {
      const grossPaid = entry.salary.reduce((s, d) => s + d.amount, 0);
      const recovered = entry.recoveries.reduce((s, d) => s + d.amount, 0);
      const monthBonuses = bonuses.filter((b) => b.month === month && b.year === year);
      const bonusAmount = monthBonuses.reduce((s, b) => s + b.amount, 0);
      const payDate = entry.salary[0] ? formatDate(entry.salary[0].date) : `${month}/${year}`;
      const remarks: string[] = [];
      entry.salary.forEach((d) => { if (d.remarks) remarks.push(d.remarks); });
      entry.recoveries.forEach((d) => { if (d.remarks) remarks.push(d.remarks); });
      monthBonuses.forEach((b) => { if (b.reason) remarks.push(`Bonus: ${b.reason}`); });
      await generateSalarySlipPDF({
        agencyName, agencyAddress, agencyPhone, agencyGstin,
        employeeName,
        month, year,
        payDate,
        basicSalary: profile?.monthlySalary ?? grossPaid,
        bonusAmount,
        advanceRecovery: recovered,
        remarks,
      });
    } finally {
      setDownloading(null);
    }
  };

  // Group drawings by month-year for the selected year
  const salaryDrawings = drawings.filter((d) =>
    d.year === yearFilter && (d.type === "SALARY" || d.type === "DRAWING")
  ).sort((a, b) => b.month - a.month);

  const advanceRecoveries = drawings.filter((d) =>
    d.year === yearFilter && d.type === "ADVANCE_RECOVERY"
  );

  // Build monthly payslip entries
  const monthlyMap: Record<number, { salary: Drawing[]; recoveries: Drawing[] }> = {};
  salaryDrawings.forEach((d) => {
    if (!monthlyMap[d.month]) monthlyMap[d.month] = { salary: [], recoveries: [] };
    monthlyMap[d.month].salary.push(d);
  });
  advanceRecoveries.forEach((d) => {
    if (!monthlyMap[d.month]) monthlyMap[d.month] = { salary: [], recoveries: [] };
    monthlyMap[d.month].recoveries.push(d);
  });

  const months = Object.keys(monthlyMap).map(Number).sort((a, b) => b - a);

  const ytdTotal = salaryDrawings.reduce((s, d) => s + d.amount, 0);

  return (
    <div className="space-y-4">
      {/* Year filter */}
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-xs font-semibold mr-1 text-slate-600 dark:text-slate-300">Year:</p>
        {availableYears.map((y) => (
          <button key={y} onClick={() => setYearFilter(y)}
            className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
              yearFilter === y
                ? "bg-blue-600 text-white border border-blue-600"
                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}>
            {y}
          </button>
        ))}
        <div className="ml-auto px-3 py-1.5 rounded-md text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300">
          Total paid {yearFilter}: <strong className="font-mono tabular-nums">{formatCurrency(ytdTotal)}</strong>
        </div>
      </div>

      {/* Payslip cards */}
      {months.length === 0 ? (
        <div className="py-16 text-center rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <Calendar className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
          <p className="text-xs text-slate-500 dark:text-slate-400">No salary records for {yearFilter}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {months.map((month) => {
            const entry = monthlyMap[month];
            const grossPaid = entry.salary.reduce((s, d) => s + d.amount, 0);
            const recovered = entry.recoveries.reduce((s, d) => s + d.amount, 0);
            const netReceived = grossPaid - recovered;
            const key = `${month}-${yearFilter}`;
            const isOpen = expanded === key;

            const isDownloading = downloading === key;
            return (
              <div key={key} className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
                <div className="w-full flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <button onClick={() => setExpanded(isOpen ? null : key)}
                    className="flex items-center gap-3.5 flex-1 text-left hover:opacity-80 transition-opacity cursor-pointer">
                    <div className="w-10 h-10 rounded-md flex items-center justify-center font-bold text-xs bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/70 dark:border-blue-800/50 shrink-0">
                      {MONTHS[month - 1]}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {MONTHS[month - 1]} {yearFilter}
                      </p>
                      {entry.salary[0] && (
                        <p className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                          Paid on {formatDate(entry.salary[0].date)}
                        </p>
                      )}
                    </div>
                  </button>
                  <div className="flex items-center gap-3 sm:gap-4">
                    {recovered > 0 && (
                      <div className="text-right hidden sm:block">
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">Adv. Recovery</p>
                        <p className="text-xs font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">−{formatCurrency(recovered)}</p>
                      </div>
                    )}
                    <div className="text-right">
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">Net Received</p>
                      <p className="text-base font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(netReceived)}</p>
                    </div>
                    {/* Download Salary Slip button */}
                    <button
                      onClick={() => handleDownload(month, yearFilter, entry)}
                      disabled={isDownloading}
                      title="Download Salary Slip PDF"
                      className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-all text-white min-w-[120px] ${
                        isDownloading ? "bg-blue-400 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700 cursor-pointer"
                      }`}
                    >
                      {isDownloading
                        ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating…</>
                        : <><Download className="w-3.5 h-3.5" /> Salary Slip</>}
                    </button>
                    <button onClick={() => setExpanded(isOpen ? null : key)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                      {isOpen
                        ? <ChevronUp className="w-4 h-4" />
                        : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-4 sm:px-5 pb-4 border-t border-slate-100 dark:border-slate-800">
                    {/* Mobile Vertical Breakdown (< 768px) */}
                    <div className="block md:hidden mt-3 space-y-2">
                      {entry.salary.map((d) => (
                        <div key={`mob-sal-${d.id}`} className="flex items-start justify-between gap-2 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {d.type === "SALARY" ? "Salary Payment" : "Drawing"}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{formatDate(d.date)}</p>
                            {d.remarks && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">{d.remarks}</p>}
                          </div>
                          <span className="text-xs font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 shrink-0">{formatCurrency(d.amount)}</span>
                        </div>
                      ))}
                      {entry.recoveries.map((d) => (
                        <div key={`mob-rec-${d.id}`} className="flex items-start justify-between gap-2 p-2.5 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">Advance Recovery</p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{formatDate(d.date)}</p>
                            {d.remarks && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">{d.remarks}</p>}
                          </div>
                          <span className="text-xs font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400 shrink-0">−{formatCurrency(d.amount)}</span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Net Received</span>
                        <span className="text-sm font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">{formatCurrency(netReceived)}</span>
                      </div>
                    </div>

                    <div className="hidden md:block mt-3 rounded-md overflow-hidden border border-slate-200 dark:border-slate-800">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                            {["Description", "Date", "Amount"].map((h) => (
                              <th key={h} className="px-3.5 py-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {entry.salary.map((d) => (
                            <tr key={d.id}>
                              <td className="px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                                {d.type === "SALARY" ? "Salary Payment" : "Drawing"}
                                {d.remarks && <span className="text-slate-400 dark:text-slate-500 text-[11px] block">{d.remarks}</span>}
                              </td>
                              <td className="px-3.5 py-2.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(d.date)}</td>
                              <td className="px-3.5 py-2.5 text-xs font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(d.amount)}</td>
                            </tr>
                          ))}
                          {entry.recoveries.map((d) => (
                            <tr key={d.id} className="bg-rose-50/70 dark:bg-rose-950/20">
                              <td className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                                Advance Recovery
                                {d.remarks && <span className="text-slate-400 dark:text-slate-500 text-[11px] block">{d.remarks}</span>}
                              </td>
                              <td className="px-3.5 py-2.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(d.date)}</td>
                              <td className="px-3.5 py-2.5 text-xs font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">−{formatCurrency(d.amount)}</td>
                            </tr>
                          ))}
                          <tr className="bg-emerald-50/80 dark:bg-emerald-950/30">
                            <td colSpan={2} className="px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">Net Received</td>
                            <td className="px-3.5 py-2.5 text-sm font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">{formatCurrency(netReceived)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Advances Tab ─────────────────────────────────────────────────────────────

function AdvancesTab({ advances, pendingBalance }: {
  advances: Advance[];
  pendingBalance: number;
}) {
  const totalAdvanced  = advances.reduce((s, a) => s + a.amount, 0);
  const totalRecovered = advances.reduce((s, a) => s + a.recoveredAmount, 0);

  return (
    <div className="space-y-5">
      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: "Total Borrowed",     val: formatCurrency(totalAdvanced),  accent: "#E11D48", cls: "text-rose-600 dark:text-rose-400" },
          { label: "Total Recovered",    val: formatCurrency(totalRecovered), accent: "#10B981", cls: "text-emerald-600 dark:text-emerald-400" },
          { label: "Outstanding Balance",val: formatCurrency(pendingBalance),  accent: pendingBalance > 0 ? "#D97706" : "#10B981", cls: pendingBalance > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400" },
        ].map(({ label, val, accent, cls }) => (
          <div key={label} className="rounded-lg px-4 py-3 text-center bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-t-2"
            style={{ borderTopColor: accent }}>
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1 text-slate-500 dark:text-slate-400">{label}</p>
            <p className={`text-xl font-bold font-mono tabular-nums ${cls}`}>{val}</p>
          </div>
        ))}
      </div>

      {advances.length === 0 ? (
        <div className="py-16 text-center rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <CreditCard className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
          <p className="text-xs text-slate-500 dark:text-slate-400">No advance records found</p>
        </div>
      ) : (
        <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          {/* Mobile Vertical Cards (< 768px) */}
          <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
            {[...advances].sort((a, b) => new Date(b.advanceDate).getTime() - new Date(a.advanceDate).getTime()).map((a) => {
              const s = ADVANCE_STATUS[a.status] ?? { label: a.status, cls: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
              const progress = a.amount > 0 ? (a.recoveredAmount / a.amount) * 100 : 0;
              return (
                <div key={`mob-adv-${a.id}`} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">{a.reason ?? "Advance"}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">{formatDate(a.advanceDate)}</p>
                    </div>
                    <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-md border font-semibold ${s.cls}`}>
                      {s.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div>
                      <p className="text-[10px] font-sans uppercase tracking-wider text-slate-400 dark:text-slate-500">Amount</p>
                      <p className="font-bold text-rose-600 dark:text-rose-400 mt-0.5">{formatCurrency(a.amount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-sans uppercase tracking-wider text-slate-400 dark:text-slate-500">Recovered</p>
                      <p className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">{formatCurrency(a.recoveredAmount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-sans uppercase tracking-wider text-slate-400 dark:text-slate-500">Balance</p>
                      <p className={`font-bold mt-0.5 ${a.balanceAmount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {a.balanceAmount > 0 ? formatCurrency(a.balanceAmount) : "Nil"}
                      </p>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${progress}%` }} />
                  </div>
                  {a.notes && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{a.notes}</p>}
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  {["Date", "Reason", "Amount", "Recovered", "Balance", "Status"].map((h) => (
                    <th key={h} className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {advances.sort((a, b) => new Date(b.advanceDate).getTime() - new Date(a.advanceDate).getTime()).map((a) => {
                  const s = ADVANCE_STATUS[a.status] ?? { label: a.status, cls: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
                  const progress = a.amount > 0 ? (a.recoveredAmount / a.amount) * 100 : 0;
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3.5 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatDate(a.advanceDate)}
                      </td>
                      <td className="px-3.5 py-3 text-xs text-slate-900 dark:text-slate-100 font-medium">
                        {a.reason ?? "—"}
                        {a.notes && <span className="block text-[11px] text-slate-400 dark:text-slate-500 font-normal">{a.notes}</span>}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                        {formatCurrency(a.amount)}
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">{formatCurrency(a.recoveredAmount)}</p>
                        {/* Progress bar */}
                        <div className="h-1 bg-slate-200 dark:bg-slate-800 rounded-full mt-1 w-20 overflow-hidden">
                          <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${progress}%` }} />
                        </div>
                      </td>
                      <td className={`px-3.5 py-3 text-xs font-mono tabular-nums font-bold ${a.balanceAmount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {a.balanceAmount > 0 ? formatCurrency(a.balanceAmount) : "Nil"}
                      </td>
                      <td className="px-3.5 py-3">
                        <span className={`text-[11px] px-2 py-0.5 rounded-md border font-semibold ${s.cls}`}>
                          {s.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Bonuses Tab ──────────────────────────────────────────────────────────────

function BonusesTab({ bonuses, ytdBonus, currentYear }: {
  bonuses: Bonus[];
  ytdBonus: number;
  currentYear: number;
}) {
  const totalAllTime = bonuses.reduce((s, b) => s + b.amount, 0);

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: `YTD ${currentYear}`,    val: formatCurrency(ytdBonus),    accent: "#D97706", cls: "text-amber-600 dark:text-amber-400" },
          { label: "All Time Total",         val: formatCurrency(totalAllTime), accent: "#7C3AED", cls: "text-violet-600 dark:text-violet-400" },
          { label: "Total Bonuses",          val: bonuses.length,               accent: "#10B981", cls: "text-emerald-600 dark:text-emerald-400" },
        ].map(({ label, val, accent, cls }) => (
          <div key={label} className="rounded-lg px-4 py-3 text-center bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-t-2"
            style={{ borderTopColor: accent }}>
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1 text-slate-500 dark:text-slate-400">{label}</p>
            <p className={`text-xl font-bold font-mono tabular-nums ${cls}`}>{val}</p>
          </div>
        ))}
      </div>

      {bonuses.length === 0 ? (
        <div className="py-16 text-center rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <Gift className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
          <p className="text-xs text-slate-500 dark:text-slate-400">No bonuses on record yet</p>
        </div>
      ) : (
        <div className="rounded-lg overflow-hidden bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          {/* Mobile Vertical Cards (< 768px) */}
          <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
            {[...bonuses].sort((a, b) => new Date(b.bonusDate).getTime() - new Date(a.bonusDate).getTime()).map((b) => (
              <div key={`mob-bon-${b.id}`} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
                      {b.reason ?? "Bonus"}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                      {MONTHS[(b.month ?? 1) - 1]} {b.year} · {formatDate(b.bonusDate)}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300">
                    {formatCurrency(b.amount)}
                  </span>
                </div>
                {b.remarks && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{b.remarks}</p>}
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  {["Date", "Month", "Reason", "Remarks", "Amount"].map((h) => (
                    <th key={h} className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bonuses.sort((a, b) => new Date(b.bonusDate).getTime() - new Date(a.bonusDate).getTime()).map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(b.bonusDate)}</td>
                    <td className="px-3.5 py-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {MONTHS[(b.month ?? 1) - 1]} {b.year}
                    </td>
                    <td className="px-3.5 py-3 text-xs text-slate-800 dark:text-slate-200">{b.reason ?? "—"}</td>
                    <td className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">{b.remarks ?? "—"}</td>
                    <td className="px-3.5 py-3">
                      <span className="text-xs font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-2 py-0.5 rounded-md inline-block">
                        {formatCurrency(b.amount)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── My Requests Tab (Employee Request Workflow) ──────────────────────────

function MyRequestsTab({
  initialRequests,
  employeeId
}: {
  initialRequests: SalaryPaymentRequest[];
  employeeId: string;
}) {
  const [requestsList, setRequestsList] = useState<SalaryPaymentRequest[]>(initialRequests);
  const [reqType, setReqType] = useState<"ADVANCE" | "BONUS" | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [advanceDate, setAdvanceDate] = useState(new Date().toISOString().split("T")[0]);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const pendingCount = requestsList.filter(r => r.status === "PENDING" || r.status === "MANAGER_APPROVED").length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqType) return;
    const numAmt = Number(amount);
    if (!numAmt || numAmt <= 0) {
      setError("Please enter a valid amount");
      return;
    }
    if (!reason.trim()) {
      setError("Please enter a reason/remarks");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      const fd = new FormData();
      fd.append("type", reqType);
      fd.append("employeeId", employeeId);
      fd.append("amount", String(numAmt));
      fd.append("remarks", remarks || reason);

      if (reqType === "ADVANCE") {
        fd.append("advanceDate", advanceDate);
        fd.append("reason", reason);
      } else {
        fd.append("bonusDate", new Date().toISOString());
        fd.append("reason", reason);
        fd.append("month", String(month));
        fd.append("year", String(year));
      }

      const res = await createSalaryRequest(fd);
      if (res.error) {
        setError(res.error);
      } else if (res.request) {
        setSuccess(true);
        // Reset form
        setAmount("");
        setReason("");
        setRemarks("");
        setReqType(null);
        // Add new request to list
        setRequestsList([res.request as unknown as SalaryPaymentRequest, ...requestsList]);
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusDetails = (status: string) => {
    switch (status) {
      case "PENDING":
        return { label: "⏳ Pending Manager Approval", cls: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60" };
      case "MANAGER_APPROVED":
        return { label: "⏳ Manager Approved (Pending Admin)", cls: "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" };
      case "APPROVED":
        return { label: "✓ Approved & Paid", cls: "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" };
      case "REJECTED":
        return { label: "✗ Rejected", cls: "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60" };
      default:
        return { label: status, cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-5">
      {/* Left: Request Submission Form */}
      <div className="lg:col-span-1 space-y-4">
        <div className="rounded-lg p-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold mb-4 text-slate-900 dark:text-white">New Request</h3>

          {pendingCount > 0 && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-md mb-4 text-xs bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>You have {pendingCount} pending request(s) awaiting approval.</span>
            </div>
          )}

          {!reqType ? (
            <div className="space-y-2.5">
              <button
                onClick={() => { setReqType("ADVANCE"); setError(null); setSuccess(false); }}
                className="w-full flex items-center justify-between p-4 rounded-lg text-left border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-all group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-md flex items-center justify-center bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/50 text-rose-600 dark:text-rose-400">
                    <Coins className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Request Advance (Udhari)</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Borrow salary in advance</p>
                  </div>
                </div>
                <Plus className="w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors" />
              </button>

              <button
                onClick={() => { setReqType("BONUS"); setError(null); setSuccess(false); }}
                className="w-full flex items-center justify-between p-4 rounded-lg text-left border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 hover:border-violet-500 hover:bg-violet-50/40 dark:hover:bg-violet-950/20 transition-all group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-md flex items-center justify-center bg-violet-50 dark:bg-violet-950/40 border border-violet-200/70 dark:border-violet-800/50 text-violet-600 dark:text-violet-400">
                    <Gift className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Request Bonus</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Special bonus request</p>
                  </div>
                </div>
                <Plus className="w-4 h-4 text-slate-400 group-hover:text-violet-500 transition-colors" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 mb-2">
                <span className={`text-xs font-bold uppercase tracking-wider ${reqType === "ADVANCE" ? "text-rose-600 dark:text-rose-400" : "text-violet-600 dark:text-violet-400"}`}>
                  {reqType === "ADVANCE" ? "💰 Requesting Advance" : "🎁 Requesting Bonus"}
                </span>
                <button
                  type="button"
                  onClick={() => setReqType(null)}
                  className="text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-md text-xs bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">Requested Amount (₹) *</label>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 5000"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                  required
                />
              </div>

              {reqType === "ADVANCE" ? (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">Expected Date *</label>
                  <CalendarPicker
                    value={advanceDate}
                    onChange={setAdvanceDate}
                    allowFuture
                    clearable={false}
                    className="w-full"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">Month *</label>
                    <select
                      value={month}
                      onChange={(e) => setMonth(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                    >
                      {Array.from({ length: 12 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>{new Date(2000, i).toLocaleString('default', { month: 'short' })}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">Year *</label>
                    <select
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                    >
                      {[new Date().getFullYear(), new Date().getFullYear() + 1].map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">Reason / Explanation *</label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain why you are raising this request..."
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs outline-none resize-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">Remarks (Optional)</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Any additional remarks"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className={`w-full py-2 rounded-md text-xs font-semibold text-white transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  reqType === "ADVANCE" ? "bg-rose-600 hover:bg-rose-700" : "bg-violet-600 hover:bg-violet-700"
                }`}
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit Request
              </button>
            </form>
          )}

          {success && (
            <div className="mt-4 p-3.5 rounded-md text-center text-xs font-medium bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300">
              <Check className="w-5 h-5 mx-auto mb-1 text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/50 rounded-full p-0.5" />
              Request submitted successfully!
            </div>
          )}
        </div>
      </div>

      {/* Right: Requests List & Pipeline */}
      <div className="lg:col-span-2 space-y-4">
        <div className="rounded-lg p-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold mb-4 text-slate-900 dark:text-white">Request History &amp; Approval Pipeline</h3>

          {requestsList.length === 0 ? (
            <div className="text-center py-16">
              <FileText className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs text-slate-500 dark:text-slate-400">No requests submitted yet.</p>
              <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">Any bonus or advance requests you submit will appear here.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {requestsList.map((req) => {
                const statusMeta = getStatusDetails(req.status);
                return (
                  <div
                    key={req.id}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 transition-all"
                  >
                    {/* Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${
                            req.type === "ADVANCE"
                              ? "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
                              : "bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/60"
                          }`}>
                            {req.type}
                          </span>
                          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(req.amount)}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono tabular-nums mt-1 text-slate-400 dark:text-slate-500">
                          Submitted: {formatDate(req.createdAt)}
                        </p>
                      </div>

                      <span className={`text-[11px] px-2.5 py-0.5 rounded-md border font-semibold ${statusMeta.cls}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Details */}
                    <div className="text-xs mb-4 space-y-1.5 p-3 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                      <p className="text-slate-700 dark:text-slate-200">
                        <strong>Reason:</strong> {req.remarks || "No reason specified"}
                      </p>
                      {req.type === "BONUS" && req.month && req.year && (
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <strong className="font-sans">Period:</strong> {new Date(2000, req.month - 1).toLocaleString('default', { month: 'short' })} {req.year}
                        </p>
                      )}
                    </div>

                    {/* Visual 3-Step Approval Pipeline */}
                    <div className="border-t border-slate-200 dark:border-slate-800 pt-4 mt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider mb-3 text-slate-500 dark:text-slate-400">Approval Pipeline</p>

                      <div className="grid grid-cols-3 gap-2 relative">
                        {/* Connecting Line */}
                        <div className="absolute top-3.5 left-6 right-6 h-[2px] bg-slate-200 dark:bg-slate-700 z-0 font-sans"></div>

                        {/* Step 1: Submitted */}
                        <div className="flex flex-col items-center text-center z-10">
                          <div className="w-7 h-7 rounded-full flex items-center justify-center bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-2 border-white dark:border-slate-900">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                          <span className="text-[10px] font-bold mt-1.5 text-emerald-600 dark:text-emerald-400">Submitted</span>
                          <span className="text-[9px] text-slate-400 dark:text-slate-500">by you</span>
                        </div>

                        {/* Step 2: Manager Review */}
                        <div className="flex flex-col items-center text-center z-10">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 ${
                            req.status === "REJECTED" && !req.reviewedBy && req.managerReviewedBy
                              ? "bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400"
                              : req.status === "MANAGER_APPROVED" || req.status === "APPROVED"
                                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400"
                                : "bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400"
                          }`}>
                            {req.status === "REJECTED" && !req.reviewedBy && req.managerReviewedBy ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : req.status === "MANAGER_APPROVED" || req.status === "APPROVED" ? (
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 animate-pulse" />
                            )}
                          </div>
                          <span className={`text-[10px] font-bold mt-1.5 ${
                            req.status === "REJECTED" && !req.reviewedBy && req.managerReviewedBy
                              ? "text-rose-600 dark:text-rose-400"
                              : req.status === "MANAGER_APPROVED" || req.status === "APPROVED"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                          }`}>Manager Approval</span>
                          <span className="text-[9px] truncate max-w-[90px] text-slate-400 dark:text-slate-500">
                            {req.managerReviewedBy?.name || "Awaiting Review"}
                          </span>
                        </div>

                        {/* Step 3: Admin Approval */}
                        <div className="flex flex-col items-center text-center z-10">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 ${
                            req.status === "APPROVED"
                              ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400"
                              : req.status === "REJECTED" && req.reviewedBy
                                ? "bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500"
                          }`}>
                            {req.status === "APPROVED" ? (
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            ) : req.status === "REJECTED" && req.reviewedBy ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : (
                              <Clock className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <span className={`text-[10px] font-bold mt-1.5 ${
                            req.status === "APPROVED"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : req.status === "REJECTED" && req.reviewedBy
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-slate-500 dark:text-slate-400"
                          }`}>Admin Approval</span>
                          <span className="text-[9px] truncate max-w-[90px] text-slate-400 dark:text-slate-500">
                            {req.reviewedBy?.name || "Awaiting Review"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Review Notes Callouts */}
                    {req.managerReviewNote && (
                      <div className={`mt-3 p-2.5 rounded-md text-xs border ${
                        req.status === "REJECTED"
                          ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-300"
                          : "bg-slate-50 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                      }`}>
                        <strong>Manager Note:</strong> {req.managerReviewNote}
                      </div>
                    )}
                    {req.reviewNote && (
                      <div className={`mt-2 p-2.5 rounded-md text-xs border ${
                        req.status === "REJECTED"
                          ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-300"
                          : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300"
                      }`}>
                        <strong>Admin Note:</strong> {req.reviewNote}
                      </div>
                    )}

                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
