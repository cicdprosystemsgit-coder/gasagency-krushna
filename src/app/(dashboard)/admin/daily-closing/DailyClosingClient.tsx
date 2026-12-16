"use client";

import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Plus, ClipboardCheck, CheckCircle2, CheckSquare, AlertTriangle, AlertCircle, Edit2 } from "lucide-react";
import { ExportActions } from "@/components/ui/ExportActions";
import {
  exportSingleClosingPDF,
  exportSingleClosingExcel,
  exportClosingsRegisterPDF,
  exportClosingsRegisterExcel,
} from "@/lib/exports/closing-export";
import { createDailyClosingWithEmployees, getDeliveryBoysForDate, getOfficeStaffForDate, approveDailyClosing, updateDailyClosingEmployee } from "@/app/actions/daily-closing";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { DailyClosingEmployeePanel, EmployeeClosingData } from "@/components/daily-closing/DailyClosingEmployeePanel";
import { OfficeSalesPanel, OfficeEmployeeClosingData } from "@/components/daily-closing/OfficeSalesPanel";
import { CashDenominationCounter, CashDenominationItem } from "@/components/daily-closing/CashDenominationCounter";
import { OnlinePaymentBreakdownCard } from "@/components/daily-closing/OnlinePaymentBreakdownCard";
import type { OnlinePaymentBreakdownItem } from "@/lib/daily-closing-helpers";
import { CashierStatusPill, CashierVerificationBanner } from "@/components/daily-closing/CashierStatusBadge";

interface ClosingEmployee {
  id: string;
  deliveryBoy: { id: string; name: string };
  totalDelivered: number;
  pendingQty: number;
  returnedQty: number;
  udhariAmount: number;
  cashCollected: number;
  onlineAmount: number;
  onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
  kmBasedExtra: number;
  expectedTotal: number;
  actualCashGiven: number;
  cashDenominations?: CashDenominationItem[] | null;
  shortageAmount: number;
  excessAmount: number;
  notes: string | null;
  cylinderBreakdown: any[];
  submissionStatus?: string;
  submittedAt?: string | null;
  managerVerifiedAt?: string | null;
  adminConfirmedAt?: string | null;
  shortageAddedToUdhari?: boolean;
}

interface Closing {
  id: string;
  date: string;
  totalDeliveries: number;
  totalCashCollected: number;
  totalOnlinePayment: number;
  onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
  totalUdhari: number;
  totalCollection: number;
  pendingDeliveries: number;
  returnedCylinders: number;
  grandExpected: number;
  cashOnHand: number;
  shortageAmount: number;
  excessAmount: number;
  cashVerified: boolean;
  status: string;
  notes: string | null;
  managerApprovedAt: string | null;
  adminApprovedAt: string | null;
  cashierStatus?: string | null;
  cashierVerifiedBy?: { id: string; name: string } | null;
  cashierReport?: {
    id: string;
    status: string;
    hadEdits: boolean;
    editReason: string | null;
    grandVerifiedTotal: number;
    cashierNotes: string | null;
    submittedAt: string;
  } | null;
  employeeClosings: ClosingEmployee[];
}

interface DailyClosingClientProps {
  initialClosings: Closing[];
  role: string;
}

export function DailyClosingClient({ initialClosings, role }: DailyClosingClientProps) {
  const [closings, setClosings] = useState(initialClosings);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailClosing, setDetailClosing] = useState<Closing | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editableEmployees, setEditableEmployees] = useState<EmployeeClosingData[]>([]);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Wizard state
  const [step, setStep] = useState(1);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [fetchedEmployees, setFetchedEmployees] = useState<(EmployeeClosingData & { alreadyClosed?: boolean })[]>([]);
  const [fetchedOfficeEmployees, setFetchedOfficeEmployees] = useState<(OfficeEmployeeClosingData & { alreadyClosed?: boolean })[]>([]);
  const [selectedBoyId, setSelectedBoyId] = useState<string | null>(null);
  const [selectedEmployeeType, setSelectedEmployeeType] = useState<"DELIVERY" | "OFFICE">("DELIVERY");
  const [generalNotes, setGeneralNotes] = useState("");
  const [cashVerified, setCashVerified] = useState(false);
  const [hasSavedAny, setHasSavedAny] = useState(false);

  const fetchEmployeesForClosingDate = (targetDate: string) => {
    setError("");
    setFetchedEmployees([]);
    setFetchedOfficeEmployees([]);
    setSelectedBoyId(null);

    startTransition(async () => {
      // 1. Fetch delivery boys
      const res = await getDeliveryBoysForDate(targetDate);
      if (res.error) {
        setError(res.error);
        return;
      }
      const formatted = (res.deliveryBoys || []).map((db: any) => ({
        deliveryBoyId: db.deliveryBoy.id,
        deliveryBoyName: db.deliveryBoy.name,
        cylinderBreakdown: db.products.map((p: any) => ({
          productId: p.productId,
          productName: p.productName,
          soldQty: p.soldQty,
          baseRate: p.baseRate,
          kmRate: p.kmRate,
          kmExtra: p.kmExtra,
          totalAmt: p.totalAmt,
          paymentMode: p.paymentMode,
          modeKey: p.modeKey,
          cashAmt: p.cashAmt,
          onlineAmt: p.onlineAmt,
          creditAmt: p.creditAmt,
        })),
        totalDelivered: db.totalDelivered,
        pendingQty: db.pendingQty,
        pendingAmount: db.pendingAmount || 0,
        pendingDetails: db.pendingDetails || [],
        returnedQty: db.returnedQty,
        udhariAmount: db.udhariAmount,
        cashCollected: db.cashCollected,
        onlineAmount: db.onlineAmount,
        onlineBreakdown: db.onlineBreakdown || [],
        kmBasedExtra: 0,
        expectedTotal: db.expectedTotal ?? (db.cashCollected + db.onlineAmount + db.udhariAmount),
        actualCashGiven: db.actualCashGiven ?? 0,
        cashDenominations: db.cashDenominations || [],
        notes: db.submittedNotes || "",
        submissionStatus: db.submissionStatus,
        alreadyClosed: db.alreadyClosed,
        tripsSummary: db.tripsSummary,
      }));
      setFetchedEmployees(formatted);

      // 2. Fetch office staff
      const officeRes = await getOfficeStaffForDate(targetDate);
      if (!officeRes.error && officeRes.officeStaff) {
        const formattedOffice = officeRes.officeStaff.map((db: any) => ({
          deliveryBoyId: db.deliveryBoyId,
          deliveryBoyName: db.deliveryBoyName,
          totalDelivered: db.totalDelivered,
          pendingQty: db.pendingQty,
          returnedQty: db.returnedQty,
          udhariAmount: db.udhariAmount,
          cashCollected: db.cashCollected,
          onlineAmount: db.onlineAmount,
          onlineBreakdown: db.onlineBreakdown || [],
          kmBasedExtra: 0,
          expectedTotal: db.expectedTotal,
          actualCashGiven: 0,
          notes: "",
          isOfficeSale: true,
          officeTransactionItems: db.officeTransactionItems,
          alreadyClosed: db.alreadyClosed,
        }));
        setFetchedOfficeEmployees(formattedOffice);
      }
    });
  };

  const filteredClosings = closings.filter((c) => {
    const cDate = new Date(c.date);
    cDate.setHours(0, 0, 0, 0);
    if (dateFrom && cDate < new Date(dateFrom)) return false;
    if (dateTo && cDate > new Date(dateTo)) return false;
    return true;
  });

  const handleOpenModal = () => {
    setStep(1);
    setSelectedEmployeeType("DELIVERY");
    setCashVerified(false);
    setGeneralNotes("");
    setHasSavedAny(false);
    setModalOpen(true);
    fetchEmployeesForClosingDate(selectedDate);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    if (hasSavedAny) {
      window.location.reload();
    }
  };

  const handleEmployeeChange = (index: number, updated: EmployeeClosingData) => {
    const next = [...fetchedEmployees];
    next[index] = updated;
    setFetchedEmployees(next);
  };

  const handleOfficeEmployeeChange = (updated: OfficeEmployeeClosingData) => {
    const next = [...fetchedOfficeEmployees];
    const index = next.findIndex(e => e.deliveryBoyId === updated.deliveryBoyId);
    if (index !== -1) {
      next[index] = updated;
      setFetchedOfficeEmployees(next);
    }
  };

  const handleSubmitClosing = () => {
    if (!cashVerified) {
      setError("Please physically verify all cash payments and check the confirmation box.");
      return;
    }
    setError("");
    const isOffice = selectedEmployeeType === "OFFICE";
    const activeBoy = isOffice
      ? fetchedOfficeEmployees.find((e) => e.deliveryBoyId === selectedBoyId)
      : fetchedEmployees.find((e) => e.deliveryBoyId === selectedBoyId);
    if (!activeBoy) {
      setError("No active employee selected.");
      return;
    }

    const payload = {
      date: selectedDate,
      notes: generalNotes,
      employeeClosings: [
        {
          ...activeBoy,
          isOfficeSale: isOffice,
        }
      ],
      cashVerified: true,
    };

    startTransition(async () => {
      const res = await createDailyClosingWithEmployees(JSON.stringify(payload));
      if (res.error) {
        setError(res.error);
        return;
      }
      setHasSavedAny(true);

      // Re-fetch to update statuses
      const fetchRes = await getDeliveryBoysForDate(selectedDate);
      if (!fetchRes.error && fetchRes.deliveryBoys) {
        const formatted = fetchRes.deliveryBoys.map((db: any) => ({
          deliveryBoyId: db.deliveryBoy.id,
          deliveryBoyName: db.deliveryBoy.name,
          cylinderBreakdown: db.products.map((p: any) => ({
            productId: p.productId,
            productName: p.productName,
            soldQty: p.soldQty,
            baseRate: p.baseRate,
            kmRate: p.kmRate,
            kmExtra: p.kmExtra,
            totalAmt: p.totalAmt,
            paymentMode: p.paymentMode,
            modeKey: p.modeKey,
            cashAmt: p.cashAmt,
            onlineAmt: p.onlineAmt,
            creditAmt: p.creditAmt,
          })),
          totalDelivered: db.totalDelivered,
          pendingQty: db.pendingQty,
          pendingAmount: db.pendingAmount || 0,
          pendingDetails: db.pendingDetails || [],
          returnedQty: db.returnedQty,
          udhariAmount: db.udhariAmount,
          cashCollected: db.cashCollected,
          onlineAmount: db.onlineAmount,
          onlineBreakdown: db.onlineBreakdown || [],
          kmBasedExtra: 0,
          expectedTotal: db.expectedTotal ?? (db.cashCollected + db.onlineAmount + db.udhariAmount),
          actualCashGiven: db.actualCashGiven ?? 0,
          cashDenominations: db.cashDenominations || [],
          notes: db.submittedNotes || "",
          submissionStatus: db.submissionStatus,
          alreadyClosed: db.alreadyClosed,
        }));
        setFetchedEmployees(formatted);
      }

      const officeRes = await getOfficeStaffForDate(selectedDate);
      if (!officeRes.error && officeRes.officeStaff) {
        const formattedOffice = officeRes.officeStaff.map((db: any) => ({
          deliveryBoyId: db.deliveryBoyId,
          deliveryBoyName: db.deliveryBoyName,
          totalDelivered: db.totalDelivered,
          pendingQty: db.pendingQty,
          returnedQty: db.returnedQty,
          udhariAmount: db.udhariAmount,
          cashCollected: db.cashCollected,
          onlineAmount: db.onlineAmount,
          onlineBreakdown: db.onlineBreakdown || [],
          kmBasedExtra: 0,
          expectedTotal: db.expectedTotal,
          actualCashGiven: 0,
          notes: "",
          isOfficeSale: true,
          officeTransactionItems: db.officeTransactionItems,
          alreadyClosed: db.alreadyClosed,
        }));
        setFetchedOfficeEmployees(formattedOffice);
      }

      setCashVerified(false);
      setGeneralNotes("");
      setSelectedBoyId(null);
      setStep(1);
    });
  };

  const handleApprove = (id: string) => {
    startTransition(async () => {
      const result = await approveDailyClosing(id, role);
      if (result.success) {
        setClosings((prev) =>
          prev.map((c) =>
            c.id === id
              ? {
                ...c,
                status: role === "ADMIN" ? "APPROVED" : "PENDING",
                managerApprovedAt: role === "MANAGER" ? new Date().toISOString() : c.managerApprovedAt,
                adminApprovedAt: role === "ADMIN" ? new Date().toISOString() : c.adminApprovedAt,
              }
              : c
          )
        );
        if (detailClosing?.id === id) {
          setDetailClosing((prev) =>
            prev
              ? {
                ...prev,
                status: role === "ADMIN" ? "APPROVED" : "PENDING",
                managerApprovedAt: role === "MANAGER" ? new Date().toISOString() : prev.managerApprovedAt,
                adminApprovedAt: role === "ADMIN" ? new Date().toISOString() : prev.adminApprovedAt,
              }
              : null
          );
        }
      }
    });
  };

  // Entering edit mode for existing closing records
  const handleStartEdit = (closing: Closing) => {
    const editable = closing.employeeClosings.map((ec) => ({
      id: ec.id, // Keep the db row ID to update
      deliveryBoyId: ec.deliveryBoy.id,
      deliveryBoyName: ec.deliveryBoy.name,
      cylinderBreakdown: ec.cylinderBreakdown,
      totalDelivered: ec.totalDelivered,
      pendingQty: ec.pendingQty,
      pendingAmount: (ec as any).pendingAmount || 0,
      pendingDetails: (ec as any).pendingDetails || [],
      returnedQty: ec.returnedQty,
      udhariAmount: ec.udhariAmount,
      cashCollected: ec.cashCollected,
      onlineAmount: ec.onlineAmount,
      onlineBreakdown: ec.onlineBreakdown || [],
      kmBasedExtra: ec.kmBasedExtra,
      expectedTotal: ec.expectedTotal,
      actualCashGiven: ec.actualCashGiven,
      cashDenominations: ec.cashDenominations || [],
      notes: ec.notes || "",
      submissionStatus: ec.submissionStatus,
      submittedAt: ec.submittedAt,
      managerVerifiedAt: ec.managerVerifiedAt,
      adminConfirmedAt: ec.adminConfirmedAt,
      shortageAddedToUdhari: ec.shortageAddedToUdhari,
      isOfficeSale: !!(ec as any).isOfficeSale,
      officeTransactionItems: (ec as any).isOfficeSale ? (ec.cylinderBreakdown as any) : [],
    }));
    setEditableEmployees(editable as any[]);
    setEditMode(true);
  };

  const handleDirectEdit = (closing: Closing) => {
    setDetailClosing(closing);
    handleStartEdit(closing);
  };

  const handleEditableEmployeeChange = (index: number, updated: EmployeeClosingData) => {
    const next = [...editableEmployees];
    next[index] = updated;
    setEditableEmployees(next);
  };

  const handleSaveChanges = () => {
    setError("");
    startTransition(async () => {
      try {
        for (const emp of editableEmployees) {
          const rowId = (emp as any).id;
          if (rowId) {
            await updateDailyClosingEmployee(rowId, JSON.stringify(emp));
          }
        }
        window.location.reload();
      } catch (err: any) {
        setError(err.message || "Failed to save changes.");
      }
    });
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            {filteredClosings.length} closing records
          </span>
          <DateRangePicker
            dateFrom={dateFrom}
            dateTo={dateTo}
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
            }}
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <ExportActions
            onExportPDF={() => exportClosingsRegisterPDF(filteredClosings, dateFrom, dateTo)}
            onExportExcel={() => exportClosingsRegisterExcel(filteredClosings, dateFrom, dateTo)}
            disabled={filteredClosings.length === 0}
          />
          <button
            type="button"
            onClick={handleOpenModal}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Record Daily Closing
          </button>
        </div>
      </div>

      {/* Closings List (Mobile Cards & Desktop Table) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {/* MOBILE STACKED CARDS (<768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filteredClosings.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <ClipboardCheck className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-500 dark:text-slate-400 text-xs">No daily closing records found</p>
            </div>
          ) : (
            filteredClosings.map((c) => (
              <div key={`mob-dc-${c.id}`} className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-900 dark:text-white text-sm tabular-nums">
                    {formatDate(c.date)}
                  </span>
                  <StatusBadge status={c.status === "PENDING" && c.managerApprovedAt ? "MANAGER_APPROVED" : c.status} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-900/70 p-2.5 rounded-md border border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Deliveries</span>
                    <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {c.totalDeliveries} cylinders
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Cash Handover</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(c.cashOnHand)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Online</span>
                    <span className="font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                      {formatCurrency(c.totalOnlinePayment)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Udhari</span>
                    <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrency(c.totalUdhari)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="text-xs font-mono tabular-nums">
                    <span className="font-sans text-[11px] text-slate-500 dark:text-slate-400 mr-1">Difference:</span>
                    {c.shortageAmount > 0 ? (
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">-{formatCurrency(c.shortageAmount)}</span>
                    ) : c.excessAmount > 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">+{formatCurrency(c.excessAmount)}</span>
                    ) : (
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">Balanced</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailClosing(c);
                        setEditMode(false);
                      }}
                      className="text-xs text-blue-700 dark:text-blue-300 font-semibold bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded-md transition cursor-pointer"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDirectEdit(c)}
                      className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 px-3 py-1.5 rounded-md transition border border-amber-200 dark:border-amber-800 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* DESKTOP TABLE (>=768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                <th className="px-4 py-2.5 text-left">Date</th>
                <th className="px-4 py-2.5 text-center">Deliveries</th>
                <th className="px-4 py-2.5 text-right">Cash Handover</th>
                <th className="px-4 py-2.5 text-right">Online Payments</th>
                <th className="px-4 py-2.5 text-right">Udhari (Credit)</th>
                <th className="px-4 py-2.5 text-right">Shortage / Excess</th>
                <th className="px-4 py-2.5 text-left">Status</th>
                <th className="px-4 py-2.5 text-left">Cashier</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredClosings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center">
                    <ClipboardCheck className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
                    <p className="text-slate-500 dark:text-slate-400">No daily closing records found</p>
                  </td>
                </tr>
              ) : (
                filteredClosings.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatDate(c.date)}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {c.totalDeliveries}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(c.cashOnHand)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                      {formatCurrency(c.totalOnlinePayment)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrency(c.totalUdhari)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {c.shortageAmount > 0 ? (
                        <span className="text-rose-600 dark:text-rose-400">-{formatCurrency(c.shortageAmount)}</span>
                      ) : c.excessAmount > 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400">+{formatCurrency(c.excessAmount)}</span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Balanced</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status === "PENDING" && c.managerApprovedAt ? "MANAGER_APPROVED" : c.status} />
                    </td>
                    <td className="px-4 py-3">
                      <CashierStatusPill cashierStatus={c.cashierStatus} cashierReport={c.cashierReport} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailClosing(c);
                            setEditMode(false);
                          }}
                          className="text-xs text-blue-700 dark:text-blue-300 font-semibold bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 px-2.5 py-1.5 rounded-md transition cursor-pointer"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDirectEdit(c)}
                          className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 px-2.5 py-1.5 rounded-md transition border border-amber-200 dark:border-amber-800 cursor-pointer"
                          title="Edit Daily Closing"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Daily Closing Wizard Modal (Add closing) */}
      <Modal open={modalOpen} onClose={handleCloseModal} title="Record Daily Closing" size="xl" style={{ minHeight: "500px" }}>
        <div className="space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3.5">
            {[
              { num: 1, label: "Select Date" },
              { num: 2, label: "Adjust Staff Records" },
              { num: 3, label: "Verify Physical Cash" },
            ].map((s) => (
              <div key={s.num} className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-mono font-semibold ${
                    step === s.num
                      ? "bg-blue-600 text-white"
                      : step > s.num
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {s.num}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    step === s.num ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {s.label}
                </span>
              </div>
            ))}
          </div>

          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 rounded-md text-xs flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Select Date & Employee */}
          {step === 1 && (
            <div className="space-y-4 max-w-md mx-auto py-4 min-h-[480px]">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Select Closing Date
                </label>
                <CalendarPicker
                  value={selectedDate}
                  onChange={(val) => {
                    setSelectedDate(val);
                    fetchEmployeesForClosingDate(val);
                  }}
                />
              </div>

              {isPending ? (
                <div className="text-center py-6 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Fetching employee records for this date...
                </div>
              ) : (fetchedEmployees.filter((emp) => !emp.alreadyClosed).length > 0 || fetchedOfficeEmployees.filter((emp) => !emp.alreadyClosed).length > 0) ? (
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Select Employee
                  </label>
                  <select
                    value={selectedBoyId ? `${selectedEmployeeType}:${selectedBoyId}` : ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) {
                        const [type, id] = val.split(":");
                        setSelectedEmployeeType(type as "DELIVERY" | "OFFICE");
                        setSelectedBoyId(id);
                      } else {
                        setSelectedBoyId(null);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900"
                  >
                    <option value="">-- Choose Employee --</option>
                    {fetchedEmployees.filter((emp) => !emp.alreadyClosed).length > 0 && (
                      <optgroup label="Delivery Personnel">
                        {fetchedEmployees.filter((emp) => !emp.alreadyClosed).map((emp) => (
                          <option key={emp.deliveryBoyId} value={`DELIVERY:${emp.deliveryBoyId}`}>
                            {emp.deliveryBoyName}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {fetchedOfficeEmployees.filter((emp) => !emp.alreadyClosed).length > 0 && (
                      <optgroup label="Office Sales Staff">
                        {fetchedOfficeEmployees.filter((emp) => !emp.alreadyClosed).map((emp) => (
                          <option key={emp.deliveryBoyId} value={`OFFICE:${emp.deliveryBoyId}`}>
                            {emp.deliveryBoyName}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      if (selectedBoyId) setStep(2);
                    }}
                    disabled={!selectedBoyId}
                    className="w-full mt-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 rounded-md text-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    Proceed to Reconcile
                  </button>
                </div>
              ) : (
                <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400">
                  {(fetchedEmployees.length > 0 || fetchedOfficeEmployees.length > 0)
                    ? "All employee records for this date have been reconciled."
                    : "No active records found for this date."}
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Adjust Boy Records */}
          {step === 2 && (
            <div className="space-y-4">
              {(() => {
                const isOffice = selectedEmployeeType === "OFFICE";
                const emp = isOffice
                  ? fetchedOfficeEmployees.find(e => e.deliveryBoyId === selectedBoyId)
                  : fetchedEmployees.find(e => e.deliveryBoyId === selectedBoyId);
                const empIndex = isOffice
                  ? fetchedOfficeEmployees.findIndex(e => e.deliveryBoyId === selectedBoyId)
                  : fetchedEmployees.findIndex(e => e.deliveryBoyId === selectedBoyId);

                if (!emp) {
                  return (
                    <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400">
                      No active employee selected. Please go back and select one.
                      <button
                        type="button"
                        onClick={() => { setSelectedBoyId(null); setStep(1); }}
                        className="mt-2 block mx-auto px-4 py-2 bg-blue-600 text-white rounded-md font-semibold cursor-pointer"
                      >
                        Back to Selection
                      </button>
                    </div>
                  );
                }
                return (
                  <div className="space-y-4">
                    <div className="flex justify-between items-center bg-blue-50/60 dark:bg-blue-950/30 px-4 py-2.5 rounded-lg border border-blue-200 dark:border-blue-800/70">
                      <p className="text-xs text-blue-800 dark:text-blue-200 font-medium">
                        Reconciling: <span className="font-semibold">{emp.deliveryBoyName}</span> for{" "}
                        <span className="font-mono tabular-nums">{formatDate(selectedDate)}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => { setSelectedBoyId(null); setStep(1); }}
                        className="text-xs text-slate-700 dark:text-slate-200 hover:text-slate-900 font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-md transition cursor-pointer"
                      >
                        Change Employee
                      </button>
                    </div>

                    <div className="max-h-[50vh] overflow-y-auto pr-1">
                      {isOffice ? (
                        <OfficeSalesPanel
                          employee={emp as OfficeEmployeeClosingData}
                          onChange={handleOfficeEmployeeChange}
                        />
                      ) : (
                        <DailyClosingEmployeePanel
                          employee={emp as any}
                          onChange={(updated) => handleEmployeeChange(empIndex, updated)}
                        />
                      )}
                    </div>

                    <div className="flex justify-between items-center pt-3 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => { setSelectedBoyId(null); setStep(1); }}
                        className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition cursor-pointer"
                      >
                        Next: Verify Cash &amp; Submit
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* STEP 3: Verify Physical Cash */}
          {step === 3 && (
            <div className="space-y-4">
              {(() => {
                const isOffice = selectedEmployeeType === "OFFICE";
                const emp = (isOffice
                  ? fetchedOfficeEmployees.find(e => e.deliveryBoyId === selectedBoyId)
                  : fetchedEmployees.find(e => e.deliveryBoyId === selectedBoyId)) as any;
                if (!emp) return null;
                const expectedCash = emp.expectedTotal - emp.onlineAmount - emp.udhariAmount;
                const disc = emp.actualCashGiven - expectedCash;
                return (
                  <>
                    <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                        Reconciliation Summary — {emp.deliveryBoyName}
                      </h4>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                        <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Online Payments (UPI)</p>
                          <p className="text-sm font-mono font-semibold text-violet-600 dark:text-violet-400 mt-1 tabular-nums">
                            {formatCurrency(emp.onlineAmount)}
                          </p>
                        </div>
                        <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Udhari (Credit)</p>
                          <p className="text-sm font-mono font-semibold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                            {formatCurrency(emp.udhariAmount)}
                          </p>
                        </div>
                        <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Expected Cash</p>
                          <p className="text-sm font-mono font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                            {formatCurrency(expectedCash)}
                          </p>
                        </div>
                        <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Actual Cash Handover</p>
                          <p className="text-sm font-mono font-semibold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                            {formatCurrency(emp.actualCashGiven)}
                          </p>
                        </div>
                        <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800 col-span-1 md:col-span-2">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Discrepancy</p>
                          <p className="text-sm font-mono font-semibold mt-1 tabular-nums">
                            {disc === 0 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">Balanced</span>
                            ) : disc < 0 ? (
                              <span className="text-rose-600 dark:text-rose-400">Shortage of -{formatCurrency(Math.abs(disc))}</span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400">Excess of +{formatCurrency(disc)}</span>
                            )}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Editable Online Payment Types Counter */}
                    <OnlinePaymentBreakdownCard
                      items={emp.onlineBreakdown}
                      totalOnlineAmount={emp.onlineAmount}
                      title="Payment Methods Counter (Online / UPI / Paybook)"
                      editable={true}
                      defaultExpanded={true}
                      onChange={(updatedItems, newTotalOnline) => {
                        const nextCashCollected = Math.max(
                          0,
                          emp.expectedTotal - newTotalOnline - emp.udhariAmount
                        );
                        if (isOffice) {
                          handleOfficeEmployeeChange({
                            ...emp,
                            onlineBreakdown: updatedItems,
                            onlineAmount: newTotalOnline,
                            cashCollected: nextCashCollected,
                          });
                        } else {
                          const empIndex = fetchedEmployees.findIndex(e => e.deliveryBoyId === selectedBoyId);
                          if (empIndex !== -1) {
                            handleEmployeeChange(empIndex, {
                              ...emp,
                              onlineBreakdown: updatedItems,
                              onlineAmount: newTotalOnline,
                              cashCollected: nextCashCollected,
                            });
                          }
                        }
                      }}
                    />

                    {/* Cash Denominations Counter (Notes & Coins Count) */}
                    <div>
                      <CashDenominationCounter
                        initialDenominations={emp.cashDenominations}
                        readOnly={false}
                        defaultExpanded={true}
                        onChange={(updatedDenoms, totalAmount) => {
                          if (isOffice) {
                            handleOfficeEmployeeChange({
                              ...emp,
                              cashDenominations: updatedDenoms,
                              actualCashGiven: totalAmount,
                            });
                          } else {
                            const empIndex = fetchedEmployees.findIndex(e => e.deliveryBoyId === selectedBoyId);
                            if (empIndex !== -1) {
                              handleEmployeeChange(empIndex, {
                                ...emp,
                                cashDenominations: updatedDenoms,
                                actualCashGiven: totalAmount,
                              });
                            }
                          }
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Closing Notes for {emp.deliveryBoyName}
                      </label>
                      <textarea
                        value={generalNotes}
                        onChange={(e) => setGeneralNotes(e.target.value)}
                        placeholder="Explain any shortages, excess, or other reconciliation issues..."
                        rows={2}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 resize-none text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {/* Physical Cash Verification Checkbox */}
                    <div className="flex items-start gap-3 p-3.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-lg">
                      <input
                        type="checkbox"
                        id="admin-confirm-verified"
                        checked={cashVerified}
                        onChange={(e) => setCashVerified(e.target.checked)}
                        className="mt-0.5 w-4 h-4 text-emerald-600 border-slate-300 dark:border-slate-700 rounded focus:ring-emerald-500 cursor-pointer"
                      />
                      <label htmlFor="admin-confirm-verified" className="text-xs text-emerald-900 dark:text-emerald-200 font-semibold cursor-pointer select-none">
                        Physical Cash Verified
                        <span className="block font-normal text-[11px] text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                          I confirm that I have physically counted all notes/coins handed over by {emp.deliveryBoyName} and verified all payments.
                        </span>
                      </label>
                    </div>

                    <div className="flex justify-between items-center pt-3 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                      >
                        Back
                      </button>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setSelectedBoyId(null); setStep(1); }}
                          className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSubmitClosing}
                          disabled={isPending || !cashVerified}
                          className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition disabled:opacity-50 cursor-pointer"
                        >
                          {isPending ? "Submitting..." : `Submit Closing for ${emp.deliveryBoyName}`}
                        </button>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </Modal>

      {/* Details View / Edit Modal */}
      <Modal open={!!detailClosing} onClose={() => { setDetailClosing(null); setEditMode(false); }} title={`Closing Details: ${detailClosing ? formatDate(detailClosing.date) : ""}`} size="xl">
        {detailClosing && (
          <div className="space-y-5">
            {error && (
              <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 rounded-md text-xs flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Aggregate Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-900/70 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Deliveries</p>
                <p className="text-base font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                  {detailClosing.totalDeliveries} cylinders
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Cash Collected</p>
                <p className="text-base font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {formatCurrency(detailClosing.cashOnHand)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Online Payments</p>
                <p className="text-base font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums mt-0.5">
                  {formatCurrency(detailClosing.totalOnlinePayment)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Udhari (Credit)</p>
                <p className="text-base font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                  {formatCurrency(detailClosing.totalUdhari)}
                </p>
              </div>
            </div>

            {/* Combined Online Payment Breakdown */}
            {(detailClosing.totalOnlinePayment > 0 || (detailClosing.onlineBreakdown && detailClosing.onlineBreakdown.length > 0)) && (
              <OnlinePaymentBreakdownCard
                items={detailClosing.onlineBreakdown}
                totalOnlineAmount={detailClosing.totalOnlinePayment}
                title="Combined Online Payment Types Breakdown"
              />
            )}

            {/* Verification status and notes */}
            <div className="flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg">
              <div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 rounded">
                  <CheckSquare className="w-3.5 h-3.5" /> Cash Counts Verified
                </span>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-2 flex items-center gap-1.5">
                  <span>Status:</span>
                  <StatusBadge status={detailClosing.status === "PENDING" && detailClosing.managerApprovedAt ? "MANAGER_APPROVED" : detailClosing.status} />
                </div>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Grand Expected Total</p>
                <p className="text-lg font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailClosing.grandExpected)}
                </p>
              </div>
            </div>

            {detailClosing.shortageAmount > 0 && (
              <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  <span className="font-semibold block">
                    Cash Shortage of {formatCurrency(detailClosing.shortageAmount)} detected
                  </span>
                  <p className="mt-1 text-amber-800 dark:text-amber-300/90 text-[11px] leading-relaxed">
                    <strong>Udhari Auto-Transfer:</strong> Confirming this closing books the shortage as a{" "}
                    <strong>Salary Advance / Udhari</strong> in each respective delivery boy&apos;s account and records it in the Stock Register.
                  </p>
                </div>
              </div>
            )}

            <CashierVerificationBanner
              cashierStatus={detailClosing.cashierStatus}
              cashierVerifiedBy={detailClosing.cashierVerifiedBy}
              cashierReport={detailClosing.cashierReport}
              role={role}
              managerApprovedAt={detailClosing.managerApprovedAt}
            />

            {/* Admin Edit Mode Banner */}
            {editMode && (
              <div className="p-3.5 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg flex items-center justify-between text-xs text-blue-900 dark:text-blue-200">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 bg-blue-100 dark:bg-blue-900/60 rounded-md text-blue-700 dark:text-blue-300">
                    <Edit2 className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-semibold block">Admin Edit Mode</span>
                    <p className="text-[11px] text-blue-700 dark:text-blue-300/90 mt-0.5">
                      Modify sold quantities, km-rates, credit/udhari, online payments, and cash received. Saving recalculates totals and syncs shortages.
                    </p>
                  </div>
                </div>
                <span className="bg-blue-600 text-white font-semibold text-[11px] px-2.5 py-0.5 rounded shrink-0">
                  Editing Active
                </span>
              </div>
            )}

            {/* Edit / View individual employee closings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Employee Closing Breakdown
                </h4>
                {!editMode && (
                  <button
                    type="button"
                    onClick={() => handleStartEdit(detailClosing)}
                    className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 px-3 py-1.5 rounded-md transition border border-amber-200 dark:border-amber-800 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit Closing Records
                  </button>
                )}
              </div>

              <div className="max-h-[40vh] overflow-y-auto pr-1">
                {editMode ? (
                  editableEmployees.map((emp, index) => {
                    const isOffice = (emp as any).isOfficeSale;
                    return isOffice ? (
                      <OfficeSalesPanel
                        key={emp.deliveryBoyId}
                        employee={emp as any}
                        onChange={(updated) => handleEditableEmployeeChange(index, updated as any)}
                      />
                    ) : (
                      <DailyClosingEmployeePanel
                        key={emp.deliveryBoyId}
                        employee={emp as any}
                        onChange={(updated) => handleEditableEmployeeChange(index, updated)}
                      />
                    );
                  })
                ) : (
                  detailClosing.employeeClosings.map((emp) => {
                    const isOffice = (emp as any).isOfficeSale;
                    return isOffice ? (
                      <OfficeSalesPanel
                        key={emp.id}
                        employee={{
                          deliveryBoyId: emp.deliveryBoy.id,
                          deliveryBoyName: emp.deliveryBoy.name,
                          cylinderBreakdown: emp.cylinderBreakdown as any,
                          totalDelivered: emp.totalDelivered,
                          pendingQty: emp.pendingQty,
                          pendingAmount: (emp as any).pendingAmount || 0,
                          pendingDetails: (emp as any).pendingDetails || [],
                          returnedQty: emp.returnedQty,
                          udhariAmount: emp.udhariAmount,
                          cashCollected: emp.cashCollected,
                          onlineAmount: emp.onlineAmount,
                          onlineBreakdown: emp.onlineBreakdown || [],
                          kmBasedExtra: emp.kmBasedExtra,
                          expectedTotal: emp.expectedTotal,
                          actualCashGiven: emp.actualCashGiven,
                          notes: emp.notes || "",
                          isOfficeSale: true,
                          officeTransactionItems: emp.cylinderBreakdown as any,
                        }}
                        onChange={() => { }}
                        readOnly={true}
                      />
                    ) : (
                      <DailyClosingEmployeePanel
                        key={emp.id}
                        employee={{
                          deliveryBoyId: emp.deliveryBoy.id,
                          deliveryBoyName: emp.deliveryBoy.name,
                          cylinderBreakdown: emp.cylinderBreakdown as any,
                          totalDelivered: emp.totalDelivered,
                          pendingQty: emp.pendingQty,
                          pendingAmount: (emp as any).pendingAmount || 0,
                          pendingDetails: (emp as any).pendingDetails || [],
                          returnedQty: emp.returnedQty,
                          udhariAmount: emp.udhariAmount,
                          cashCollected: emp.cashCollected,
                          onlineAmount: emp.onlineAmount,
                          onlineBreakdown: emp.onlineBreakdown || [],
                          kmBasedExtra: emp.kmBasedExtra,
                          expectedTotal: emp.expectedTotal,
                          actualCashGiven: emp.actualCashGiven,
                          cashDenominations: emp.cashDenominations || [],
                          notes: emp.notes || "",
                        }}
                        onChange={() => { }}
                        readOnly={true}
                      />
                    );
                  })
                )}
              </div>
            </div>

            {detailClosing.notes && (
              <div className="bg-slate-50 dark:bg-slate-900/70 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                <h5 className="font-semibold text-slate-900 dark:text-white mb-1">General Notes</h5>
                <p>{detailClosing.notes}</p>
              </div>
            )}

            <div className="flex justify-between items-center pt-3 border-t border-slate-200 dark:border-slate-800 flex-wrap gap-2">
              <ExportActions
                onExportPDF={() => exportSingleClosingPDF(detailClosing)}
                onExportExcel={() => exportSingleClosingExcel(detailClosing)}
                pdfLabel="Closing PDF"
                excelLabel="Closing Excel"
              />

              <div className="flex gap-2">
                {editMode ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveChanges}
                      disabled={isPending}
                      className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition disabled:opacity-60 cursor-pointer"
                    >
                      {isPending ? "Saving..." : "Save Changes"}
                    </button>
                  </>
                ) : (
                  <>
                    {detailClosing.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => handleApprove(detailClosing.id)}
                        disabled={isPending}
                        className="flex items-center gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-md transition disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirm &amp; Approve Closing
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStartEdit(detailClosing)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 transition cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit Records
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailClosing(null)}
                      className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      Close
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
