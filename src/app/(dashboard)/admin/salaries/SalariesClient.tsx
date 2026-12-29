"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { formatCurrency, formatDate, ROLE_LABELS } from "@/lib/utils";
import {
  Plus, Wallet, Trash2, Users, AlertCircle, Gift,
  BadgeIndianRupee, ArrowDownCircle, RotateCcw, Settings,
  CheckCircle2, Clock, XCircle, Send, ShieldCheck,
} from "lucide-react";
import {
  createSalaryDrawing, deleteSalaryDrawing,
  createAdvance, deleteAdvance, recoverAdvance,
  createBonus, deleteBonus,
  setSalaryProfile,
} from "@/app/actions/salaries";
import {
  createSalaryRequest,
  approveSalaryRequest,
  rejectSalaryRequest,
} from "@/app/actions/salary-requests";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Drawing {
  id: string;
  date: Date | string;
  type: string;
  amount: number;
  month: number;
  year: number;
  remarks: string | null;
  employeeId: string;
  employee: { name: string; role: string };
}

interface Advance {
  id: string;
  advanceDate: Date | string;
  amount: number;
  recoveredAmount: number;
  balanceAmount: number;
  status: string;
  reason: string | null;
  notes: string | null;
  employee: { name: string; role: string };
  employeeId: string;
}

interface Bonus {
  id: string;
  bonusDate: Date | string;
  amount: number;
  month: number;
  year: number;
  reason: string | null;
  remarks: string | null;
  employee: { name: string; role: string };
  employeeId: string;
}

interface Profile {
  id: string;
  employeeId: string;
  monthlySalary: number;
  effectiveFrom: Date | string;
  notes: string | null;
  employee: { id: string; name: string; role: string; isActive: boolean };
}

interface SalaryRequest {
  id: string;
  type: string;
  amount: number;
  month: number | null;
  year: number | null;
  status: string;
  remarks: string | null;
  reviewNote: string | null;
  managerReviewNote: string | null;
  managerReviewedAt: Date | string | null;
  requestData: Record<string, unknown>;
  employeeId: string;
  employee: { name: string; role: string };
  requestedBy: { name: string; role: string };
  reviewedBy: { name: string } | null;
  managerReviewedBy: { name: string } | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface Staff {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
}

export interface SalariesClientProps {
  initialDrawings: Drawing[];
  initialAdvances: Advance[];
  initialBonuses: Bonus[];
  initialProfiles: Profile[];
  initialRequests: SalaryRequest[];
  staff: Staff[];
  currentMonth: number;
  currentYear: number;
  userRole: string;
  userId: string;
  attendance?: any[];
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const TABS_ADMIN = ["Payroll Overview","Salary History","Advances / Udhari","Bonuses","Salary Profiles","Approvals"] as const;
const TABS_MANAGER = ["Payroll Overview","Salary History","Advances / Udhari","Bonuses","Salary Profiles","My Requests"] as const;

const TYPE_COLORS: Record<string, string> = {
  SALARY: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60",
  DRAWING: "bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800/60",
  ADVANCE: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60",
  ADVANCE_RECOVERY: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60",
  BONUS: "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60",
  DEDUCTION: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60",
};

const ADVANCE_STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60",
  PARTIAL: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60",
  RECOVERED: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60",
};

const REQUEST_STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60",
  MANAGER_APPROVED: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60",
  APPROVED: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60",
  REJECTED: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60",
};

// ─── Main Component ───────────────────────────────────────────────────────────

export function SalariesClient({
  initialDrawings, initialAdvances, initialBonuses,
  initialProfiles, initialRequests,
  staff, currentMonth, currentYear, userRole, userId,
  attendance = [],
}: SalariesClientProps) {
  const isAdmin = userRole === "ADMIN";
  const TABS = isAdmin ? TABS_ADMIN : TABS_MANAGER;

  const [activeTab, setActiveTab] = useState<string>(TABS[0]);
  const { isTabAllowed } = useTabAccess("salaries");
  const visibleSalaryTabs = TABS.filter((t) =>
    isTabAllowed(t === "My Requests" ? "Approvals" : t)
  );
  const salaryNoTabsPermitted = visibleSalaryTabs.length === 0;
  const effectiveSalaryTab = visibleSalaryTabs.includes(activeTab as any)
    ? activeTab
    : (visibleSalaryTabs[0] ?? activeTab);
  useEffect(() => {
    if (!salaryNoTabsPermitted && effectiveSalaryTab !== activeTab) {
      setActiveTab(effectiveSalaryTab);
    }
  }, [salaryNoTabsPermitted, effectiveSalaryTab, activeTab]);
  const [drawings, setDrawings] = useState(initialDrawings);
  const [advances, setAdvances] = useState(initialAdvances);
  const [bonuses, setBonuses] = useState(initialBonuses);
  const [profiles, setProfiles] = useState(initialProfiles);
  const [requests, setRequests] = useState(initialRequests);

  const [selMonth, setSelMonth] = useState(currentMonth);
  const [selYear, setSelYear] = useState(currentYear);

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">Salaries &amp; Drawings</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isAdmin
              ? "Manage payroll, approve requests, and process payments"
              : "Submit salary requests for admin approval"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={selMonth} onChange={(e) => setSelMonth(Number(e.target.value))}
            className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-medium focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select value={selYear} onChange={(e) => setSelYear(Number(e.target.value))}
            className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono font-medium focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
            {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {/* Tabs */}
      {salaryNoTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Salaries & Drawings" />
      ) : (
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {visibleSalaryTabs.map((tab) => {
          const isApprovalTab = tab === "Approvals" || tab === "My Requests";
          return (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)}
              className={`relative px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                effectiveSalaryTab === tab
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}>
              {tab}
              {isApprovalTab && pendingCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 bg-rose-600 text-white text-[10px] font-mono font-bold rounded-full">
                  {pendingCount > 9 ? "9+" : pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
      )}

      {/* Tab content */}
      {!salaryNoTabsPermitted && effectiveSalaryTab === "Payroll Overview" && (
        <PayrollOverview
          staff={staff} profiles={profiles} drawings={drawings}
          advances={advances} bonuses={bonuses}
          month={selMonth} year={selYear} isAdmin={isAdmin}
          onDrawingAdded={(d) => setDrawings((prev) => [d, ...prev])}
          onAdvanceUpdated={(a) => setAdvances((prev) => prev.map((x) => (x.id === a.id ? a : x)))}
          onRequestAdded={(r) => setRequests((prev) => [r, ...prev])}
          attendance={attendance}
        />
      )}

      {!salaryNoTabsPermitted && effectiveSalaryTab === "Salary History" && (
        <SalaryHistory
          drawings={drawings} staff={staff} isAdmin={isAdmin}
          month={selMonth} year={selYear}
          onDelete={(id) => setDrawings((prev) => prev.filter((d) => d.id !== id))}
        />
      )}

      {!salaryNoTabsPermitted && effectiveSalaryTab === "Advances / Udhari" && (
        <AdvancesTab
          advances={advances} staff={staff} isAdmin={isAdmin}
          onAdvanceAdded={(a) => setAdvances((prev) => [a, ...prev])}
          onAdvanceUpdated={(a) => setAdvances((prev) => prev.map((x) => (x.id === a.id ? a : x)))}
          onAdvanceDeleted={(id) => setAdvances((prev) => prev.filter((a) => a.id !== id))}
          onRequestAdded={(r) => setRequests((prev) => [r, ...prev])}
        />
      )}

      {!salaryNoTabsPermitted && effectiveSalaryTab === "Bonuses" && (
        <BonusesTab
          bonuses={bonuses} staff={staff} isAdmin={isAdmin}
          month={selMonth} year={selYear}
          onBonusAdded={(b) => setBonuses((prev) => [b, ...prev])}
          onBonusDeleted={(id) => setBonuses((prev) => prev.filter((b) => b.id !== id))}
          onRequestAdded={(r) => setRequests((prev) => [r, ...prev])}
        />
      )}

      {!salaryNoTabsPermitted && effectiveSalaryTab === "Salary Profiles" && (
        <SalaryProfilesTab
          profiles={profiles} staff={staff} isAdmin={isAdmin}
          onProfileUpdated={(p) =>
            setProfiles((prev) => {
              const idx = prev.findIndex((x) => x.employeeId === p.employeeId);
              if (idx >= 0) { const next = [...prev]; next[idx] = p; return next; }
              return [p, ...prev];
            })
          }
        />
      )}

      {!salaryNoTabsPermitted && (effectiveSalaryTab === "Approvals" || effectiveSalaryTab === "My Requests") && (
        <ApprovalsTab
          requests={requests} isAdmin={isAdmin}
          onRequestUpdated={(updated) =>
            setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
          }
        />
      )}
    </div>
  );
}

// ─── Tab 1: Payroll Overview ──────────────────────────────────────────────────

function PayrollOverview({
  staff, profiles, drawings, advances, bonuses,
  month, year, isAdmin, onDrawingAdded, onAdvanceUpdated, onRequestAdded,
  attendance,
}: {
  staff: Staff[];
  profiles: Profile[];
  drawings: Drawing[];
  advances: Advance[];
  bonuses: Bonus[];
  month: number;
  year: number;
  isAdmin: boolean;
  onDrawingAdded: (d: Drawing) => void;
  onAdvanceUpdated: (a: Advance) => void;
  onRequestAdded: (r: SalaryRequest) => void;
  attendance: any[];
}) {
  const [payModal, setPayModal] = useState<Staff | null>(null);

  const employeeSummaries = useMemo(() => {
    return staff.filter((s) => s.role !== "SYSTEM_ADMIN").map((emp) => {
      const profile = profiles.find((p) => p.employeeId === emp.id);
      const monthDrawings = drawings.filter(
        (d) => d.month === month && d.year === year && d.employeeId === emp.id
      );
      const salaryPaid = monthDrawings.filter((d) => d.type === "SALARY").reduce((s, d) => s + d.amount, 0);
      const recoveryThisMonth = monthDrawings.filter((d) => d.type === "ADVANCE_RECOVERY").reduce((s, d) => s + d.amount, 0);
      const bonusThisMonth = bonuses.filter((b) => b.month === month && b.year === year && b.employeeId === emp.id).reduce((s, b) => s + b.amount, 0);
      const pendingAdvance = advances.filter((a) => a.employeeId === emp.id && (a.status === "PENDING" || a.status === "PARTIAL")).reduce((s, a) => s + a.balanceAmount, 0);
      const baseSalary = profile?.monthlySalary ?? 0;

      // Geolocation / Attendance deduction calculation
      const empAttendance = attendance.filter((att) => {
        const d = new Date(att.date);
        return d.getMonth() + 1 === month && d.getFullYear() === year && att.employeeId === emp.id;
      });
      const absentCount = empAttendance.filter((a) => a.status === "ABSENT").length;
      const halfDayCount = empAttendance.filter((a) => a.status === "HALF_DAY").length;
      const totalDaysInMonth = new Date(year, month, 0).getDate();
      const dailyRate = baseSalary / totalDaysInMonth;
      const deduction = Math.round(dailyRate * absentCount + dailyRate * 0.5 * halfDayCount);

      const netPayable = Math.max(0, baseSalary + bonusThisMonth - deduction - salaryPaid - recoveryThisMonth);
      const isPaid = baseSalary > 0 && salaryPaid >= (baseSalary - deduction);
      return { emp, profile, baseSalary, salaryPaid, recoveryThisMonth, bonusThisMonth, pendingAdvance, deduction, absentCount, halfDayCount, netPayable, isPaid };
    });
  }, [staff, profiles, drawings, advances, bonuses, month, year, attendance]);

  const totals = useMemo(() => ({
    totalPayable: employeeSummaries.reduce((s, e) => s + e.baseSalary + e.bonusThisMonth, 0),
    totalPaid: employeeSummaries.reduce((s, e) => s + e.salaryPaid, 0),
    totalAdvances: advances.filter((a) => a.status !== "RECOVERED").reduce((s, a) => s + a.balanceAmount, 0),
    totalBonus: employeeSummaries.reduce((s, e) => s + e.bonusThisMonth, 0),
  }), [employeeSummaries, advances]);

  async function handleExportPayrollPDF() {
    const agency = await getClientAgencyHeader();
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Monthly Payroll & Salary Sheet - ${monthLabel}`,
      subtitle: `${employeeSummaries.length} Employees`,
      filename: `Payroll_${MONTH_NAMES[month - 1]}_${year}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Payable", value: pdfCurrency(totals.totalPayable), tone: "info" },
        { label: "Total Paid", value: pdfCurrency(totals.totalPaid), tone: "positive" },
        { label: "Advances Outstanding", value: pdfCurrency(totals.totalAdvances), tone: "negative" },
        { label: "Bonuses", value: pdfCurrency(totals.totalBonus), tone: "warning" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Employee", "Role", "Base Salary", "Bonus", "Abs/Half Ded.", "Adv. Bal.", "Paid", "Net Remaining", "Status"]],
          body: employeeSummaries.map((e) => [
            e.emp.name,
            ROLE_LABELS[e.emp.role] ?? e.emp.role,
            pdfCurrency(e.baseSalary),
            pdfCurrency(e.bonusThisMonth),
            pdfCurrency(e.deduction),
            pdfCurrency(e.pendingAdvance),
            pdfCurrency(e.salaryPaid),
            pdfCurrency(Math.max(0, e.netPayable)),
            e.baseSalary === 0 ? "No Profile" : e.isPaid ? "Paid" : e.salaryPaid > 0 ? "Partial" : "Pending",
          ]),
          foot: [[
            "TOTAL",
            `${pdfInt(employeeSummaries.length)} staff`,
            pdfCurrency(employeeSummaries.reduce((s, e) => s + e.baseSalary, 0)),
            pdfCurrency(totals.totalBonus),
            pdfCurrency(employeeSummaries.reduce((s, e) => s + e.deduction, 0)),
            pdfCurrency(employeeSummaries.reduce((s, e) => s + e.pendingAdvance, 0)),
            pdfCurrency(totals.totalPaid),
            pdfCurrency(employeeSummaries.reduce((s, e) => s + Math.max(0, e.netPayable), 0)),
            "",
          ]],
          columnStyles: {
            2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" },
            5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right", fontStyle: "bold" },
          },
        },
      ],
      signatures: ["Prepared By", "Manager", "Owner / Admin"],
    });
  }

  async function handleExportPayrollExcel() {
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
    await exportSheetsToExcel(`Payroll_${MONTH_NAMES[month - 1]}_${year}.xlsx`, [
      {
        name: "Monthly Payroll",
        title: `Staff Payroll Register - ${monthLabel}`,
        orientation: "landscape",
        kpis: [
          { label: "Total Payable", value: totals.totalPayable, type: "currency" },
          { label: "Total Paid", value: totals.totalPaid, type: "currency" },
          { label: "Advances Outstanding", value: totals.totalAdvances, type: "currency" },
        ],
        columns: [
          { header: "Employee", key: "name", type: "text", width: 24 },
          { header: "Role", key: "role", type: "text" },
          { header: "Base Salary", key: "baseSalary", type: "currency", sumTotal: true },
          { header: "Bonus", key: "bonus", type: "currency", sumTotal: true },
          { header: "Deduction", key: "deduction", type: "currency", sumTotal: true },
          { header: "Adv. Recovery", key: "recovery", type: "currency", sumTotal: true },
          { header: "Advance Balance", key: "pendingAdvance", type: "currency", sumTotal: true },
          { header: "Paid", key: "salaryPaid", type: "currency", sumTotal: true },
          { header: "Net Remaining", key: "netRemaining", type: "currency", sumTotal: true },
          { header: "Status", key: "status", type: "text" },
        ],
        rows: employeeSummaries.map((e) => ({
          name: e.emp.name,
          role: ROLE_LABELS[e.emp.role] ?? e.emp.role,
          baseSalary: e.baseSalary,
          bonus: e.bonusThisMonth,
          deduction: e.deduction,
          recovery: e.recoveryThisMonth,
          pendingAdvance: e.pendingAdvance,
          salaryPaid: e.salaryPaid,
          netRemaining: Math.max(0, e.netPayable),
          status: e.baseSalary === 0 ? "No Profile" : e.isPaid ? "Paid" : e.salaryPaid > 0 ? "Partial" : "Pending",
        })),
      },
    ]);
  }

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <SummaryCard icon={<BadgeIndianRupee className="w-4 h-4 text-blue-600 dark:text-blue-400" />} label="Total Payable" value={formatCurrency(totals.totalPayable)} color="blue" />
        <SummaryCard icon={<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />} label="Total Paid" value={formatCurrency(totals.totalPaid)} color="green" />
        <SummaryCard icon={<AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />} label="Advances Outstanding" value={formatCurrency(totals.totalAdvances)} color="red" />
        <SummaryCard icon={<Gift className="w-4 h-4 text-violet-600 dark:text-violet-400" />} label={`Bonuses (${MONTHS[month-1]})`} value={formatCurrency(totals.totalBonus)} color="purple" />
      </div>

      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            <h2 className="font-semibold text-slate-900 dark:text-white text-sm">Payroll — {MONTH_NAMES[month - 1]} {year}</h2>
            <span className="text-xs font-mono text-slate-400 dark:text-slate-500">({staff.length} employees)</span>
          </div>
          <ExportActions
            onExportPDF={handleExportPayrollPDF}
            onExportExcel={handleExportPayrollExcel}
            pdfLabel="Payroll PDF"
            excelLabel="Payroll Excel"
            disabled={employeeSummaries.length === 0}
          />
        </div>
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {employeeSummaries.map(({ emp, profile, baseSalary, salaryPaid, bonusThisMonth, pendingAdvance, deduction, netPayable, isPaid }) => (
            <div key={`mob-pay-${emp.id}`} className="p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{emp.name}</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {ROLE_LABELS[emp.role] ?? emp.role}
                    {!profile && <span className="text-amber-600 dark:text-amber-400 ml-1.5 font-medium">· Salary not configured</span>}
                  </p>
                </div>
                {baseSalary === 0 ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shrink-0">No Profile</span>
                ) : isPaid ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0">Paid</span>
                ) : salaryPaid > 0 ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 shrink-0">Partial</span>
                ) : (
                  <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 shrink-0">Pending</span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                <div>
                  <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Base</p>
                  <p className="font-medium text-slate-900 dark:text-slate-200">{baseSalary > 0 ? formatCurrency(baseSalary) : "—"}</p>
                </div>
                <div>
                  <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Paid</p>
                  <p className="font-medium text-emerald-600 dark:text-emerald-400">{salaryPaid > 0 ? formatCurrency(salaryPaid) : "—"}</p>
                </div>
                <div>
                  <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Remaining</p>
                  <p className={`font-bold ${netPayable > 0 ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {baseSalary > 0 ? formatCurrency(Math.max(0, netPayable)) : "—"}
                  </p>
                </div>
                {bonusThisMonth > 0 && (
                  <div>
                    <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Bonus</p>
                    <p className="font-medium text-violet-600 dark:text-violet-400">+{formatCurrency(bonusThisMonth)}</p>
                  </div>
                )}
                {deduction > 0 && (
                  <div>
                    <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Deduction</p>
                    <p className="font-medium text-rose-600 dark:text-rose-400">-{formatCurrency(deduction)}</p>
                  </div>
                )}
                {pendingAdvance > 0 && (
                  <div>
                    <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Advance Bal.</p>
                    <p className="font-medium text-rose-600 dark:text-rose-400">{formatCurrency(pendingAdvance)}</p>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setPayModal(emp)}
                  className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-md border transition cursor-pointer ${
                    isAdmin
                      ? "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60"
                      : "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60"
                  }`}
                >
                  {isAdmin ? <Plus className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  {isAdmin ? "Pay" : "Request"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Role</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Base Salary</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Bonus</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Deduction (Abs/Half)</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Advance Bal.</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Paid</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Net Remaining</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Status</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {employeeSummaries.map(({ emp, profile, baseSalary, salaryPaid, bonusThisMonth, pendingAdvance, deduction, absentCount, halfDayCount, netPayable, isPaid }) => (
                <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{emp.name}</div>
                    {!profile && <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">Salary not configured</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{ROLE_LABELS[emp.role] ?? emp.role}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {baseSalary > 0 ? formatCurrency(baseSalary) : <span className="text-slate-400 dark:text-slate-500">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {bonusThisMonth > 0 ? <span className="text-violet-600 dark:text-violet-400 font-medium">+{formatCurrency(bonusThisMonth)}</span> : <span className="text-slate-400 dark:text-slate-500">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {deduction > 0 ? (
                      <span className="text-rose-600 dark:text-rose-400 font-medium" title={`${absentCount} Absent, ${halfDayCount} Half Day`}>
                        -{formatCurrency(deduction)}
                      </span>
                    ) : <span className="text-slate-400 dark:text-slate-500">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {pendingAdvance > 0 ? <span className="text-rose-600 dark:text-rose-400 font-medium">{formatCurrency(pendingAdvance)}</span> : <span className="text-slate-400 dark:text-slate-500">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                    {salaryPaid > 0 ? formatCurrency(salaryPaid) : <span className="text-slate-400 dark:text-slate-500">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                    <span className={netPayable > 0 ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}>
                      {baseSalary > 0 ? formatCurrency(Math.max(0, netPayable)) : "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {baseSalary === 0 ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">No Profile</span>
                    ) : isPaid ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">Paid</span>
                    ) : salaryPaid > 0 ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">Partial</span>
                    ) : (
                      <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">Pending</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button type="button" onClick={() => setPayModal(emp)}
                      className={`inline-flex items-center gap-1 mx-auto text-xs font-semibold px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                        isAdmin
                          ? "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                          : "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                      }`}>
                      {isAdmin ? <Plus className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                      {isAdmin ? "Pay" : "Request"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {payModal && (
        <PaySalaryModal
          emp={payModal} month={month} year={year} isAdmin={isAdmin}
          profile={profiles.find((p) => p.employeeId === payModal.id)}
          pendingAdvances={advances.filter((a) => a.employeeId === payModal.id && (a.status === "PENDING" || a.status === "PARTIAL"))}
          onClose={() => setPayModal(null)}
          onDirectSuccess={(drawing, updatedAdvances) => {
            onDrawingAdded(drawing);
            updatedAdvances.forEach((a) => onAdvanceUpdated(a));
            setPayModal(null);
          }}
          onRequestSuccess={(req) => { onRequestAdded(req); setPayModal(null); }}
        />
      )}
    </>
  );
}

// ─── Pay Salary Modal (admin = direct, manager = request) ─────────────────────

function PaySalaryModal({
  emp, month, year, profile, pendingAdvances, isAdmin, onClose, onDirectSuccess, onRequestSuccess,
}: {
  emp: Staff;
  month: number;
  year: number;
  profile?: Profile;
  pendingAdvances: Advance[];
  isAdmin: boolean;
  onClose: () => void;
  onDirectSuccess: (d: Drawing, updated: Advance[]) => void;
  onRequestSuccess: (r: SalaryRequest) => void;
}) {
  const totalPendingAdv = pendingAdvances.reduce((s, a) => s + a.balanceAmount, 0);
  const [form, setForm] = useState({
    type: "SALARY",
    amount: profile?.monthlySalary ? String(profile.monthlySalary) : "",
    advanceRecoveryAmount: "0",
    remarks: "",
  });
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const baseAmount = Number(form.amount) || 0;
  const recovery = Math.min(Number(form.advanceRecoveryAmount) || 0, totalPendingAdv);
  const netDisburse = baseAmount - recovery;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!baseAmount || baseAmount <= 0) { setError("Valid amount required"); return; }
    if (recovery > totalPendingAdv) { setError(`Recovery cannot exceed pending balance of ${formatCurrency(totalPendingAdv)}`); return; }
    setError("");

    const fd = new FormData();
    fd.append("employeeId", emp.id);
    fd.append("type", form.type);
    fd.append("amount", String(baseAmount));
    fd.append("month", String(month));
    fd.append("year", String(year));
    fd.append("advanceRecoveryAmount", String(recovery));
    fd.append("remarks", form.remarks);

    startTransition(async () => {
      if (isAdmin) {
        const result = await createSalaryDrawing(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if (result.drawing) {
          let remaining = recovery;
          const updated: Advance[] = [];
          for (const adv of pendingAdvances) {
            if (remaining <= 0) break;
            const canRecover = Math.min(remaining, adv.balanceAmount);
            const newBalance = adv.balanceAmount - canRecover;
            updated.push({ ...adv, recoveredAmount: adv.recoveredAmount + canRecover, balanceAmount: newBalance, status: newBalance <= 0 ? "RECOVERED" : "PARTIAL" });
            remaining -= canRecover;
          }
          onDirectSuccess(result.drawing as unknown as Drawing, updated);
        }
      } else {
        const result = await createSalaryRequest(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if ("request" in result && result.request) onRequestSuccess(result.request as unknown as SalaryRequest);
      }
    });
  }

  return (
    <Modal open onClose={onClose}
      title={isAdmin ? `Pay Salary — ${emp.name}` : `Request Salary Payment — ${emp.name}`}
      size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isAdmin && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md px-3.5 py-2.5 flex items-start gap-2">
            <Send className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <p className="text-amber-800 dark:text-amber-300 text-xs">This request will be sent to admin for approval before payment is processed.</p>
          </div>
        )}
        {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}

        {totalPendingAdv > 0 && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-md px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-semibold text-xs mb-1">
              <AlertCircle className="w-4 h-4" /> Pending Advance (Udhari)
            </div>
            <p className="text-rose-700 dark:text-rose-300 text-xs">{emp.name} has <strong className="font-mono">{formatCurrency(totalPendingAdv)}</strong> outstanding. Enter recovery amount to deduct from this salary.</p>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Payment Type *</label>
          <div className="grid grid-cols-2 gap-2">
            {["SALARY", "DRAWING"].map((t) => (
              <button key={t} type="button" onClick={() => setForm({ ...form, type: t })}
                className={`py-2 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                  form.type === t
                    ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                }`}>
                {t === "SALARY" ? "Monthly Salary" : "Owner Drawing"}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Amount (₹) *
            {profile && <span className="ml-2 text-xs font-mono text-slate-400 dark:text-slate-500 font-normal">Base: {formatCurrency(profile.monthlySalary)}</span>}
          </label>
          <input type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00"
            className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>

        {totalPendingAdv > 0 && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Advance Recovery (₹)
              <span className="ml-2 text-xs font-mono text-slate-400 dark:text-slate-500 font-normal">Max: {formatCurrency(totalPendingAdv)}</span>
            </label>
            <input type="number" min="0" step="0.01" max={totalPendingAdv}
              inputMode="decimal"
              value={form.advanceRecoveryAmount}
              onChange={(e) => setForm({ ...form, advanceRecoveryAmount: e.target.value })}
              placeholder="0.00"
              className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
          </div>
        )}

        {baseAmount > 0 && (
          <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>{form.type === "SALARY" ? "Salary" : "Drawing"}</span>
              <span className="font-mono tabular-nums font-medium">{formatCurrency(baseAmount)}</span>
            </div>
            {recovery > 0 && (
              <div className="flex justify-between text-rose-600 dark:text-rose-400">
                <span>Advance Recovery</span>
                <span className="font-mono tabular-nums font-medium">− {formatCurrency(recovery)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700 pt-1.5 mt-1">
              <span>Net to Disburse</span>
              <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">{formatCurrency(Math.max(0, netDisburse))}</span>
            </div>
          </div>
        )}

        <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-md px-3.5 py-2 text-xs text-slate-500 dark:text-slate-400">
          Period: <span className="font-semibold text-slate-800 dark:text-slate-200">{MONTH_NAMES[month - 1]} {year}</span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Remarks</label>
          <input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            placeholder="e.g., June salary paid in full"
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
          <button type="submit" disabled={isPending}
            className={`px-4 py-2 rounded-md text-xs font-semibold text-white disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer ${
              isAdmin ? "bg-blue-600 hover:bg-blue-700" : "bg-amber-600 hover:bg-amber-700"
            }`}>
            {isPending ? "Saving..." : isAdmin ? "Save Payment" : <><Send className="w-3.5 h-3.5" /> Submit for Approval</>}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Tab 2: Salary History ────────────────────────────────────────────────────

function SalaryHistory({ drawings, staff, isAdmin, month, year, onDelete }: {
  drawings: Drawing[]; staff: Staff[]; isAdmin: boolean;
  month: number; year: number; onDelete: (id: string) => void;
}) {
  const [filterEmp, setFilterEmp] = useState("");
  const [filterMonth, setFilterMonth] = useState(String(month));
  const [filterYear, setFilterYear] = useState(String(year));
  const [filterType, setFilterType] = useState("");
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();

  const filtered = useMemo(() => drawings.filter((d) => {
    if (filterEmp && d.employeeId !== filterEmp) return false;
    if (filterMonth && d.month !== Number(filterMonth)) return false;
    if (filterYear && d.year !== Number(filterYear)) return false;
    if (filterType && d.type !== filterType) return false;
    return true;
  }), [drawings, filterEmp, filterMonth, filterYear, filterType]);

  const totals = useMemo(() => ({
    salary: filtered.filter((d) => d.type === "SALARY").reduce((s, d) => s + d.amount, 0),
    drawing: filtered.filter((d) => d.type === "DRAWING").reduce((s, d) => s + d.amount, 0),
    advance: filtered.filter((d) => d.type === "ADVANCE").reduce((s, d) => s + d.amount, 0),
    bonus: filtered.filter((d) => d.type === "BONUS").reduce((s, d) => s + d.amount, 0),
  }), [filtered]);

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Delete Salary Record",
      message: "Are you sure you want to delete this salary record?",
      confirmText: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteSalaryDrawing(id);
      if (result.success) onDelete(id);
    });
  }

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: "Salaries", amount: totals.salary, color: "text-blue-600 dark:text-blue-400", accent: "#2563EB" },
          { label: "Drawings", amount: totals.drawing, color: "text-orange-600 dark:text-orange-400", accent: "#EA580C" },
          { label: "Advances", amount: totals.advance, color: "text-rose-600 dark:text-rose-400", accent: "#E11D48" },
          { label: "Bonuses", amount: totals.bonus, color: "text-violet-600 dark:text-violet-400", accent: "#7C3AED" },
        ].map(({ label, amount, color, accent }) => (
          <div key={label} className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3" style={{ borderTopColor: accent }}>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
            <p className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${color}`}>{formatCurrency(amount)}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <select value={filterEmp} onChange={(e) => setFilterEmp(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Employees</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Months</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Years</option>
          {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={filterType} onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Types</option>
          {["SALARY","DRAWING","ADVANCE","ADVANCE_RECOVERY","BONUS","DEDUCTION"].map((t) => (
            <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
          ))}
        </select>
        <span className="ml-auto text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 self-center">{filtered.length} records</span>
      </div>
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <Wallet className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-400 dark:text-slate-500 text-xs">No records for selected filters</p>
            </div>
          ) : filtered.map((d) => (
            <div key={`mob-disb-${d.id}`} className="p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{d.employee.name}</p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{formatDate(d.date)} · {MONTHS[d.month - 1]} {d.year}</p>
                </div>
                <p className="font-bold font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100 shrink-0">{formatCurrency(d.amount)}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${TYPE_COLORS[d.type] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                  {d.type.replace(/_/g, " ")}
                </span>
                {isAdmin && (
                  <button type="button" onClick={() => handleDelete(d.id)} disabled={isPending} className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {d.remarks && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{d.remarks}</p>}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Date</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Type</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Period</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Amount</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Remarks</th>
                {isAdmin && <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Del</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={isAdmin ? 7 : 6} className="px-4 py-14 text-center">
                  <Wallet className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                  <p className="text-slate-400 dark:text-slate-500 text-xs">No records for selected filters</p>
                </td></tr>
              ) : filtered.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(d.date)}</td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{d.employee.name}</td>
                  <td className="px-4 py-3">
                    <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${TYPE_COLORS[d.type] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                      {d.type.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400">{MONTHS[d.month - 1]} {d.year}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(d.amount)}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs max-w-[180px] truncate">{d.remarks ?? "—"}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-center">
                      <button type="button" onClick={() => handleDelete(d.id)} disabled={isPending}
                        className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition disabled:opacity-40 cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ─── Tab 3: Advances / Udhari ─────────────────────────────────────────────────

function AdvancesTab({ advances, staff, isAdmin, onAdvanceAdded, onAdvanceUpdated, onAdvanceDeleted, onRequestAdded }: {
  advances: Advance[]; staff: Staff[]; isAdmin: boolean;
  onAdvanceAdded: (a: Advance) => void;
  onAdvanceUpdated: (a: Advance) => void;
  onAdvanceDeleted: (id: string) => void;
  onRequestAdded: (r: SalaryRequest) => void;
}) {
  const [addModal, setAddModal] = useState(false);
  const [recoverModal, setRecoverModal] = useState<Advance | null>(null);
  const [filterStatus, setFilterStatus] = useState("ACTIVE");
  const [filterEmp, setFilterEmp] = useState("");
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();

  const filtered = useMemo(() => advances.filter((a) => {
    if (filterStatus === "ACTIVE" && a.status === "RECOVERED") return false;
    if (filterStatus === "RECOVERED" && a.status !== "RECOVERED") return false;
    if (filterEmp && a.employeeId !== filterEmp) return false;
    return true;
  }), [advances, filterStatus, filterEmp]);

  const totalOutstanding = advances.filter((a) => a.status !== "RECOVERED").reduce((s, a) => s + a.balanceAmount, 0);

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Delete Advance",
      message: "Are you sure you want to delete this advance record?",
      confirmText: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteAdvance(id);
      if (result.success) onAdvanceDeleted(id);
      else alert((result as { error?: string }).error ?? "Cannot delete");
    });
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3" style={{ borderTopColor: "#E11D48" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Outstanding</p>
          <p className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">{formatCurrency(totalOutstanding)}</p>
        </div>
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3" style={{ borderTopColor: "#2563EB" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Active Advances</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">{advances.filter((a) => a.status !== "RECOVERED").length}</p>
        </div>
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3" style={{ borderTopColor: "#10B981" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Fully Recovered</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">{advances.filter((a) => a.status === "RECOVERED").length}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="ACTIVE">Active</option>
          <option value="RECOVERED">Recovered</option>
          <option value="">All</option>
        </select>
        <select value={filterEmp} onChange={(e) => setFilterEmp(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Employees</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" onClick={() => setAddModal(true)}
          className={`ml-auto inline-flex items-center gap-1.5 text-white px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
            isAdmin ? "bg-rose-600 hover:bg-rose-700" : "bg-amber-600 hover:bg-amber-700"
          }`}>
          {isAdmin ? <Plus className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
          {isAdmin ? "Give Advance" : "Request Advance"}
        </button>
      </div>
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <ArrowDownCircle className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-400 dark:text-slate-500 text-xs">No advances found</p>
            </div>
          ) : filtered.map((a) => (
            <div key={`mob-adv-${a.id}`} className="p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{a.employee.name}</p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{ROLE_LABELS[a.employee.role] ?? a.employee.role} · {formatDate(a.advanceDate)}</p>
                </div>
                <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold shrink-0 ${ADVANCE_STATUS_COLORS[a.status] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                  {a.status}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                <div>
                  <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Advance</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-200">{formatCurrency(a.amount)}</p>
                </div>
                <div>
                  <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Recovered</p>
                  <p className="font-semibold text-emerald-600 dark:text-emerald-400">{formatCurrency(a.recoveredAmount)}</p>
                </div>
                <div>
                  <p className="font-sans text-[10px] uppercase text-slate-400 dark:text-slate-500">Balance</p>
                  <p className="font-bold text-rose-600 dark:text-rose-400">{a.status === "RECOVERED" ? "—" : formatCurrency(a.balanceAmount)}</p>
                </div>
              </div>
              {a.reason && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{a.reason}</p>}
              <div className="flex items-center justify-end gap-2 pt-1">
                {a.status !== "RECOVERED" && (
                  <button
                    type="button"
                    onClick={() => setRecoverModal(a)}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-md border cursor-pointer ${
                      isAdmin
                        ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60"
                        : "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60"
                    }`}
                  >
                    {isAdmin ? <RotateCcw className="w-3 h-3" /> : <Send className="w-3 h-3" />}
                    {isAdmin ? "Recover" : "Request"}
                  </button>
                )}
                {isAdmin && a.recoveredAmount === 0 && (
                  <button type="button" onClick={() => handleDelete(a.id)} disabled={isPending} className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Date</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Advance</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Recovered</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Balance</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Reason</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Status</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-14 text-center">
                  <ArrowDownCircle className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                  <p className="text-slate-400 dark:text-slate-500 text-xs">No advances found</p>
                </td></tr>
              ) : filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{a.employee.name}</div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[a.employee.role] ?? a.employee.role}</div>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(a.advanceDate)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">{formatCurrency(a.amount)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatCurrency(a.recoveredAmount)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                    {a.status === "RECOVERED" ? <span className="text-slate-400 dark:text-slate-500 font-normal">—</span> : formatCurrency(a.balanceAmount)}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs max-w-[140px] truncate">{a.reason ?? "—"}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${ADVANCE_STATUS_COLORS[a.status] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {a.status !== "RECOVERED" && (
                        <button type="button" onClick={() => setRecoverModal(a)}
                          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                            isAdmin
                              ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                              : "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                          }`}>
                          {isAdmin ? <RotateCcw className="w-3 h-3" /> : <Send className="w-3 h-3" />}
                          {isAdmin ? "Recover" : "Request"}
                        </button>
                      )}
                      {isAdmin && a.recoveredAmount === 0 && (
                        <button type="button" onClick={() => handleDelete(a.id)} disabled={isPending}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition disabled:opacity-40 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {addModal && (
        <AddAdvanceModal staff={staff} isAdmin={isAdmin}
          onClose={() => setAddModal(false)}
          onDirectSuccess={(a) => { onAdvanceAdded(a); setAddModal(false); }}
          onRequestSuccess={(r) => { onRequestAdded(r); setAddModal(false); }}
        />
      )}

      {recoverModal && (
        <RecoverAdvanceModal advance={recoverModal} isAdmin={isAdmin}
          onClose={() => setRecoverModal(null)}
          onDirectSuccess={(a) => { onAdvanceUpdated(a); setRecoverModal(null); }}
          onRequestSuccess={(r) => { onRequestAdded(r); setRecoverModal(null); }}
        />
      )}
    </>
  );
}

function AddAdvanceModal({ staff, isAdmin, onClose, onDirectSuccess, onRequestSuccess }: {
  staff: Staff[]; isAdmin: boolean;
  onClose: () => void;
  onDirectSuccess: (a: Advance) => void;
  onRequestSuccess: (r: SalaryRequest) => void;
}) {
  const today = new Date().toISOString().split("T")[0];
  const [form, setForm] = useState({ employeeId: "", amount: "", advanceDate: today, reason: "", notes: "" });
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.employeeId) { setError("Select an employee"); return; }
    if (!form.amount || Number(form.amount) <= 0) { setError("Valid amount required"); return; }
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    startTransition(async () => {
      if (isAdmin) {
        const result = await createAdvance(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if (result.advance) onDirectSuccess(result.advance as unknown as Advance);
      } else {
        fd.append("type", "ADVANCE");
        const result = await createSalaryRequest(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if ("request" in result && result.request) onRequestSuccess(result.request as unknown as SalaryRequest);
      }
    });
  }

  return (
    <Modal open onClose={onClose} title={isAdmin ? "Give Advance (Udhari)" : "Request Advance"} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isAdmin && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md px-3.5 py-2.5 flex items-start gap-2">
            <Send className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <p className="text-amber-800 dark:text-amber-300 text-xs">This advance request will be sent to admin for approval.</p>
          </div>
        )}
        {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Employee *</label>
          <select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
            <option value="">Select employee...</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({ROLE_LABELS[s.role] ?? s.role})</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Amount (₹) *</label>
            <input type="number" min="0.01" step="0.01" value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00"
              className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Date *</label>
            <CalendarPicker
              value={form.advanceDate}
              onChange={(d) => setForm({ ...form, advanceDate: d })}
              clearable={false}
              className="w-full"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Reason</label>
          <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="e.g., Medical emergency, Festival advance..."
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Notes</label>
          <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Additional notes..."
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
          <button type="submit" disabled={isPending}
            className={`px-4 py-2 rounded-md text-xs font-semibold text-white disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer ${
              isAdmin ? "bg-rose-600 hover:bg-rose-700" : "bg-amber-600 hover:bg-amber-700"
            }`}>
            {isPending ? "Saving..." : isAdmin ? "Give Advance" : <><Send className="w-3.5 h-3.5" />Submit Request</>}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RecoverAdvanceModal({ advance, isAdmin, onClose, onDirectSuccess, onRequestSuccess }: {
  advance: Advance; isAdmin: boolean;
  onClose: () => void;
  onDirectSuccess: (a: Advance) => void;
  onRequestSuccess: (r: SalaryRequest) => void;
}) {
  const [amount, setAmount] = useState(String(advance.balanceAmount));
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(amount);
    if (!val || val <= 0) { setError("Valid amount required"); return; }
    if (val > advance.balanceAmount) { setError(`Cannot exceed balance of ${formatCurrency(advance.balanceAmount)}`); return; }
    startTransition(async () => {
      if (isAdmin) {
        const fd = new FormData();
        fd.append("advanceId", advance.id);
        fd.append("recoveryAmount", String(val));
        const result = await recoverAdvance(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if (result.advance) onDirectSuccess(result.advance as unknown as Advance);
      } else {
        const fd = new FormData();
        fd.append("type", "ADVANCE_RECOVERY");
        fd.append("employeeId", advance.employeeId);
        fd.append("amount", String(val));
        fd.append("advanceId", advance.id);
        fd.append("remarks", `Recovery for advance of ${formatCurrency(advance.amount)}`);
        const result = await createSalaryRequest(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if ("request" in result && result.request) onRequestSuccess(result.request as unknown as SalaryRequest);
      }
    });
  }

  return (
    <Modal open onClose={onClose}
      title={isAdmin ? `Recover Advance — ${advance.employee.name}` : `Request Recovery — ${advance.employee.name}`}
      size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isAdmin && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md px-3.5 py-2.5 flex items-start gap-2">
            <Send className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <p className="text-amber-800 dark:text-amber-300 text-xs">Recovery request will be sent to admin for approval.</p>
          </div>
        )}
        {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}
        <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-md p-3.5 text-xs space-y-1">
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Total Advance</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">{formatCurrency(advance.amount)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Already Recovered</span><span className="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">{formatCurrency(advance.recoveredAmount)}</span></div>
          <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 mt-1"><span className="font-semibold text-slate-700 dark:text-slate-200">Balance</span><span className="font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">{formatCurrency(advance.balanceAmount)}</span></div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Recovery Amount (₹) *
            <span className="ml-2 text-xs font-mono text-slate-400 dark:text-slate-500 font-normal">Max: {formatCurrency(advance.balanceAmount)}</span>
          </label>
          <input type="number" min="0.01" step="0.01" max={advance.balanceAmount} value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
          <button type="submit" disabled={isPending}
            className={`px-4 py-2 rounded-md text-xs font-semibold text-white disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer ${
              isAdmin ? "bg-emerald-600 hover:bg-emerald-700" : "bg-amber-600 hover:bg-amber-700"
            }`}>
            {isPending ? "Saving..." : isAdmin ? "Mark Recovered" : <><Send className="w-3.5 h-3.5" />Submit Request</>}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Tab 4: Bonuses ───────────────────────────────────────────────────────────

function BonusesTab({ bonuses, staff, isAdmin, month, year, onBonusAdded, onBonusDeleted, onRequestAdded }: {
  bonuses: Bonus[]; staff: Staff[]; isAdmin: boolean; month: number; year: number;
  onBonusAdded: (b: Bonus) => void;
  onBonusDeleted: (id: string) => void;
  onRequestAdded: (r: SalaryRequest) => void;
}) {
  const [addModal, setAddModal] = useState(false);
  const [filterEmp, setFilterEmp] = useState("");
  const [filterMonth, setFilterMonth] = useState(String(month));
  const [filterYear, setFilterYear] = useState(String(year));
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();

  const filtered = useMemo(() => bonuses.filter((b) => {
    if (filterEmp && b.employeeId !== filterEmp) return false;
    if (filterMonth && b.month !== Number(filterMonth)) return false;
    if (filterYear && b.year !== Number(filterYear)) return false;
    return true;
  }), [bonuses, filterEmp, filterMonth, filterYear]);

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Delete Bonus",
      message: "Are you sure you want to delete this bonus record?",
      confirmText: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteBonus(id);
      if (result.success) onBonusDeleted(id);
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-2.5 flex items-center gap-3" style={{ borderTopColor: "#7C3AED" }}>
          <Gift className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total (filtered)</p>
            <p className="text-base font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">{formatCurrency(filtered.reduce((s, b) => s + b.amount, 0))}</p>
          </div>
        </div>
        <select value={filterEmp} onChange={(e) => setFilterEmp(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Employees</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Months</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)}
          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
          <option value="">All Years</option>
          {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" onClick={() => setAddModal(true)}
          className={`ml-auto inline-flex items-center gap-1.5 text-white px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
            isAdmin ? "bg-violet-600 hover:bg-violet-700" : "bg-amber-600 hover:bg-amber-700"
          }`}>
          {isAdmin ? <Plus className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
          {isAdmin ? "Add Bonus" : "Request Bonus"}
        </button>
      </div>
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <Gift className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-400 dark:text-slate-500 text-xs">No bonuses found</p>
            </div>
          ) : filtered.map((b) => (
            <div key={`mob-bon-${b.id}`} className="p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{b.employee.name}</p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{MONTHS[b.month - 1]} {b.year} · {formatDate(b.bonusDate)}</p>
                </div>
                <p className="font-bold font-mono tabular-nums text-sm text-violet-600 dark:text-violet-400 shrink-0">{formatCurrency(b.amount)}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{b.reason ?? b.remarks ?? "—"}</p>
                {isAdmin && (
                  <button type="button" onClick={() => handleDelete(b.id)} disabled={isPending} className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 shrink-0 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Date</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Period</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Amount</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Reason</th>
                {isAdmin && <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Del</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={isAdmin ? 6 : 5} className="px-4 py-14 text-center">
                  <Gift className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                  <p className="text-slate-400 dark:text-slate-500 text-xs">No bonuses found</p>
                </td></tr>
              ) : filtered.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{b.employee.name}</div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[b.employee.role] ?? b.employee.role}</div>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(b.bonusDate)}</td>
                  <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400">{MONTHS[b.month - 1]} {b.year}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-violet-600 dark:text-violet-400">{formatCurrency(b.amount)}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{b.reason ?? b.remarks ?? "—"}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-center">
                      <button type="button" onClick={() => handleDelete(b.id)} disabled={isPending}
                        className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition disabled:opacity-40 cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {addModal && (
        <AddBonusModal staff={staff} isAdmin={isAdmin} defaultMonth={month} defaultYear={year}
          onClose={() => setAddModal(false)}
          onDirectSuccess={(b) => { onBonusAdded(b); setAddModal(false); }}
          onRequestSuccess={(r) => { onRequestAdded(r); setAddModal(false); }}
        />
      )}
    </>
  );
}

function AddBonusModal({ staff, isAdmin, defaultMonth, defaultYear, onClose, onDirectSuccess, onRequestSuccess }: {
  staff: Staff[]; isAdmin: boolean; defaultMonth: number; defaultYear: number;
  onClose: () => void;
  onDirectSuccess: (b: Bonus) => void;
  onRequestSuccess: (r: SalaryRequest) => void;
}) {
  const today = new Date().toISOString().split("T")[0];
  const [form, setForm] = useState({
    employeeId: "", amount: "", bonusDate: today,
    month: String(defaultMonth), year: String(defaultYear), reason: "", remarks: "",
  });
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.employeeId) { setError("Select an employee"); return; }
    if (!form.amount || Number(form.amount) <= 0) { setError("Valid amount required"); return; }
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    startTransition(async () => {
      if (isAdmin) {
        const result = await createBonus(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if (result.bonus) onDirectSuccess(result.bonus as unknown as Bonus);
      } else {
        fd.append("type", "BONUS");
        const result = await createSalaryRequest(fd);
        if ("error" in result && result.error) { setError(result.error); return; }
        if ("request" in result && result.request) onRequestSuccess(result.request as unknown as SalaryRequest);
      }
    });
  }

  return (
    <Modal open onClose={onClose} title={isAdmin ? "Add Bonus" : "Request Bonus"} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isAdmin && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md px-3.5 py-2.5 flex items-start gap-2">
            <Send className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <p className="text-amber-800 dark:text-amber-300 text-xs">Bonus request will be sent to admin for approval.</p>
          </div>
        )}
        {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Employee *</label>
          <select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
            <option value="">Select employee...</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({ROLE_LABELS[s.role] ?? s.role})</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Amount (₹) *</label>
            <input type="number" min="0.01" step="0.01" value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00"
              className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Bonus Date *</label>
            <CalendarPicker
              value={form.bonusDate}
              onChange={(d) => setForm({ ...form, bonusDate: d })}
              clearable={false}
              className="w-full"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">For Month *</label>
            <select value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Year *</label>
            <select value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })}
              className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20">
              {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Reason</label>
          <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="e.g., Diwali bonus, Performance bonus..."
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
          <button type="submit" disabled={isPending}
            className={`px-4 py-2 rounded-md text-xs font-semibold text-white disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer ${
              isAdmin ? "bg-violet-600 hover:bg-violet-700" : "bg-amber-600 hover:bg-amber-700"
            }`}>
            {isPending ? "Saving..." : isAdmin ? "Add Bonus" : <><Send className="w-3.5 h-3.5" />Submit Request</>}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Tab 5: Salary Profiles ───────────────────────────────────────────────────

function SalaryProfilesTab({ profiles, staff, isAdmin, onProfileUpdated }: {
  profiles: Profile[]; staff: Staff[]; isAdmin: boolean;
  onProfileUpdated: (p: Profile) => void;
}) {
  const [editModal, setEditModal] = useState<Staff | null>(null);
  const profileMap = useMemo(() => {
    const m: Record<string, Profile> = {};
    profiles.forEach((p) => { m[p.employeeId] = p; });
    return m;
  }, [profiles]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-2.5 flex items-center gap-3">
          <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Configured</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">{staff.filter((s) => profileMap[s.id]).length} / {staff.length}</p>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-2.5" style={{ borderTopColor: "#2563EB" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Monthly Payroll</p>
          <p className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">{formatCurrency(profiles.reduce((s, p) => s + p.monthlySalary, 0))}</p>
        </div>
        {!isAdmin && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> Salary profiles are managed by Admin only.
          </div>
        )}
      </div>
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {staff.filter((s) => s.role !== "SYSTEM_ADMIN").map((emp) => {
            const p = profileMap[emp.id];
            return (
              <div key={`mob-prof-${emp.id}`} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{emp.name}</p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      {ROLE_LABELS[emp.role] ?? emp.role} · <span className={emp.isActive ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}>{emp.isActive ? "Active" : "Inactive"}</span>
                    </p>
                  </div>
                  {p ? (
                    <span className="font-bold font-mono tabular-nums text-sm text-blue-600 dark:text-blue-400 shrink-0">{formatCurrency(p.monthlySalary)}</span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400 text-xs font-semibold shrink-0">Not Set</span>
                  )}
                </div>
                {p && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    <span>Effective: {formatDate(p.effectiveFrom)}</span>
                    {p.notes && <span className="font-sans truncate max-w-[160px]">{p.notes}</span>}
                  </div>
                )}
                {isAdmin && (
                  <div className="flex justify-end pt-1">
                    <button type="button" onClick={() => setEditModal(emp)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-md cursor-pointer">
                      <Settings className="w-3.5 h-3.5" /> {p ? "Edit" : "Set Salary"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Role</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Monthly Salary</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Effective From</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Notes</th>
                {isAdmin && <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {staff.filter((s) => s.role !== "SYSTEM_ADMIN").map((emp) => {
                const p = profileMap[emp.id];
                return (
                  <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{emp.name}</div>
                      <div className={`text-[11px] mt-0.5 ${emp.isActive ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`}>{emp.isActive ? "Active" : "Inactive"}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{ROLE_LABELS[emp.role] ?? emp.role}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {p ? <span className="font-bold text-blue-600 dark:text-blue-400">{formatCurrency(p.monthlySalary)}</span>
                         : <span className="text-amber-600 dark:text-amber-400 font-sans text-xs font-semibold">Not Set</span>}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">{p ? formatDate(p.effectiveFrom) : "—"}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{p?.notes ?? "—"}</td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-center">
                        <button type="button" onClick={() => setEditModal(emp)}
                          className="inline-flex items-center gap-1 mx-auto text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 px-2.5 py-1 rounded-md transition-colors cursor-pointer">
                          <Settings className="w-3.5 h-3.5" /> {p ? "Edit" : "Set Salary"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {editModal && (
        <SetSalaryProfileModal emp={editModal} existing={profileMap[editModal.id]}
          onClose={() => setEditModal(null)}
          onSuccess={(p) => { onProfileUpdated(p); setEditModal(null); }}
        />
      )}
    </>
  );
}

function SetSalaryProfileModal({ emp, existing, onClose, onSuccess }: {
  emp: Staff; existing?: Profile;
  onClose: () => void;
  onSuccess: (p: Profile) => void;
}) {
  const today = new Date().toISOString().split("T")[0];
  const [form, setForm] = useState({
    monthlySalary: existing ? String(existing.monthlySalary) : "",
    effectiveFrom: existing ? new Date(existing.effectiveFrom).toISOString().split("T")[0] : today,
    notes: existing?.notes ?? "",
  });
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.monthlySalary || Number(form.monthlySalary) <= 0) { setError("Valid salary required"); return; }
    const fd = new FormData();
    fd.append("employeeId", emp.id);
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    startTransition(async () => {
      const result = await setSalaryProfile(fd);
      if ("error" in result && result.error) { setError(result.error); return; }
      if (result.profile) onSuccess(result.profile as unknown as Profile);
    });
  }

  return (
    <Modal open onClose={onClose} title={`${existing ? "Edit" : "Set"} Salary — ${emp.name}`} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Monthly Salary (₹) *</label>
          <input type="number" min="0.01" step="0.01" value={form.monthlySalary}
            onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })} placeholder="e.g., 15000"
            className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Effective From *</label>
          <CalendarPicker
            value={form.effectiveFrom}
            onChange={(d) => setForm({ ...form, effectiveFrom: d })}
            allowFuture
            clearable={false}
            className="w-full"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Notes</label>
          <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="e.g., Revised after appraisal..."
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
          <button type="submit" disabled={isPending}
            className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer">
            {isPending ? "Saving..." : existing ? "Update Salary" : "Set Salary"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Tab 6: Approvals (admin) / My Requests (manager) ─────────────────────────

function ApprovalsTab({ requests, isAdmin, onRequestUpdated }: {
  requests: SalaryRequest[];
  isAdmin: boolean;
  onRequestUpdated: (r: SalaryRequest) => void;
}) {
  const [filterStatus, setFilterStatus] = useState("PENDING");
  const [rejectModal, setRejectModal] = useState<SalaryRequest | null>(null);
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();

  const filtered = useMemo(() => requests.filter((r) => {
    if (filterStatus === "PENDING") {
      if (isAdmin) {
        return r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role));
      } else {
        return r.status === "PENDING" || r.status === "MANAGER_APPROVED";
      }
    }
    if (filterStatus && r.status !== filterStatus) return false;
    return true;
  }), [requests, filterStatus, isAdmin]);

  const pendingCount = requests.filter((r) => {
    if (isAdmin) {
      return r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role));
    } else {
      return r.status === "PENDING" || r.status === "MANAGER_APPROVED";
    }
  }).length;
  const approvedCount = requests.filter((r) => r.status === "APPROVED").length;
  const rejectedCount = requests.filter((r) => r.status === "REJECTED").length;

  async function handleApprove(id: string) {
    const ok = await confirm({
      title: "Approve Payment Request",
      message: "Approve this payment request? This will process the actual payment immediately.",
      confirmText: "Approve & Pay",
      variant: "primary",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await approveSalaryRequest(id);
      if ("error" in result && result.error) { alert(result.error); return; }
      if ("request" in result && result.request) onRequestUpdated(result.request as unknown as SalaryRequest);
    });
  }

  return (
    <>
      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3 flex items-center gap-3" style={{ borderTopColor: "#D97706" }}>
          <div className="p-2 bg-amber-50 dark:bg-amber-950/40 rounded-md"><Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" /></div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pending Approval</p>
            <p className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">{pendingCount}</p>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3 flex items-center gap-3" style={{ borderTopColor: "#10B981" }}>
          <div className="p-2 bg-emerald-50 dark:bg-emerald-950/40 rounded-md"><CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /></div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Approved</p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{approvedCount}</p>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 px-4 py-3 flex items-center gap-3" style={{ borderTopColor: "#E11D48" }}>
          <div className="p-2 bg-rose-50 dark:bg-rose-950/40 rounded-md"><XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" /></div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Rejected</p>
            <p className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">{rejectedCount}</p>
          </div>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          {["PENDING","APPROVED","REJECTED",""].map((s) => (
            <button key={s} type="button" onClick={() => setFilterStatus(s)}
              className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                filterStatus === s
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}>
              {s === "" ? "All" : s === "PENDING" ? "Pending" : s.charAt(0) + s.slice(1).toLowerCase()}
              {s === "PENDING" && pendingCount > 0 && (
                <span className="ml-1.5 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{filtered.length} requests</span>
      </div>

      {/* Info banner for admin */}
      {isAdmin && pendingCount > 0 && filterStatus === "PENDING" && (
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 rounded-lg px-4 py-3 flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          <p className="text-blue-800 dark:text-blue-300 text-xs">
            <strong className="font-mono">{pendingCount}</strong> payment request{pendingCount > 1 ? "s" : ""} waiting for your final approval.
            Review carefully before approving — approving will immediately process the payment.
          </p>
        </div>
      )}

      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <ShieldCheck className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-400 dark:text-slate-500 text-xs">
                {filterStatus === "PENDING" ? "No pending requests — all caught up!" : "No requests found"}
              </p>
            </div>
          ) : filtered.map((r) => (
            <div key={`mob-sreq-${r.id}`} className={`p-3.5 space-y-2.5 text-xs ${r.status === "PENDING" || r.status === "MANAGER_APPROVED" ? "bg-amber-50/30 dark:bg-amber-950/10" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{r.employee.name}</p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role} · {formatDate(r.createdAt)}</p>
                </div>
                <p className="font-bold font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100 shrink-0">{formatCurrency(r.amount)}</p>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${TYPE_COLORS[r.type] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                  {r.type.replace(/_/g, " ")} {r.month && r.year ? `· ${MONTHS[r.month - 1]} ${r.year}` : ""}
                </span>
                <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${REQUEST_STATUS_COLORS[r.status] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                  {r.status === "PENDING" ? "⏳ Pending Manager" : r.status === "MANAGER_APPROVED" ? "⏳ Manager Approved" : r.status === "APPROVED" ? "✓ Approved" : "✗ Rejected"}
                </span>
              </div>
              {r.remarks && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{r.remarks}</p>}
              {r.managerReviewNote && <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">Manager Reason: {r.managerReviewNote}</p>}
              {r.status === "REJECTED" && r.reviewNote && <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">Admin Reason: {r.reviewNote}</p>}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Date</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Employee</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Type</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Period</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Amount</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Remarks / Details</th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Requested By</th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Status</th>
                {isAdmin && <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={isAdmin ? 9 : 8} className="px-4 py-14 text-center">
                  <ShieldCheck className="w-10 h-10 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                  <p className="text-slate-400 dark:text-slate-500 text-xs">
                    {filterStatus === "PENDING"
                      ? "No pending requests — all caught up!"
                      : "No requests found"}
                  </p>
                </td></tr>
              ) : filtered.map((r) => (
                <tr key={r.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${r.status === "PENDING" || r.status === "MANAGER_APPROVED" ? "bg-amber-50/30 dark:bg-amber-950/10" : ""}`}>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 text-xs">{formatDate(r.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{r.employee.name}</div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500">{ROLE_LABELS[r.employee.role] ?? r.employee.role}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${TYPE_COLORS[r.type] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                      {r.type.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400 text-xs">
                    {r.month && r.year ? `${MONTHS[r.month - 1]} ${r.year}` : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs max-w-[180px]">
                    <div className="truncate">{r.remarks ?? "—"}</div>
                    {r.managerReviewNote && (
                      <div className="text-amber-700 dark:text-amber-400 mt-1 font-medium">Manager Reason: {r.managerReviewNote}</div>
                    )}
                    {r.status === "REJECTED" && r.reviewNote && (
                      <div className="text-rose-600 dark:text-rose-400 mt-1 font-medium">Admin Reason: {r.reviewNote}</div>
                    )}
                    {r.type === "SALARY" && Number((r.requestData as Record<string, unknown>).advanceRecoveryAmount ?? 0) > 0 && (
                      <div className="text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">Advance recovery: {formatCurrency(Number((r.requestData as Record<string, unknown>).advanceRecoveryAmount))}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{r.requestedBy.name}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${REQUEST_STATUS_COLORS[r.status] ?? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
                      {r.status === "PENDING" ? "⏳ Pending Manager" : r.status === "MANAGER_APPROVED" ? "⏳ Manager Approved" : r.status === "APPROVED" ? "✓ Approved" : "✗ Rejected"}
                    </span>
                    {r.status === "APPROVED" && r.reviewedBy && (
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">by {r.reviewedBy.name}</div>
                    )}
                    {r.status === "MANAGER_APPROVED" && r.managerReviewedBy && (
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">by {r.managerReviewedBy.name}</div>
                    )}
                    
                    {/* Visual pipeline steps */}
                    <div className="flex items-center justify-center gap-1 mt-1.5 text-[10px] text-slate-400 dark:text-slate-500">
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Submit ✓</span>
                      <span>→</span>
                      {!["MANAGER", "ADMIN"].includes(r.requestedBy.role) && (
                        <>
                          <span className={
                            r.status === "APPROVED" || r.status === "MANAGER_APPROVED"
                              ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                              : r.status === "REJECTED" && !r.reviewedBy && r.managerReviewedBy
                                ? "text-rose-600 dark:text-rose-400 font-semibold"
                                : "text-slate-500 dark:text-slate-400 font-medium"
                          }>
                            Manager {r.status === "APPROVED" || r.status === "MANAGER_APPROVED" ? "✓" : r.status === "REJECTED" && !r.reviewedBy && r.managerReviewedBy ? "✗" : ""}
                          </span>
                          <span>→</span>
                        </>
                      )}
                      <span className={
                        r.status === "APPROVED"
                          ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                          : r.status === "REJECTED" && r.reviewedBy
                            ? "text-rose-600 dark:text-rose-400 font-semibold"
                            : "text-slate-500 dark:text-slate-400 font-medium"
                      }>
                        Admin {r.status === "APPROVED" ? "✓" : r.status === "REJECTED" && r.reviewedBy ? "✗" : ""}
                      </span>
                    </div>
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-center">
                      {(r.status === "MANAGER_APPROVED" || (r.status === "PENDING" && ["MANAGER", "ADMIN"].includes(r.requestedBy.role))) && (
                        <div className="flex items-center justify-center gap-1.5">
                          <button type="button" onClick={() => handleApprove(r.id)} disabled={isPending}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-2.5 py-1 rounded-md transition disabled:opacity-40 cursor-pointer">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button type="button" onClick={() => setRejectModal(r)} disabled={isPending}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 px-2.5 py-1 rounded-md transition disabled:opacity-40 cursor-pointer">
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {rejectModal && (
        <RejectModal request={rejectModal}
          onClose={() => setRejectModal(null)}
          onSuccess={(updated) => { onRequestUpdated(updated); setRejectModal(null); }}
        />
      )}
    </>
  );
}

function RejectModal({ request, onClose, onSuccess }: {
  request: SalaryRequest;
  onClose: () => void;
  onSuccess: (r: SalaryRequest) => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) { setError("Please provide a reason for rejection"); return; }
    startTransition(async () => {
      const result = await rejectSalaryRequest(request.id, note.trim());
      if ("error" in result && result.error) { setError(result.error); return; }
      if ("request" in result && result.request) onSuccess(result.request as unknown as SalaryRequest);
    });
  }

  return (
    <Modal open onClose={onClose} title="Reject Request" size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-md p-3.5 text-xs space-y-1">
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Employee</span><span className="font-medium text-slate-900 dark:text-slate-100">{request.employee.name}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Type</span><span className="font-medium text-slate-900 dark:text-slate-100">{request.type.replace(/_/g, " ")}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Amount</span><span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(request.amount)}</span></div>
        </div>
        {error && <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs">{error}</div>}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Reason for Rejection *</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3}
            placeholder="Explain why this request is being rejected..."
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 resize-none" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer">Cancel</button>
          <button type="submit" disabled={isPending}
            className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 transition-colors cursor-pointer">
            {isPending ? "Rejecting..." : "Reject Request"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Shared UI ────────────────────────────────────────────────────────────────

function SummaryCard({ icon, label, value, color }: {
  icon: React.ReactNode; label: string; value: string;
  color: "blue" | "green" | "red" | "purple";
}) {
  const accent = { blue: "#2563EB", green: "#10B981", red: "#E11D48", purple: "#7C3AED" }[color];
  const bg = {
    blue: "bg-blue-50 dark:bg-blue-950/40",
    green: "bg-emerald-50 dark:bg-emerald-950/40",
    red: "bg-rose-50 dark:bg-rose-950/40",
    purple: "bg-violet-50 dark:bg-violet-950/40",
  }[color];
  const text = {
    blue: "text-blue-600 dark:text-blue-400",
    green: "text-emerald-600 dark:text-emerald-400",
    red: "text-rose-600 dark:text-rose-400",
    purple: "text-violet-600 dark:text-violet-400",
  }[color];
  return (
    <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 p-4" style={{ borderTopColor: accent }}>
      <div className="flex items-center justify-between mb-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
        <div className={`inline-flex p-1.5 rounded-md ${bg}`}>{icon}</div>
      </div>
      <p className={`text-xl font-bold font-mono tabular-nums ${text}`}>{value}</p>
    </div>
  );
}
