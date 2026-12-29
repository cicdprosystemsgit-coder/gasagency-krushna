"use client";

import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/Modal";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import {
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  Send,
  Clock,
  Receipt,
  ShieldCheck,
  User,
  Package,
  Banknote,
  AlertCircle,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { submitDeliveryBoyClosing } from "@/app/actions/daily-closing";
import { DailyClosingEmployeePanel } from "@/components/daily-closing/DailyClosingEmployeePanel";
import { CashDenominationCounter, CashDenominationItem } from "@/components/daily-closing/CashDenominationCounter";
import { OnlinePaymentBreakdownCard } from "@/components/daily-closing/OnlinePaymentBreakdownCard";
import { PaymentModeBadge } from "@/components/daily-closing/PaymentModeBadge";
import type { OnlinePaymentBreakdownItem, PendingDeliveryDetailItem } from "@/lib/daily-closing-helpers";

interface EmployeeClosing {
  id: string;
  date: string;
  status: string;
  cashVerified: boolean;
  totalDelivered: number;
  pendingQty: number;
  pendingAmount?: number;
  pendingDetails?: PendingDeliveryDetailItem[] | null;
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
  shortageAddedToUdhari?: boolean;
  submissionStatus?: string;
  submittedAt?: string | null;
  managerVerifiedAt?: string | null;
  adminConfirmedAt?: string | null;
  notes: string | null;
  cylinderBreakdown: any[];
}

interface TodayClosingData {
  date: string;
  totalDelivered: number;
  pendingQty: number;
  pendingAmount?: number;
  pendingDetails?: PendingDeliveryDetailItem[];
  returnedQty: number;
  cashCollected: number;
  onlineAmount: number;
  onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
  udhariAmount: number;
  expectedTotal: number;
  expectedCash: number;
  products: Array<{
    productId: string;
    productName: string;
    soldQty: number;
    baseRate: number;
    kmRate: number;
    kmExtra: number;
    totalAmt: number;
    paymentMode?: string;
    modeKey?: string;
    cashAmt?: number;
    onlineAmt?: number;
    creditAmt?: number;
  }>;
  existingClosing: {
    id: string;
    dailyClosingId: string;
    submissionStatus: string;
    actualCashGiven: number;
    onlineAmount?: number;
    udhariAmount?: number;
    pendingAmount?: number;
    onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
    cashDenominations?: CashDenominationItem[] | null;
    shortageAmount: number;
    excessAmount: number;
    notes: string | null;
    shortageAddedToUdhari: boolean;
    submittedAt: string | null;
    managerVerifiedAt: string | null;
    adminConfirmedAt: string | null;
    dailyClosingStatus: string;
  } | null;
  currentAdvanceBalance: number;
}

interface DeliveryBoyClosingClientProps {
  initialClosings: EmployeeClosing[];
  todayData: TodayClosingData;
  selectedDate: string;
}

export function DeliveryBoyClosingClient({
  initialClosings,
  todayData,
  selectedDate,
}: DeliveryBoyClosingClientProps) {
  const [closings] = useState(initialClosings);
  const [detailClosing, setDetailClosing] = useState<EmployeeClosing | null>(null);

  // Form input state
  const existing = todayData?.existingClosing;
  const initialCash =
    existing?.actualCashGiven !== undefined && existing.actualCashGiven > 0
      ? existing.actualCashGiven
      : todayData.expectedCash;

  const [actualCashGiven, setActualCashGiven] = useState<string>(
    initialCash > 0 ? String(initialCash) : ""
  );
  const [cashDenominations, setCashDenominations] = useState<CashDenominationItem[]>(
    (existing?.cashDenominations as CashDenominationItem[]) || []
  );
  const [onlineBreakdown, setOnlineBreakdown] = useState<OnlinePaymentBreakdownItem[]>(
    (existing?.onlineBreakdown as OnlinePaymentBreakdownItem[]) ||
      (todayData.onlineBreakdown as OnlinePaymentBreakdownItem[]) ||
      []
  );
  const [returnedQty, setReturnedQty] = useState<string>(
    String(todayData.returnedQty || 0)
  );
  const [udhariAmountInput, setUdhariAmountInput] = useState<string>(
    String(existing?.udhariAmount ?? todayData.udhariAmount ?? 0)
  );
  const [pendingAmountInput, setPendingAmountInput] = useState<string>(
    String(existing?.pendingAmount ?? todayData.pendingAmount ?? 0)
  );
  const [notes, setNotes] = useState<string>(existing?.notes || "");

  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const liveOnlineAmount =
    onlineBreakdown.length > 0
      ? Math.round(onlineBreakdown.reduce((sum, i) => sum + (Number(i.amount) || 0), 0) * 100) / 100
      : todayData.onlineAmount;
  const liveUdhariAmount = Math.max(0, parseFloat(udhariAmountInput) || 0);
  const livePendingAmount = Math.max(0, parseFloat(pendingAmountInput) || 0);
  const liveExpectedCash = todayData.expectedTotal - liveOnlineAmount - liveUdhariAmount;

  const cashNum = parseFloat(actualCashGiven) || 0;
  const shortage = liveExpectedCash > cashNum ? liveExpectedCash - cashNum : 0;
  const excess = cashNum > liveExpectedCash ? cashNum - liveExpectedCash : 0;

  const currentStatus = existing?.submissionStatus || "PENDING";
  const isLocked = currentStatus === "VERIFIED_BY_MANAGER" || currentStatus === "APPROVED";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (actualCashGiven === "" || cashNum < 0) {
      setErrorMsg("Please enter a valid actual cash amount.");
      return;
    }

    startTransition(async () => {
      const res = await submitDeliveryBoyClosing({
        date: selectedDate,
        actualCashGiven: cashNum,
        cashDenominations,
        onlineBreakdown,
        onlineAmount: liveOnlineAmount,
        udhariAmount: liveUdhariAmount,
        pendingAmount: livePendingAmount,
        returnedQty: parseInt(returnedQty, 10) || 0,
        notes: notes.trim(),
      });

      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(
          shortage > 0
            ? `Daily closing submitted to Manager! Note: ₹${shortage.toFixed(0)} cash shortage was recorded and will be added to your Udhari upon Manager & Admin verification.`
            : "Daily closing submitted to Manager successfully! Awaiting cash count and verification."
        );
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      }
    });
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* ── 3-Step Process Indicator Bar ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Daily Closing Workflow Status
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              3-tier verification: Delivery Boy submission → Manager Cash Count → Admin Final Confirmation
            </p>
          </div>

          {/* Date Selector */}
          <DateNavigationHeader
            selectedDate={selectedDate}
            onChange={(nextDate) => {
              window.location.href = `?date=${nextDate}`;
            }}
          />
        </div>

        {/* Stepper Steps */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Step 1 */}
          <div
            className={`p-3.5 rounded-lg border flex items-center gap-3 transition ${
              currentStatus === "APPROVED" ||
              currentStatus === "VERIFIED_BY_MANAGER" ||
              currentStatus === "SUBMITTED_TO_MANAGER"
                ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-950 dark:text-blue-200"
                : "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-md flex items-center justify-center font-mono font-semibold text-xs ${
                currentStatus !== "PENDING"
                  ? "bg-blue-600 text-white"
                  : "bg-amber-500 text-white"
              }`}
            >
              {currentStatus !== "PENDING" ? <CheckCircle2 className="w-4 h-4" /> : "1"}
            </div>
            <div className="text-xs">
              <span className="font-semibold block">1. Delivery Boy Submission</span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {existing?.submittedAt
                  ? `Submitted ${formatDateTime(existing.submittedAt)}`
                  : "Fill form & hand over cash"}
              </span>
            </div>
          </div>

          {/* Step 2 */}
          <div
            className={`p-3.5 rounded-lg border flex items-center gap-3 transition ${
              currentStatus === "APPROVED" || currentStatus === "VERIFIED_BY_MANAGER"
                ? "bg-violet-50/70 dark:bg-violet-950/30 border-violet-200 dark:border-violet-800 text-violet-950 dark:text-violet-200"
                : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-md flex items-center justify-center font-mono font-semibold text-xs ${
                currentStatus === "APPROVED" || currentStatus === "VERIFIED_BY_MANAGER"
                  ? "bg-violet-600 text-white"
                  : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {currentStatus === "APPROVED" || currentStatus === "VERIFIED_BY_MANAGER" ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                "2"
              )}
            </div>
            <div className="text-xs">
              <span className="font-semibold block">2. Manager Cash Count</span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {existing?.managerVerifiedAt
                  ? `Verified ${formatDateTime(existing.managerVerifiedAt)}`
                  : currentStatus === "SUBMITTED_TO_MANAGER"
                  ? "Pending Manager Count"
                  : "Awaiting your submission"}
              </span>
            </div>
          </div>

          {/* Step 3 */}
          <div
            className={`p-3.5 rounded-lg border flex items-center gap-3 transition ${
              currentStatus === "APPROVED"
                ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200"
                : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-md flex items-center justify-center font-mono font-semibold text-xs ${
                currentStatus === "APPROVED"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {currentStatus === "APPROVED" ? <ShieldCheck className="w-4 h-4" /> : "3"}
            </div>
            <div className="text-xs">
              <span className="font-semibold block">3. Admin Final Confirmation</span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {existing?.adminConfirmedAt
                  ? `Confirmed ${formatDateTime(existing.adminConfirmedAt)}`
                  : "Final approval & Udhari lock"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Today's Delivery Summary & Handover Form ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/60">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Banknote className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Closing for {formatDate(selectedDate)}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Verify deliveries, confirm online vs. customer udhari collections, and hand over cash to manager.
            </p>
          </div>

          {/* Outstanding Udhari Pill */}
          <div className="px-3 py-1.5 bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 rounded-md text-xs font-medium text-violet-800 dark:text-violet-200 flex items-center gap-2">
            <Receipt className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>Advance / Udhari Balance:</span>
            <span className="font-mono font-semibold text-violet-900 dark:text-violet-100 tabular-nums">
              {formatCurrency(todayData.currentAdvanceBalance)}
            </span>
          </div>
        </div>

        {/* Banners */}
        {errorMsg && (
          <div className="m-4 p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-md text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="m-4 p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-md text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {successMsg}
          </div>
        )}

        {/* 4 Summary Cards */}
        <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3.5 border-b border-slate-200 dark:border-slate-800">
          <div
            className="p-3.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#2563EB", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Cylinders Delivered</p>
            <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {todayData.totalDelivered}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Pending: <span className="font-semibold text-slate-800 dark:text-slate-200">{todayData.pendingQty}</span> | Empties:{" "}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">{todayData.returnedQty}</span>
            </p>
          </div>

          <div
            className="p-3.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#7C3AED", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-violet-600 dark:text-violet-400">Online (UPI / Paybook)</p>
            <p className="text-xl font-mono font-bold text-violet-600 dark:text-violet-400 mt-1 tabular-nums">
              {formatCurrency(liveOnlineAmount)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {Math.abs(liveOnlineAmount - todayData.onlineAmount) > 0.5
                ? `System deliveries: ${formatCurrency(todayData.onlineAmount)}`
                : "Received in agency account"}
            </p>
          </div>

          <div
            className="p-3.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#D97706", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Customer Udhari (Credit)</p>
            <p className="text-xl font-mono font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
              {formatCurrency(liveUdhariAmount)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {livePendingAmount > 0
                ? `Pending payment: ${formatCurrency(livePendingAmount)}`
                : "Booked to customer ledger"}
            </p>
          </div>

          <div
            className="p-3.5 bg-emerald-50/40 dark:bg-emerald-950/20 rounded-lg border border-emerald-200 dark:border-emerald-800/70"
            style={{ borderTopColor: "#10B981", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Expected Cash Handover</p>
            <p className="text-xl font-mono font-bold text-emerald-700 dark:text-emerald-300 mt-1 tabular-nums">
              {formatCurrency(liveExpectedCash)}
            </p>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
              {liveExpectedCash < 0
                ? "Online overpayments exceed cash orders"
                : "Cash collected to hand to manager"}
            </p>
          </div>
        </div>

        {/* Pending Deliveries & Payments Alert */}
        {(todayData.pendingQty > 0 ||
          (todayData.pendingAmount || 0) > 0 ||
          (todayData.pendingDetails && todayData.pendingDetails.length > 0)) && (
          <div className="px-4 pt-4">
            <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  Pending Deliveries &amp; Pending Payments Today
                </span>
                <div className="flex items-center gap-3 text-amber-800 dark:text-amber-300 font-mono font-semibold tabular-nums">
                  <span>Pending Qty: <b>{todayData.pendingQty}</b></span>
                  {(todayData.pendingAmount || 0) > 0 && (
                    <span>Pending Payment: <b>{formatCurrency(todayData.pendingAmount || 0)}</b></span>
                  )}
                </div>
              </div>
              {todayData.pendingDetails && todayData.pendingDetails.length > 0 && (
                <div className="divide-y divide-amber-200/60 dark:divide-amber-900/50 bg-white dark:bg-[#0F172A] rounded-md border border-amber-200 dark:border-amber-800/70">
                  {todayData.pendingDetails.map((pd) => (
                    <div key={pd.deliveryId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">{pd.customerName}</span>
                        <span className="text-slate-500 dark:text-slate-400 ml-1.5">· {pd.productName} ({pd.paymentMode})</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono font-semibold tabular-nums">
                        {pd.pendingQty > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                            {pd.pendingQty} cyl pending
                          </span>
                        )}
                        {pd.pendingAmount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300">
                            Due: {formatCurrency(pd.pendingAmount)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Read-only view when locked */}
        {isLocked && (
          <div className="px-4 pt-4">
            <OnlinePaymentBreakdownCard
              items={onlineBreakdown}
              totalOnlineAmount={liveOnlineAmount}
              title="Verified Payment Methods Breakdown"
            />
          </div>
        )}

        {/* Cylinder Breakdown Table */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
            Cylinder Sales Breakdown — {formatDate(selectedDate)}
          </h4>
          {/* Mobile Vertical Breakdown (< 768px) */}
          <div className="block md:hidden space-y-2">
            {todayData.products.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No deliveries recorded for this date
              </div>
            ) : (
              todayData.products.map((p, idx) => (
                <div
                  key={`mob-prod-${p.productId}_${p.baseRate}_${p.modeKey || idx}`}
                  className="flex items-start justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">{p.productName}</p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {p.soldQty} cyl × {formatCurrency(p.baseRate)}
                    </p>
                    <PaymentModeBadge
                      paymentMode={p.paymentMode}
                      modeKey={p.modeKey}
                      cashAmt={p.cashAmt}
                      onlineAmt={p.onlineAmt}
                      creditAmt={p.creditAmt}
                    />
                  </div>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white shrink-0 tabular-nums">
                    {formatCurrency(p.totalAmt)}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="px-4 py-2.5">Cylinder Type</th>
                  <th className="px-4 py-2.5">Payment Mode</th>
                  <th className="px-4 py-2.5 text-center">Qty Sold</th>
                  <th className="px-4 py-2.5 text-right">Rate</th>
                  <th className="px-4 py-2.5 text-right">Total Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {todayData.products.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                      No deliveries recorded for this date
                    </td>
                  </tr>
                ) : (
                  todayData.products.map((p, idx) => (
                    <tr key={`${p.productId}_${p.baseRate}_${p.modeKey || idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{p.productName}</td>
                      <td className="px-4 py-2.5">
                        <PaymentModeBadge
                          paymentMode={p.paymentMode}
                          modeKey={p.modeKey}
                          cashAmt={p.cashAmt}
                          onlineAmt={p.onlineAmt}
                          creditAmt={p.creditAmt}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                        {p.soldQty}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatCurrency(p.baseRate)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(p.totalAmt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Closing Submission Form ── */}
        <form onSubmit={handleSubmit} className="p-4 space-y-5 bg-white dark:bg-[#0F172A]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left: Cash input & shortage notice */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Actual Physical Cash Handed Over to Manager (₹) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 font-semibold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={isLocked || isPending}
                    value={actualCashGiven}
                    onChange={(e) => setActualCashGiven(e.target.value)}
                    placeholder="0"
                    className="w-full pl-8 pr-4 py-2 border border-blue-300 dark:border-blue-700 rounded-md text-base font-mono font-bold text-slate-900 dark:text-white bg-blue-50/30 dark:bg-blue-950/30 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-200 dark:disabled:border-slate-700 tabular-nums"
                  />
                </div>
              </div>

              {/* Real-time Shortage / Balanced Notice */}
              {actualCashGiven !== "" && (
                <div>
                  {shortage > 0 ? (
                    <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-900 dark:text-amber-200 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>Cash Shortage Detected: -{formatCurrency(shortage)}</span>
                      </div>
                      <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                        Because your handed-over cash is short by{" "}
                        <strong>{formatCurrency(shortage)}</strong>, this amount will be added directly into your{" "}
                        <strong>Udhari (Advance account)</strong> upon Manager &amp; Admin verification.
                      </p>
                    </div>
                  ) : excess > 0 ? (
                    <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>
                        Excess Cash: +{formatCurrency(excess)} (Actual cash handed is greater than expected)
                      </span>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-medium">
                        Cash Balanced. Exact amount {formatCurrency(cashNum)} collected.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Editable Credit / Udhari & Pending Payment Inputs */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Customer Credit / Udhari Given (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-600 dark:text-amber-400 font-semibold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={isLocked || isPending}
                    value={udhariAmountInput}
                    onChange={(e) => setUdhariAmountInput(e.target.value)}
                    placeholder="0"
                    className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500 tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Pending Payment Due Later (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-rose-600 dark:text-rose-400 font-semibold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={isLocked || isPending}
                    value={pendingAmountInput}
                    onChange={(e) => setPendingAmountInput(e.target.value)}
                    placeholder="0"
                    className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm font-mono font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500 tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Editable Online / Digital Payment Methods Counter (matches Cash Denominations) */}
            {!isLocked && (
              <div className="md:col-span-2">
                <OnlinePaymentBreakdownCard
                  items={onlineBreakdown}
                  totalOnlineAmount={liveOnlineAmount}
                  title="Online & Digital Payment Methods Counter (PhonePe, GPay, Paytm, Paybook, Others)"
                  editable={!isPending}
                  defaultExpanded={true}
                  onChange={(updatedItems) => {
                    setOnlineBreakdown(updatedItems);
                  }}
                />
              </div>
            )}

            {/* Cash Denominations (Notes & Coins Count) */}
            <div className="md:col-span-2">
              <CashDenominationCounter
                initialDenominations={cashDenominations}
                readOnly={isLocked || isPending}
                defaultExpanded={true}
                onChange={(updatedDenoms, total) => {
                  setCashDenominations(updatedDenoms);
                  setActualCashGiven(total > 0 ? String(total) : "");
                }}
              />
            </div>

            {/* Right: Returned Empties & Notes */}
            <div className="space-y-3 md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Empty Cylinders Returned to Godown
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={isLocked || isPending}
                  value={returnedQty}
                  onChange={(e) => setReturnedQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Notes / Explanation for Manager
                </label>
                <textarea
                  disabled={isLocked || isPending}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Reason for any shortage, pending payments from customer, etc."
                  rows={2}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Submit Action */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isLocked ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
                  <ShieldCheck className="w-4 h-4" />
                  This daily closing has been verified by the Manager and is locked.
                </span>
              ) : currentStatus === "SUBMITTED_TO_MANAGER" ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
                  <Clock className="w-4 h-4" />
                  Submitted to Manager. You can update your submission before the manager verifies it.
                </span>
              ) : (
                <span>Please ensure all cash collected is handed over to the manager before submitting.</span>
              )}
            </div>

            {!isLocked && (
              <button
                type="submit"
                disabled={isPending || todayData.products.length === 0}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isPending
                  ? "Submitting to Manager..."
                  : currentStatus === "SUBMITTED_TO_MANAGER"
                  ? "Update Closing Submission"
                  : "Submit Daily Closing to Manager"}
              </button>
            )}
          </div>
        </form>
      </div>

      {/* ── Closing History Table ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Your Past Daily Closing Records
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Audit history of your daily submissions, cash reconciliations, and shortage bookings.
          </p>
        </div>

        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {closings.length === 0 ? (
            <div className="px-5 py-12 text-center text-slate-500 dark:text-slate-400 text-xs">
              <ClipboardCheck className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              No past closing records found
            </div>
          ) : (
            closings.map((c) => (
              <div key={`mob-cls-${c.id}`} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono font-semibold text-slate-900 dark:text-white text-sm tabular-nums">
                      {formatDate(c.date)}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {c.totalDelivered} delivered
                    </p>
                  </div>
                  {c.status === "APPROVED" || c.submissionStatus === "APPROVED" ? (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      ✓ Confirmed by Admin
                    </span>
                  ) : c.submissionStatus === "VERIFIED_BY_MANAGER" || c.cashVerified ? (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                      Verified by Manager
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      Submitted to Manager
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-900/70 p-2.5 rounded-md border border-slate-200 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Cash Given</p>
                    <p className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {formatCurrency(c.actualCashGiven)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Online</p>
                    <p className="font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                      {formatCurrency(c.onlineAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Udhari</p>
                    <p className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrency(c.udhariAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Shortage / Excess</p>
                    {c.shortageAmount > 0 ? (
                      <p className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                        -{formatCurrency(c.shortageAmount)} (Udhari)
                      </p>
                    ) : c.excessAmount > 0 ? (
                      <p className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{formatCurrency(c.excessAmount)}
                      </p>
                    ) : (
                      <p className="font-mono text-slate-500 dark:text-slate-400">Balanced</p>
                    )}
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setDetailClosing(c)}
                    className="text-xs text-blue-700 dark:text-blue-300 font-semibold bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded-md cursor-pointer"
                  >
                    View Breakdown
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5 text-center">Delivered</th>
                <th className="px-4 py-2.5 text-right">Online</th>
                <th className="px-4 py-2.5 text-right">Customer Udhari</th>
                <th className="px-4 py-2.5 text-right text-blue-600 dark:text-blue-400">Cash Given</th>
                <th className="px-4 py-2.5 text-right">Shortage / Excess</th>
                <th className="px-4 py-2.5 text-center">Workflow Status</th>
                <th className="px-4 py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {closings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400">
                    <ClipboardCheck className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    No past closing records found
                  </td>
                </tr>
              ) : (
                closings.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatDate(c.date)}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {c.totalDelivered}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                      {formatCurrency(c.onlineAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatCurrency(c.udhariAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {formatCurrency(c.actualCashGiven)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {c.shortageAmount > 0 ? (
                        <div>
                          <span className="text-rose-600 dark:text-rose-400">-{formatCurrency(c.shortageAmount)}</span>
                          <span className="block text-[10px] font-sans text-amber-600 dark:text-amber-400 font-medium">
                            Added to Udhari
                          </span>
                        </div>
                      ) : c.excessAmount > 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400">+{formatCurrency(c.excessAmount)}</span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400 font-normal">Balanced</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {c.status === "APPROVED" || c.submissionStatus === "APPROVED" ? (
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          ✓ Confirmed by Admin
                        </span>
                      ) : c.submissionStatus === "VERIFIED_BY_MANAGER" || c.cashVerified ? (
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                          Verified by Manager
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          Submitted to Manager
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDetailClosing(c)}
                        className="text-xs text-blue-700 dark:text-blue-300 font-semibold bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded-md transition cursor-pointer"
                      >
                        View Breakdown
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Details Modal */}
      {detailClosing && (
        <Modal
          isOpen={!!detailClosing}
          onClose={() => setDetailClosing(null)}
          title={`Closing Details — ${formatDate(detailClosing.date)}`}
          size="lg"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-900/70 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Delivered</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {detailClosing.totalDelivered}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Online Payment</span>
                <span className="font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                  {formatCurrency(detailClosing.onlineAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Customer Credit</span>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {formatCurrency(detailClosing.udhariAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Actual Cash Handed</span>
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                  {formatCurrency(detailClosing.actualCashGiven)}
                </span>
              </div>
            </div>

            {detailClosing.shortageAmount > 0 && (
              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Shortage of {formatCurrency(detailClosing.shortageAmount)}:</span>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300/90 mt-0.5">
                    This cash shortage was recorded and added directly to your Udhari (Advance) account.
                  </p>
                </div>
              </div>
            )}

            <DailyClosingEmployeePanel
              employee={{
                deliveryBoyId: "",
                deliveryBoyName: "Your Delivery Breakdown",
                cylinderBreakdown: detailClosing.cylinderBreakdown || [],
                totalDelivered: detailClosing.totalDelivered,
                pendingQty: detailClosing.pendingQty,
                pendingAmount: detailClosing.pendingAmount || 0,
                pendingDetails: detailClosing.pendingDetails || [],
                returnedQty: detailClosing.returnedQty,
                udhariAmount: detailClosing.udhariAmount,
                cashCollected: detailClosing.cashCollected,
                onlineAmount: detailClosing.onlineAmount,
                onlineBreakdown: detailClosing.onlineBreakdown || [],
                kmBasedExtra: detailClosing.kmBasedExtra,
                expectedTotal: detailClosing.expectedTotal,
                actualCashGiven: detailClosing.actualCashGiven,
                cashDenominations: detailClosing.cashDenominations || [],
                notes: detailClosing.notes || "",
                submissionStatus: detailClosing.submissionStatus,
                submittedAt: detailClosing.submittedAt,
                managerVerifiedAt: detailClosing.managerVerifiedAt,
                adminConfirmedAt: detailClosing.adminConfirmedAt,
              }}
              onChange={() => {}}
              readOnly={true}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
