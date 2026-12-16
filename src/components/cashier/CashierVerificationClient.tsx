"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  Pencil,
  Banknote,
  Smartphone,
  CreditCard,
  Clock,
  Store,
  Check,
  Send,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  UserCheck,
  CalendarDays,
  FileCheck2,
} from "lucide-react";
import { formatCurrency, formatDate, formatDateTime, cn } from "@/lib/utils";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { ExportActions } from "@/components/ui/ExportActions";
import { CashDenominationCounter } from "@/components/daily-closing/CashDenominationCounter";
import { OnlinePaymentBreakdownCard } from "@/components/daily-closing/OnlinePaymentBreakdownCard";
import {
  aggregateOnlineBreakdowns,
  mergeWithStandardPaymentMethods,
  type OnlinePaymentBreakdownItem,
} from "@/lib/daily-closing-types";
import type {
  CashierDailyClosingDTO,
  CashierDenominationEntry,
  CashierEmployeeRowDTO,
  CashierOfficeCounterSummary,
  CashierQueueItemSummary,
  CashierVerificationReportDTO,
} from "@/lib/cashier-verification-types";
import {
  getCashierVerificationDashboard,
  submitOrUpdateCashierVerification,
} from "@/app/actions/cashier-verification";
import {
  exportCashierReportExcel,
  exportCashierReportPDF,
} from "@/lib/exports/cashier-verification-export";

interface CashierVerificationClientProps {
  initialDateKey: string;
  initialClosing: CashierDailyClosingDTO | null;
  initialOfficeSummary: CashierOfficeCounterSummary;
  initialReconciliation: {
    openingCash: number;
    closingCash: number;
    expectedCash: number;
    status: string;
  } | null;
  initialQueue: CashierQueueItemSummary[];
  userRole: string;
}

interface EditableEmployeeState {
  employeeClosingId: string;
  name: string;
  isOfficeSale: boolean;
  totalDelivered: number;
  expectedTotal: number;
  cashCollected: number;
  actualCashGiven: number;
  cashDenominations: CashierDenominationEntry[];
  onlineAmount: number;
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  udhariAmount: number;
  pendingAmount: number;
  cashierVerified: boolean;
  cashierNotes: string;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function buildEmployeeEditStates(closing: CashierDailyClosingDTO | null): EditableEmployeeState[] {
  if (!closing) return [];
  return closing.employeeClosings.map((emp: CashierEmployeeRowDTO) => ({
    employeeClosingId: emp.id,
    name: emp.deliveryBoy.name,
    isOfficeSale: emp.isOfficeSale,
    totalDelivered: emp.totalDelivered,
    expectedTotal: emp.expectedTotal,
    cashCollected: emp.cashCollected,
    actualCashGiven: emp.actualCashGiven,
    cashDenominations: emp.cashDenominations ?? [],
    onlineAmount: emp.onlineAmount,
    onlineBreakdown: mergeWithStandardPaymentMethods(emp.onlineBreakdown, emp.onlineBreakdown),
    udhariAmount: emp.udhariAmount,
    pendingAmount: emp.pendingAmount,
    cashierVerified: emp.cashierVerified,
    cashierNotes: emp.cashierNotes ?? "",
  }));
}

function buildInitialChecks(
  closing: CashierDailyClosingDTO | null,
  empStates: EditableEmployeeState[]
): Record<string, boolean> {
  const existing = closing?.cashierReport?.paymentMethodChecks;
  if (existing && Object.keys(existing).length > 0) {
    return { ...existing };
  }
  const agg = aggregateOnlineBreakdowns(empStates.map((e) => e.onlineBreakdown));
  const map: Record<string, boolean> = {
    cash: false,
    udhari: false,
    pending: false,
  };
  for (const item of agg) {
    map[item.mode] = false;
  }
  return map;
}

export function CashierVerificationClient({
  initialDateKey,
  initialClosing,
  initialOfficeSummary,
  initialReconciliation,
  initialQueue,
  userRole,
}: CashierVerificationClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [dateKey, setDateKey] = useState(initialDateKey);
  const [closing, setClosing] = useState<CashierDailyClosingDTO | null>(initialClosing);
  const [officeSummary, setOfficeSummary] = useState<CashierOfficeCounterSummary>(initialOfficeSummary);
  const [reconciliation, setReconciliation] = useState(initialReconciliation);
  const [queue, setQueue] = useState<CashierQueueItemSummary[]>(initialQueue);

  const initialEmpStates = useMemo(() => buildEmployeeEditStates(initialClosing), [initialClosing]);
  const [empStates, setEmpStates] = useState<EditableEmployeeState[]>(initialEmpStates);
  const [methodChecks, setMethodChecks] = useState<Record<string, boolean>>(() =>
    buildInitialChecks(initialClosing, initialEmpStates)
  );
  const [officeChecks, setOfficeChecks] = useState<Record<string, boolean>>(
    () => initialClosing?.cashierReport?.officeChecks ?? { officeCash: false, officeOnline: false }
  );
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null);
  const [editModeGlobal, setEditModeGlobal] = useState(false);
  const [editReason, setEditReason] = useState(initialClosing?.cashierReport?.editReason ?? "");
  const [cashierNotes, setCashierNotes] = useState(
    initialClosing?.cashierReport?.cashierNotes ?? initialClosing?.cashierNotes ?? ""
  );
  const [queueFilter, setQueueFilter] = useState<"ALL" | "READY" | "VERIFIED" | "EDITED" | "APPROVED">("ALL");

  const syncFromPayload = (res: {
    dateKey?: string;
    closing?: CashierDailyClosingDTO | null;
    officeSummary?: CashierOfficeCounterSummary;
    reconciliation?: typeof initialReconciliation;
    queue?: CashierQueueItemSummary[];
  }) => {
    const nextClosing = res.closing ?? null;
    const nextEmps = buildEmployeeEditStates(nextClosing);
    setDateKey(res.dateKey ?? dateKey);
    setClosing(nextClosing);
    if (res.officeSummary) setOfficeSummary(res.officeSummary);
    setReconciliation(res.reconciliation ?? null);
    if (res.queue) setQueue(res.queue);
    setEmpStates(nextEmps);
    setMethodChecks(buildInitialChecks(nextClosing, nextEmps));
    setOfficeChecks(nextClosing?.cashierReport?.officeChecks ?? { officeCash: false, officeOnline: false });
    setExpandedEmpId(null);
    setEditModeGlobal(false);
    setEditReason(nextClosing?.cashierReport?.editReason ?? "");
    setCashierNotes(nextClosing?.cashierReport?.cashierNotes ?? nextClosing?.cashierNotes ?? "");
  };

  const handleDateChange = (nextDate: string) => {
    router.replace(`?date=${nextDate}`, { scroll: false });
    startTransition(async () => {
      const res = await getCashierVerificationDashboard(nextDate);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      syncFromPayload(res);
    });
  };

  // Baseline for comparison: if a Cashier report already has managerSnapshot, compare against original Manager numbers!
  const baselineSnapshot = closing?.cashierReport?.managerSnapshot ?? null;
  const baselineCashOnHand = baselineSnapshot ? baselineSnapshot.cashOnHand : (closing?.cashOnHand ?? 0);
  const baselineOnlineTotal = baselineSnapshot ? baselineSnapshot.totalOnlinePayment : (closing?.totalOnlinePayment ?? 0);
  const baselineUdhari = baselineSnapshot ? baselineSnapshot.totalUdhari : (closing?.totalUdhari ?? 0);
  const baselinePending = baselineSnapshot ? baselineSnapshot.pendingAmount : (closing?.pendingAmount ?? 0);
  const baselineAppMap = useMemo(() => {
    const m = new Map<string, number>();
    const list = baselineSnapshot?.onlineBreakdown ?? closing?.onlineBreakdown ?? [];
    for (const item of list) {
      m.set(item.mode.toLowerCase(), round2(item.amount));
    }
    return m;
  }, [baselineSnapshot, closing]);

  // Live totals calculated from Cashier's editable empStates
  const liveTotals = useMemo(() => {
    const cashOnHand = round2(empStates.reduce((s, e) => s + (Number(e.actualCashGiven) || 0), 0));
    const udhariTotal = round2(empStates.reduce((s, e) => s + (Number(e.udhariAmount) || 0), 0));
    const pendingTotal = round2(empStates.reduce((s, e) => s + (Number(e.pendingAmount) || 0), 0));
    const expectedTotal = round2(empStates.reduce((s, e) => s + (Number(e.expectedTotal) || 0), 0));

    const onlineBreakdown = aggregateOnlineBreakdowns(empStates.map((e) => e.onlineBreakdown));
    const onlineTotal = round2(
      onlineBreakdown.reduce((s, i) => s + (Number(i.amount) || 0), 0)
    );

    let shortageTotal = 0;
    let excessTotal = 0;
    for (const e of empStates) {
      const expCash = round2(e.expectedTotal - e.onlineAmount - e.udhariAmount);
      if (expCash > e.actualCashGiven) shortageTotal += expCash - e.actualCashGiven;
      else if (e.actualCashGiven > expCash) excessTotal += e.actualCashGiven - expCash;
    }

    const effectiveOfficeTotal = officeSummary.includedInDailyClosing
      ? 0
      : round2(officeSummary.totalCash + officeSummary.totalOnline + officeSummary.totalCredit);

    const grandVerifiedTotal = round2(cashOnHand + onlineTotal + udhariTotal + effectiveOfficeTotal);

    return {
      cashOnHand,
      onlineTotal,
      udhariTotal,
      pendingTotal,
      expectedTotal,
      onlineBreakdown: mergeWithStandardPaymentMethods(onlineBreakdown, onlineBreakdown),
      shortageTotal: round2(shortageTotal),
      excessTotal: round2(excessTotal),
      effectiveOfficeTotal,
      grandVerifiedTotal,
    };
  }, [empStates, officeSummary]);

  const diffClose = (a: number, b: number) => Math.abs((Number(a) || 0) - (Number(b) || 0)) > 0.01;

  const hadEditsFromManager = useMemo(() => {
    if (!closing) return false;
    if (
      diffClose(liveTotals.cashOnHand, baselineCashOnHand) ||
      diffClose(liveTotals.onlineTotal, baselineOnlineTotal) ||
      diffClose(liveTotals.udhariTotal, baselineUdhari) ||
      diffClose(liveTotals.pendingTotal, baselinePending)
    ) {
      return true;
    }
    for (const item of liveTotals.onlineBreakdown) {
      const prev = baselineAppMap.get(item.mode.toLowerCase()) ?? 0;
      if (diffClose(item.amount, prev)) return true;
    }
    return false;
  }, [closing, liveTotals, baselineCashOnHand, baselineOnlineTotal, baselineUdhari, baselinePending, baselineAppMap]);

  const isManagerApproved = Boolean(closing?.managerApprovedAt || closing?.status === "APPROVED");
  const isAdminLocked = closing?.status === "APPROVED" && closing?.cashierReport?.status === "ADMIN_APPROVED";
  const canEditOrVerify =
    Boolean(closing) &&
    isManagerApproved &&
    !isAdminLocked &&
    ["CASHIER", "ADMIN"].includes(userRole);

  const toggleMethodCheck = (key: string) => {
    setMethodChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleVerifyAllMethods = () => {
    const next: Record<string, boolean> = {
      cash: true,
      udhari: true,
      pending: true,
    };
    for (const item of liveTotals.onlineBreakdown) {
      next[item.mode] = true;
    }
    setMethodChecks(next);
    setOfficeChecks({ officeCash: true, officeOnline: true });
    setEmpStates((prev) => prev.map((e) => ({ ...e, cashierVerified: true })));
    toast.success("All payment methods and staff entries marked Verified");
  };

  const handleResetToManagerBaseline = () => {
    if (!closing) return;
    if (baselineSnapshot) {
      setEmpStates((prev) =>
        prev.map((e) => {
          const base = baselineSnapshot.employees.find((b) => b.employeeClosingId === e.employeeClosingId);
          if (!base) return e;
          return {
            ...e,
            actualCashGiven: base.actualCashGiven,
            cashCollected: base.cashCollected,
            cashDenominations: base.cashDenominations,
            onlineAmount: base.onlineAmount,
            onlineBreakdown: mergeWithStandardPaymentMethods(base.onlineBreakdown, base.onlineBreakdown),
            udhariAmount: base.udhariAmount,
            pendingAmount: base.pendingAmount,
          };
        })
      );
      toast.info("Restored values to Manager-approved baseline");
    } else {
      setEmpStates(buildEmployeeEditStates(closing));
    }
  };

  const updateEmployeeState = (empId: string, updater: (prev: EditableEmployeeState) => EditableEmployeeState) => {
    setEmpStates((prev) => prev.map((e) => (e.employeeClosingId === empId ? updater(e) : e)));
  };

  const handleSubmitVerification = () => {
    if (!closing) return;
    if (!isManagerApproved) {
      toast.error("Manager approval is required before Cashier verification.");
      return;
    }
    const allMethodsChecked =
      Boolean(methodChecks.cash) &&
      Boolean(methodChecks.udhari) &&
      liveTotals.onlineBreakdown
        .filter((i) => i.amount > 0)
        .every((i) => Boolean(methodChecks[i.mode]));

    if (!allMethodsChecked) {
      toast.error("Please mark ✓ Verified on Cash, Udhari, and all active Digital Payment methods before submitting.");
      return;
    }

    if (hadEditsFromManager && !editReason.trim() && !cashierNotes.trim()) {
      toast.error("You edited figures compared to Manager approval. Please provide a discrepancy / edit reason.");
      return;
    }

    startTransition(async () => {
      const res = await submitOrUpdateCashierVerification({
        dailyClosingId: closing.id,
        paymentMethodChecks: methodChecks,
        officeChecks,
        cashierNotes: cashierNotes.trim() || undefined,
        editReason: editReason.trim() || undefined,
        employeeUpdates: empStates.map((e) => ({
          employeeClosingId: e.employeeClosingId,
          cashierVerified: e.cashierVerified,
          actualCashGiven: e.actualCashGiven,
          cashCollected: e.cashCollected,
          cashDenominations: e.cashDenominations,
          onlineAmount: e.onlineAmount,
          onlineBreakdown: e.onlineBreakdown,
          udhariAmount: e.udhariAmount,
          pendingAmount: e.pendingAmount,
          cashierNotes: e.cashierNotes.trim() || undefined,
        })),
      });

      if (!("success" in res) || !res.success) {
        toast.error(res.error || "Failed to submit verification report");
        return;
      }

      toast.success(
        res.hadEdits
          ? "Edited figures reconciled & submitted to Manager & Admin!"
          : "Cash & all payment methods verified & submitted to Manager & Admin!"
      );

      const refreshed = await getCashierVerificationDashboard(dateKey);
      if (!("error" in refreshed && refreshed.error)) {
        syncFromPayload(refreshed);
      }
      router.refresh();
    });
  };

  // Build printable DTO even before/after submission
  const printableReport: CashierVerificationReportDTO | null = useMemo(() => {
    if (!closing) return null;
    if (closing.cashierReport) return closing.cashierReport;
    return {
      id: `preview_${closing.id}`,
      dailyClosingId: closing.id,
      date: closing.date,
      dateKey: closing.dateKey,
      verifiedCashOnHand: liveTotals.cashOnHand,
      verifiedExpectedCash: round2(liveTotals.expectedTotal - liveTotals.onlineTotal - liveTotals.udhariTotal),
      verifiedOnlineTotal: liveTotals.onlineTotal,
      verifiedUdhariTotal: liveTotals.udhariTotal,
      verifiedPendingTotal: liveTotals.pendingTotal,
      officeCashTotal: officeSummary.totalCash,
      officeOnlineTotal: officeSummary.totalOnline,
      officeCreditTotal: officeSummary.totalCredit,
      grandVerifiedTotal: liveTotals.grandVerifiedTotal,
      shortageAmount: liveTotals.shortageTotal,
      excessAmount: liveTotals.excessTotal,
      cashDenominations: closing.cashDenominations,
      onlineBreakdown: liveTotals.onlineBreakdown.filter((i) => i.amount > 0),
      paymentMethodChecks: methodChecks,
      employeeChecks: empStates.map((e) => {
        const expCash = round2(e.expectedTotal - e.onlineAmount - e.udhariAmount);
        return {
          employeeClosingId: e.employeeClosingId,
          employeeId: e.employeeClosingId,
          employeeName: e.name,
          isOfficeSale: e.isOfficeSale,
          verified: e.cashierVerified,
          edited: false,
          actualCashGiven: e.actualCashGiven,
          cashCollected: e.cashCollected,
          onlineAmount: e.onlineAmount,
          udhariAmount: e.udhariAmount,
          pendingAmount: e.pendingAmount,
          expectedTotal: e.expectedTotal,
          shortageAmount: expCash > e.actualCashGiven ? round2(expCash - e.actualCashGiven) : 0,
          excessAmount: e.actualCashGiven > expCash ? round2(e.actualCashGiven - expCash) : 0,
          onlineBreakdown: e.onlineBreakdown,
          cashDenominations: e.cashDenominations,
          note: e.cashierNotes,
        };
      }),
      officeChecks,
      managerSnapshot: null,
      hadEdits: hadEditsFromManager,
      editReason: editReason || null,
      status: "SUBMITTED",
      submittedById: "",
      submittedBy: { id: "", name: closing.cashierVerifiedBy?.name || "Cashier" },
      submittedAt: new Date().toISOString(),
      cashierNotes: cashierNotes || null,
      managerReviewedBy: null,
      managerReviewedAt: null,
      managerNote: null,
      adminApprovedBy: null,
      adminApprovedAt: null,
      adminNote: null,
    };
  }, [closing, liveTotals, officeSummary, methodChecks, empStates, officeChecks, hadEditsFromManager, editReason, cashierNotes]);

  const filteredQueue = useMemo(() => {
    return queue.filter((q) => {
      if (queueFilter === "READY") return Boolean(q.managerApprovedAt) && q.cashierStatus === "PENDING";
      if (queueFilter === "VERIFIED") return q.cashierStatus === "CASHIER_VERIFIED";
      if (queueFilter === "EDITED") return q.cashierStatus === "CASHIER_EDITED" || q.hadEdits || q.cashierStatus === "CORRECTION_NEEDED";
      if (queueFilter === "APPROVED") return q.status === "APPROVED" || q.reportStatus === "ADMIN_APPROVED";
      return true;
    });
  }, [queue, queueFilter]);

  const verifiedMethodsCount = useMemo(() => {
    const activeOnline = liveTotals.onlineBreakdown.filter((i) => i.amount > 0);
    const total = 3 + activeOnline.length;
    let checked = (methodChecks.cash ? 1 : 0) + (methodChecks.udhari ? 1 : 0) + (methodChecks.pending ? 1 : 0);
    for (const item of activeOnline) {
      if (methodChecks[item.mode]) checked += 1;
    }
    return { checked, total };
  }, [liveTotals.onlineBreakdown, methodChecks]);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Top Bar: Calendar Navigation & Export */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <DateNavigationHeader selectedDate={dateKey} onChange={handleDateChange} />
          {isPending && (
            <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Loading date...</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {printableReport && (
            <ExportActions
              pdfLabel="Cashier PDF"
              excelLabel="Cashier Excel"
              onExportPDF={() => exportCashierReportPDF(printableReport)}
              onExportExcel={() => exportCashierReportExcel(printableReport)}
            />
          )}
        </div>
      </div>

      {/* Multi-tier Workflow Status Banner */}
      {closing ? (
        <div
          className={cn(
            "rounded-lg border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4",
            !isManagerApproved
              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-200"
              : closing.cashierStatus === "CORRECTION_NEEDED"
                ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-950 dark:text-rose-200"
                : closing.cashierReport?.status === "ADMIN_APPROVED"
                  ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-200"
                  : closing.cashierReport
                    ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/70 text-blue-950 dark:text-blue-200"
                    : "bg-slate-50 dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          )}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                {!isManagerApproved
                  ? "Waiting for Manager Verification"
                  : closing.cashierStatus === "CORRECTION_NEEDED"
                    ? "Correction Requested by Manager / Admin"
                    : closing.cashierReport?.status === "ADMIN_APPROVED"
                      ? "Verified by Cashier & Final Approved by Admin"
                      : closing.cashierReport
                        ? `Cashier Report Submitted (${closing.cashierReport.hadEdits ? "With Discrepancy Edits" : "Matched & Verified"})`
                        : "Manager Approved — Ready for Cashier Cash & Payment Verification"}
              </span>
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 border border-current/20 tabular-nums">
                1. Manager {isManagerApproved ? "✓" : "Pending"} → 2. Cashier {closing.cashierReport ? "✓" : "Active"} → 3. Admin {closing.status === "APPROVED" ? "✓" : "Pending"}
              </span>
            </div>
            <p className="text-xs opacity-90">
              {closing.cashierReport?.status === "CORRECTION_NEEDED" && (closing.cashierReport.managerNote || closing.cashierReport.adminNote)
                ? `Remark: ${closing.cashierReport.managerNote || closing.cashierReport.adminNote}`
                : closing.cashierReport
                  ? `Submitted by ${closing.cashierReport.submittedBy.name} on ${formatDateTime(closing.cashierReport.submittedAt)}${closing.cashierReport.managerReviewedBy ? ` · Manager Reviewed (${closing.cashierReport.managerReviewedBy.name})` : ""
                  }`
                  : isManagerApproved
                    ? "Inspect Manager-approved cash denominations and online payment methods below, verify or edit mismatches, and submit report."
                    : "Manager has not approved this day's closing yet. You can preview figures below; verification unlocks after Manager approval."}
            </p>
          </div>

          {canEditOrVerify && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleVerifyAllMethods}
                className="px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Verify All ({verifiedMethodsCount.checked}/{verifiedMethodsCount.total})
              </button>
              <button
                type="button"
                onClick={() => setEditModeGlobal((v) => !v)}
                className={cn(
                  "px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer",
                  editModeGlobal
                    ? "bg-amber-600 text-white border-amber-700"
                    : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                )}
              >
                <Pencil className="w-3.5 h-3.5" />
                {editModeGlobal ? "Done Editing" : "Edit Mismatch / Problem"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
          <CalendarDays className="w-9 h-9 text-slate-400 dark:text-slate-500 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            No Daily Closing Found for {formatDate(dateKey)}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Select another date using the calendar above or pick a Manager-approved closing from the day-wise queue below.
          </p>
        </div>
      )}

      {closing && (
        <>
          {/* Grand Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4"
              style={{ borderTopColor: "#10B981", borderTopWidth: "2px" }}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Physical Cash Verified</span>
                <Banknote className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(liveTotals.cashOnHand)}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums">
                {diffClose(liveTotals.cashOnHand, baselineCashOnHand) ? (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    Manager: {formatCurrency(baselineCashOnHand)}
                  </span>
                ) : (
                  <span className="font-sans text-emerald-600 dark:text-emerald-400 font-medium">
                    Matches Manager cash
                  </span>
                )}
                {liveTotals.shortageTotal > 0 && (
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                    · Short {formatCurrency(liveTotals.shortageTotal)}
                  </span>
                )}
              </div>
            </div>

            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4"
              style={{ borderTopColor: "#7C3AED", borderTopWidth: "2px" }}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Digital / UPI Verified</span>
                <Smartphone className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              </div>
              <div className="mt-2 text-xl font-mono font-bold text-violet-600 dark:text-violet-400 tabular-nums">
                {formatCurrency(liveTotals.onlineTotal)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {liveTotals.onlineBreakdown.filter((i) => i.amount > 0).length} active payment app(s)
                {diffClose(liveTotals.onlineTotal, baselineOnlineTotal) && (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    {" "}· Was {formatCurrency(baselineOnlineTotal)}
                  </span>
                )}
              </div>
            </div>

            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4"
              style={{ borderTopColor: "#D97706", borderTopWidth: "2px" }}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Udhari / Pending Due</span>
                <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="mt-2 text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(liveTotals.udhariTotal)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Pending Due:{" "}
                <strong className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                  {formatCurrency(liveTotals.pendingTotal)}
                </strong>
              </div>
            </div>

            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4"
              style={{ borderTopColor: "#0D9488", borderTopWidth: "2px" }}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Office Counter Txns</span>
                <Store className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              </div>
              <div className="mt-2 text-xl font-mono font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                {formatCurrency(officeSummary.totalAmount + officeSummary.receiptCash + officeSummary.receiptOnline)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {officeSummary.transactionCount} office txns · {officeSummary.receiptCount} receipts
                {officeSummary.includedInDailyClosing && " (In closing)"}
              </div>
            </div>

            <div
              className="rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/50 dark:bg-emerald-950/30 p-4"
              style={{ borderTopColor: "#10B981", borderTopWidth: "2px" }}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span>Grand Verified Total</span>
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(liveTotals.grandVerifiedTotal)}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {verifiedMethodsCount.checked}/{verifiedMethodsCount.total} Methods Ticked
              </div>
            </div>
          </div>

          {/* Payment-Method-by-Payment-Method Checklist */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Cash &amp; Payment Method Verification Checklist
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compare Manager-approved amounts against actual money received, mark verified per method, or edit mismatches below.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {hadEditsFromManager && canEditOrVerify && (
                  <button
                    type="button"
                    onClick={handleResetToManagerBaseline}
                    className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset to Manager Values
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Payment Method</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Manager Approved</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Cashier Verified</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Variance / Diff</th>
                    <th className="text-center px-4 py-2.5 font-semibold">Verify Mark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {/* Physical Cash Row */}
                  {(() => {
                    const diff = round2(liveTotals.cashOnHand - baselineCashOnHand);
                    const checked = Boolean(methodChecks.cash);
                    return (
                      <tr className={cn(checked && "bg-emerald-50/40 dark:bg-emerald-950/20")}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Physical Cash (Handover + Denominations)
                          </div>
                          {reconciliation && (
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              Opening Cash Ref: {formatCurrency(reconciliation.openingCash)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatCurrency(baselineCashOnHand)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatCurrency(liveTotals.cashOnHand)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {Math.abs(diff) < 0.01 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Matched</span>
                          ) : (
                            <span className={diff > 0 ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}>
                              {diff > 0 ? `+${formatCurrency(diff)}` : formatCurrency(diff)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            disabled={!canEditOrVerify}
                            onClick={() => toggleMethodCheck("cash")}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60",
                              checked
                                ? "bg-emerald-600 text-white border-emerald-700"
                                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                            )}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {checked ? "Verified" : "Mark Verified"}
                          </button>
                        </td>
                      </tr>
                    );
                  })()}

                  {/* All Online / UPI Methods */}
                  {liveTotals.onlineBreakdown.map((item) => {
                    const prev = baselineAppMap.get(item.mode.toLowerCase()) ?? 0;
                    const diff = round2(item.amount - prev);
                    const checked = Boolean(methodChecks[item.mode]);
                    return (
                      <tr key={item.mode} className={cn(checked && "bg-emerald-50/40 dark:bg-emerald-950/20")}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-blue-500" />
                            {item.mode}
                            {item.count > 0 && (
                              <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                                {item.count} txns
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatCurrency(prev)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                          {formatCurrency(item.amount)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {Math.abs(diff) < 0.01 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Matched</span>
                          ) : (
                            <span className={diff > 0 ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}>
                              {diff > 0 ? `+${formatCurrency(diff)}` : formatCurrency(diff)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            disabled={!canEditOrVerify}
                            onClick={() => toggleMethodCheck(item.mode)}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60",
                              checked
                                ? "bg-emerald-600 text-white border-emerald-700"
                                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                            )}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {checked ? "Verified" : "Mark Verified"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {/* Udhari / Credit Row */}
                  {(() => {
                    const diff = round2(liveTotals.udhariTotal - baselineUdhari);
                    const checked = Boolean(methodChecks.udhari);
                    return (
                      <tr className={cn(checked && "bg-emerald-50/40 dark:bg-emerald-950/20")}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-amber-500" />
                            Customer Udhari / Credit
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatCurrency(baselineUdhari)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatCurrency(liveTotals.udhariTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {Math.abs(diff) < 0.01 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Matched</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              {diff > 0 ? `+${formatCurrency(diff)}` : formatCurrency(diff)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            disabled={!canEditOrVerify}
                            onClick={() => toggleMethodCheck("udhari")}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60",
                              checked
                                ? "bg-emerald-600 text-white border-emerald-700"
                                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                            )}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {checked ? "Verified" : "Mark Verified"}
                          </button>
                        </td>
                      </tr>
                    );
                  })()}

                  {/* Pending Due Row */}
                  {(() => {
                    const diff = round2(liveTotals.pendingTotal - baselinePending);
                    const checked = Boolean(methodChecks.pending);
                    return (
                      <tr className={cn(checked && "bg-emerald-50/40 dark:bg-emerald-950/20")}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-rose-500" />
                            Pending Customer Payment
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatCurrency(baselinePending)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatCurrency(liveTotals.pendingTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {Math.abs(diff) < 0.01 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Matched</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              {diff > 0 ? `+${formatCurrency(diff)}` : formatCurrency(diff)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            disabled={!canEditOrVerify}
                            onClick={() => toggleMethodCheck("pending")}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60",
                              checked
                                ? "bg-emerald-600 text-white border-emerald-700"
                                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                            )}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {checked ? "Verified" : "Mark Verified"}
                          </button>
                        </td>
                      </tr>
                    );
                  })()}
                </tbody>
                <tfoot className="bg-slate-900 dark:bg-slate-950 text-white text-xs font-semibold border-t border-slate-800">
                  <tr>
                    <td className="px-4 py-3">
                      TOTAL CLOSING COLLECTION (Cash + Digital + Udhari{!officeSummary.includedInDailyClosing && officeSummary.totalAmount > 0 ? " + Office Counter" : ""})
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                      {formatCurrency(
                        round2(
                          baselineCashOnHand +
                          baselineOnlineTotal +
                          baselineUdhari +
                          liveTotals.effectiveOfficeTotal
                        )
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-400 text-sm tabular-nums">
                      {formatCurrency(liveTotals.grandVerifiedTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {hadEditsFromManager ? (
                        <span className="text-amber-300">Edited</span>
                      ) : (
                        <span className="text-emerald-300">Exact Match</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-xs tabular-nums">
                      {verifiedMethodsCount.checked}/{verifiedMethodsCount.total} Marked
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Office Counter Summary Strip (when separate from DailyClosingEmployee or alongside) */}
          {(officeSummary.transactionCount > 0 || officeSummary.receiptCount > 0) && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Store className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Office Counter &amp; Payment Receipts Summary ({formatDate(dateKey)})
                  </h3>
                  {officeSummary.includedInDailyClosing ? (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      Included via Office Closing Row
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                      Added into Grand Total
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  <span>Office Cash: <strong className="text-slate-900 dark:text-white">{formatCurrency(officeSummary.totalCash)}</strong></span>
                  <span>Office Digital: <strong className="text-slate-900 dark:text-white">{formatCurrency(officeSummary.totalOnline)}</strong></span>
                  <span>Office Credit: <strong className="text-slate-900 dark:text-white">{formatCurrency(officeSummary.totalCredit)}</strong></span>
                  {officeSummary.receiptCount > 0 && (
                    <span>Receipts: <strong className="text-slate-900 dark:text-white">{formatCurrency(officeSummary.receiptCash + officeSummary.receiptOnline)}</strong></span>
                  )}
                </div>
              </div>
              {canEditOrVerify && (
                <button
                  type="button"
                  onClick={() =>
                    setOfficeChecks((p) => ({
                      officeCash: !p.officeCash,
                      officeOnline: !p.officeCash,
                    }))
                  }
                  className={cn(
                    "px-3.5 py-2 rounded-md text-xs font-semibold border flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors",
                    officeChecks.officeCash
                      ? "bg-emerald-600 text-white border-emerald-700"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  )}
                >
                  <Check className="w-3.5 h-3.5" />
                  {officeChecks.officeCash ? "Office Counter Verified ✓" : "Verify Office Counter"}
                </button>
              )}
            </div>
          )}

          {/* Per-Employee Cash & Payment Verification / Edit Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Delivery Boy &amp; Counter Closings ({empStates.length})
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Click &quot;Edit Cash / Payment&quot; on any staff card to inspect or fix denomination / UPI mismatches
              </span>
            </div>

            {empStates.map((emp) => {
              const isExpanded = editModeGlobal || expandedEmpId === emp.employeeClosingId;
              const expCash = round2(emp.expectedTotal - emp.onlineAmount - emp.udhariAmount);
              const shortage = expCash > emp.actualCashGiven ? round2(expCash - emp.actualCashGiven) : 0;
              const excess = emp.actualCashGiven > expCash ? round2(emp.actualCashGiven - expCash) : 0;
              const activeApps = emp.onlineBreakdown.filter((b) => b.amount > 0);

              return (
                <div
                  key={emp.employeeClosingId}
                  className={cn(
                    "rounded-lg border transition-colors overflow-hidden bg-white dark:bg-[#0F172A]",
                    emp.cashierVerified
                      ? "border-emerald-300 dark:border-emerald-800/80"
                      : "border-slate-200 dark:border-slate-800"
                  )}
                >
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">{emp.name}</span>
                        {emp.isOfficeSale && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            Office Sale
                          </span>
                        )}
                        <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                          {emp.totalDelivered} cylinders
                        </span>
                        {shortage > 0 && (
                          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 tabular-nums">
                            Shortage {formatCurrency(shortage)}
                          </span>
                        )}
                        {excess > 0 && (
                          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 tabular-nums">
                            Excess +{formatCurrency(excess)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        <span>
                          Cash Handover: <strong className="text-slate-900 dark:text-white">{formatCurrency(emp.actualCashGiven)}</strong>
                        </span>
                        <span>
                          Online/UPI: <strong className="text-blue-600 dark:text-blue-400">{formatCurrency(emp.onlineAmount)}</strong>
                        </span>
                        <span>
                          Udhari: <strong className="text-slate-900 dark:text-white">{formatCurrency(emp.udhariAmount)}</strong>
                        </span>
                        <span>
                          Pending: <strong className="text-rose-600 dark:text-rose-400">{formatCurrency(emp.pendingAmount)}</strong>
                        </span>
                      </div>

                      {activeApps.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {activeApps.map((app) => (
                            <span
                              key={app.mode}
                              className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 tabular-nums"
                            >
                              {app.mode}: {formatCurrency(app.amount)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!canEditOrVerify}
                        onClick={() =>
                          updateEmployeeState(emp.employeeClosingId, (p) => ({
                            ...p,
                            cashierVerified: !p.cashierVerified,
                          }))
                        }
                        className={cn(
                          "px-3 py-1.5 rounded-md text-xs font-semibold border flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors",
                          emp.cashierVerified
                            ? "bg-emerald-600 text-white border-emerald-700"
                            : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                        )}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {emp.cashierVerified ? "Staff Verified ✓" : "Mark Verified"}
                      </button>

                      {canEditOrVerify && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedEmpId((curr) =>
                              curr === emp.employeeClosingId ? null : emp.employeeClosingId
                            )
                          }
                          className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit Cash / Payment
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && canEditOrVerify && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-4">
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-[#0F172A] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                Physical Cash Given (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={emp.actualCashGiven}
                                onChange={(ev) => {
                                  const val = Math.max(0, Number(ev.target.value) || 0);
                                  updateEmployeeState(emp.employeeClosingId, (p) => ({
                                    ...p,
                                    actualCashGiven: val,
                                    cashCollected: val,
                                  }));
                                }}
                                className="w-full px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                Udhari / Credit (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={emp.udhariAmount}
                                onChange={(ev) => {
                                  const val = Math.max(0, Number(ev.target.value) || 0);
                                  updateEmployeeState(emp.employeeClosingId, (p) => ({
                                    ...p,
                                    udhariAmount: val,
                                  }));
                                }}
                                className="w-full px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                Pending Due (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={emp.pendingAmount}
                                onChange={(ev) => {
                                  const val = Math.max(0, Number(ev.target.value) || 0);
                                  updateEmployeeState(emp.employeeClosingId, (p) => ({
                                    ...p,
                                    pendingAmount: val,
                                  }));
                                }}
                                className="w-full px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono font-semibold text-rose-600 dark:text-rose-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 tabular-nums"
                              />
                            </div>
                          </div>

                          <CashDenominationCounter
                            initialDenominations={emp.cashDenominations}
                            defaultExpanded={false}
                            onChange={(denoms, total) => {
                              updateEmployeeState(emp.employeeClosingId, (p) => ({
                                ...p,
                                cashDenominations: denoms,
                                actualCashGiven: total > 0 ? total : p.actualCashGiven,
                                cashCollected: total > 0 ? total : p.cashCollected,
                              }));
                            }}
                          />
                        </div>

                        <div className="space-y-3">
                          <OnlinePaymentBreakdownCard
                            items={emp.onlineBreakdown}
                            totalOnlineAmount={emp.onlineAmount}
                            editable={true}
                            defaultExpanded={true}
                            onChange={(updatedItems, totalOnline) => {
                              updateEmployeeState(emp.employeeClosingId, (p) => ({
                                ...p,
                                onlineBreakdown: updatedItems,
                                onlineAmount: totalOnline,
                              }));
                            }}
                          />

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Cashier Note for {emp.name}
                            </label>
                            <input
                              type="text"
                              value={emp.cashierNotes}
                              placeholder="Optional note about cash or UPI correction..."
                              onChange={(ev) => {
                                const val = ev.target.value;
                                updateEmployeeState(emp.employeeClosingId, (p) => ({
                                  ...p,
                                  cashierNotes: val,
                                }));
                              }}
                              className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Submit Report Section */}
          {canEditOrVerify && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-4">
              {hadEditsFromManager && (
                <div className="p-3.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    Amounts differ from Manager-approved baseline — Discrepancy Reason Required
                  </div>
                  <input
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="e.g., Customer paid ₹500 extra via PhonePe instead of Cash, corrected denomination count..."
                    className="w-full px-3 py-2 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Cashier Remarks to Manager &amp; Admin (Optional)
                </label>
                <textarea
                  rows={2}
                  value={cashierNotes}
                  onChange={(e) => setCashierNotes(e.target.value)}
                  placeholder="Summary note for Manager and Admin verification report..."
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Submitting will lock in verified amounts of{" "}
                  <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(liveTotals.grandVerifiedTotal)}
                  </strong>{" "}
                  and notify <strong>Manager</strong> &amp; <strong>Admin</strong>.
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSubmitVerification}
                  className="px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {closing.cashierReport
                    ? "Update & Resubmit Report to Manager & Admin"
                    : "Verify & Submit Report to Manager & Admin"}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Day-wise Closing Verification Queue */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent Daily Closings &amp; Verification History
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any date to load and verify its cash and payment breakdown
            </p>
          </div>
          <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "READY", label: "Ready for Cashier" },
                { id: "VERIFIED", label: "Verified" },
                { id: "EDITED", label: "Edited / Correction" },
                { id: "APPROVED", label: "Admin Approved" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQueueFilter(f.id)}
                className={cn(
                  "px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors",
                  queueFilter === f.id
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-96 overflow-y-auto">
          {filteredQueue.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No closings match this filter.
            </div>
          ) : (
            filteredQueue.map((item) => {
              const isSelected = item.dateKey === dateKey;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDateChange(item.dateKey)}
                  className={cn(
                    "w-full text-left px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer",
                    isSelected && "bg-blue-50/70 dark:bg-blue-950/30"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    <div>
                      <div className="text-xs font-mono font-semibold text-slate-900 dark:text-white flex items-center gap-2 tabular-nums">
                        {formatDate(item.dateKey)}
                        {isSelected && (
                          <span className="font-sans text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            Viewing
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {item.employeeCount} staff · Cash {formatCurrency(item.cashOnHand)} · Online {formatCurrency(item.totalOnlinePayment)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(item.grandVerifiedTotal)}
                    </span>
                    <span
                      className={cn(
                        "text-[11px] font-semibold px-2 py-0.5 rounded border",
                        item.reportStatus === "ADMIN_APPROVED"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                          : item.cashierStatus === "CASHIER_EDITED"
                            ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                            : item.cashierStatus === "CASHIER_VERIFIED"
                              ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                              : item.managerApprovedAt
                                ? "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      )}
                    >
                      {item.reportStatus === "ADMIN_APPROVED"
                        ? "Admin Approved ✓"
                        : item.cashierStatus === "CASHIER_EDITED"
                          ? "Edited by Cashier"
                          : item.cashierStatus === "CASHIER_VERIFIED"
                            ? "Cashier Verified ✓"
                            : item.managerApprovedAt
                              ? "Ready for Cashier"
                              : "Pending Manager"}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
