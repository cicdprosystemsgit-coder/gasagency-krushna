"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, User, DollarSign, AlertCircle, FileText, CheckCircle } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { CashDenominationCounter, CashDenominationItem } from "./CashDenominationCounter";
import { OnlinePaymentBreakdownCard } from "./OnlinePaymentBreakdownCard";
import { PaymentModeBadge } from "./PaymentModeBadge";
import type { OnlinePaymentBreakdownItem, PendingDeliveryDetailItem } from "@/lib/daily-closing-helpers";

export interface CylinderBreakdownItem {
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
}

export interface EmployeeClosingData {
  deliveryBoyId: string;
  deliveryBoyName: string;
  cylinderBreakdown: CylinderBreakdownItem[];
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
  notes: string;
  submissionStatus?: string;
  submittedAt?: string | null;
  managerVerifiedAt?: string | null;
  adminConfirmedAt?: string | null;
  shortageAddedToUdhari?: boolean;
  tripsSummary?: {
    tripCount: number;
    totalLoaded: number;
    totalUnsoldReturned: number;
    totalEmptyReturned: number;
    totalDamaged: number;
    allTripsReturned: boolean;
    verifiedClosingCount: number;
    totalClosingCount: number;
    trips: Array<{
      id: string;
      tripNumber: number;
      tripStatus: string;
      vehicleNo: string;
      loaded: number;
      unsoldReturned: number;
      emptyReturned: number;
      damaged: number;
      closingStatus: string;
      closingId: string | null;
    }>;
  };
}

interface DailyClosingEmployeePanelProps {
  employee: EmployeeClosingData;
  onChange: (updated: EmployeeClosingData) => void;
  readOnly?: boolean;
}

export function DailyClosingEmployeePanel({
  employee,
  onChange,
  readOnly = false,
}: DailyClosingEmployeePanelProps) {
  const [isOpen, setIsOpen] = useState(true);

  // Recalculates expected totals and kmBasedExtra based on the current rates
  const handleKmRateChange = (rowIndex: number, val: string) => {
    const numVal = parseFloat(val) || 0;
    const updatedBreakdown = employee.cylinderBreakdown.map((item, idx) => {
      if (idx === rowIndex) {
        const kmExtra = Math.max(0, numVal - item.baseRate) * item.soldQty;
        const totalAmt = numVal * item.soldQty;
        return {
          ...item,
          kmRate: numVal,
          kmExtra,
          totalAmt,
        };
      }
      return item;
    });

    const kmBasedExtra = updatedBreakdown.reduce((sum, item) => sum + item.kmExtra, 0);
    // Expected total is the sum of all cylinder sales totals
    const expectedTotal = updatedBreakdown.reduce((sum, item) => sum + item.totalAmt, 0);

    onChange({
      ...employee,
      cylinderBreakdown: updatedBreakdown,
      kmBasedExtra,
      expectedTotal,
    });
  };

  // Recalculates expected totals and totalDelivered when quantity sold is edited
  const handleSoldQtyChange = (rowIndex: number, val: string) => {
    const numQty = parseInt(val) || 0;
    const updatedBreakdown = employee.cylinderBreakdown.map((item, idx) => {
      if (idx === rowIndex) {
        const effectiveRate = item.kmRate && item.kmRate > 0 ? item.kmRate : item.baseRate;
        const kmExtra = Math.max(0, effectiveRate - item.baseRate) * numQty;
        const totalAmt = effectiveRate * numQty;
        return {
          ...item,
          soldQty: numQty,
          kmExtra,
          totalAmt,
        };
      }
      return item;
    });

    const kmBasedExtra = updatedBreakdown.reduce((sum, item) => sum + item.kmExtra, 0);
    const expectedTotal = updatedBreakdown.reduce((sum, item) => sum + item.totalAmt, 0);
    const totalDelivered = updatedBreakdown.reduce((sum, item) => sum + item.soldQty, 0);

    onChange({
      ...employee,
      cylinderBreakdown: updatedBreakdown,
      totalDelivered,
      kmBasedExtra,
      expectedTotal,
    });
  };

  const handleFieldChange = (field: keyof EmployeeClosingData, val: any) => {
    if (field === "onlineAmount") {
      const nextOnline = Number(val) || 0;
      const nextCash = Math.max(0, employee.expectedTotal - nextOnline - employee.udhariAmount);
      onChange({
        ...employee,
        onlineAmount: nextOnline,
        cashCollected: nextCash,
      });
      return;
    }
    if (field === "udhariAmount") {
      const nextUdhari = Number(val) || 0;
      const nextCash = Math.max(0, employee.expectedTotal - employee.onlineAmount - nextUdhari);
      onChange({
        ...employee,
        udhariAmount: nextUdhari,
        cashCollected: nextCash,
      });
      return;
    }
    onChange({
      ...employee,
      [field]: val,
    });
  };

  // Financial reconciliation calculations
  const expectedCash = employee.expectedTotal - employee.onlineAmount - employee.udhariAmount;
  const discrepancy = employee.actualCashGiven - expectedCash;
  const isShortage = discrepancy < 0;
  const isExcess = discrepancy > 0;

  return (
    <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden mb-4 transition-colors">
      {/* Header */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between px-4 py-3.5 bg-slate-50 dark:bg-slate-900/70 cursor-pointer select-none border-b border-slate-200 dark:border-slate-800"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 rounded-md">
            <User className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">{employee.deliveryBoyName}</h3>
              {employee.submissionStatus === "SUBMITTED_TO_MANAGER" && (
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  Submitted by Delivery Boy
                </span>
              )}
              {employee.submissionStatus === "VERIFIED_BY_MANAGER" && (
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                  Verified by Manager
                </span>
              )}
              {employee.submissionStatus === "APPROVED" && (
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  Confirmed by Admin
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Delivered: {employee.totalDelivered} | Cash: {formatCurrency(employee.cashCollected)} | Online: {formatCurrency(employee.onlineAmount)} | Udhari: {formatCurrency(employee.udhariAmount)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Expected Cash</p>
            <p className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(expectedCash)}
            </p>
          </div>

          <div className="text-right">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Status</p>
            {discrepancy === 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded">
                Balanced
              </span>
            ) : isShortage ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded tabular-nums">
                Short: {formatCurrency(Math.abs(discrepancy))}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded tabular-nums">
                Excess: {formatCurrency(discrepancy)}
              </span>
            )}
          </div>

          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          )}
        </div>
      </div>

      {/* Content */}
      {isOpen && (
        <div className="p-4 space-y-4">
          {/* Cylinder breakdown table */}
          <div>
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
              Cylinder Sales Breakdown
            </h4>
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {employee.cylinderBreakdown.length === 0 ? (
                <div className="px-4 py-6 text-center text-slate-500 dark:text-slate-400 text-xs">
                  No sales recorded for this date
                </div>
              ) : (
                employee.cylinderBreakdown.map((item, idx) => (
                  <div key={`mob-dcep-${item.productId}_${item.baseRate}_${item.modeKey || idx}`} className="p-3 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-900 dark:text-white">{item.productName}</p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          Base Rate: {formatCurrency(item.baseRate)}
                        </p>
                        <PaymentModeBadge
                          paymentMode={item.paymentMode}
                          modeKey={item.modeKey}
                          cashAmt={item.cashAmt}
                          onlineAmt={item.onlineAmt}
                          creditAmt={item.creditAmt}
                        />
                      </div>
                      <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(item.totalAmt)}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">Qty Sold</p>
                        {readOnly ? (
                          <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                            {item.soldQty}
                          </span>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            value={item.soldQty}
                            onChange={(e) => handleSoldQtyChange(idx, e.target.value)}
                            className="w-full text-center px-1.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 tabular-nums"
                          />
                        )}
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">Km Rate (₹)</p>
                        {readOnly ? (
                          <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                            {formatCurrency(item.kmRate)}
                          </span>
                        ) : (
                          <input
                            type="number"
                            min={item.baseRate}
                            step="0.01"
                            value={item.kmRate || ""}
                            onChange={(e) => handleKmRateChange(idx, e.target.value)}
                            className="w-full text-right px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-md font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 tabular-nums"
                          />
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">Km Extra</p>
                        <span className="font-mono text-amber-600 dark:text-amber-400 font-medium tabular-nums">
                          {item.kmExtra > 0 ? `+${formatCurrency(item.kmExtra)}` : "—"}
                        </span>
                      </div>
                    </div>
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
                    <th className="px-4 py-2.5 text-center w-24">Qty Sold</th>
                    <th className="px-4 py-2.5 text-right w-28">Base Rate (₹)</th>
                    <th className="px-4 py-2.5 text-right w-36">Km-based Rate (₹)</th>
                    <th className="px-4 py-2.5 text-right w-28">Km Extra (₹)</th>
                    <th className="px-4 py-2.5 text-right w-32">Total Value (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {employee.cylinderBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        No sales recorded for this date
                      </td>
                    </tr>
                  ) : (
                    employee.cylinderBreakdown.map((item, idx) => (
                      <tr key={`${item.productId}_${item.baseRate}_${item.modeKey || idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                          {item.productName}
                          <span className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            Rate: {formatCurrency(item.baseRate)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <PaymentModeBadge
                            paymentMode={item.paymentMode}
                            modeKey={item.modeKey}
                            cashAmt={item.cashAmt}
                            onlineAmt={item.onlineAmt}
                            creditAmt={item.creditAmt}
                          />
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {readOnly ? (
                            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                              {item.soldQty}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              value={item.soldQty}
                              onChange={(e) => handleSoldQtyChange(idx, e.target.value)}
                              className="w-16 text-center px-1.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 tabular-nums"
                            />
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatCurrency(item.baseRate)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {readOnly ? (
                            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                              {formatCurrency(item.kmRate)}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min={item.baseRate}
                              step="0.01"
                              value={item.kmRate || ""}
                              onChange={(e) => handleKmRateChange(idx, e.target.value)}
                              className="w-24 text-right px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 tabular-nums"
                            />
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-amber-600 dark:text-amber-400 font-medium tabular-nums">
                          {item.kmExtra > 0 ? `+${formatCurrency(item.kmExtra)}` : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatCurrency(item.totalAmt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {employee.cylinderBreakdown.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-slate-900/70 font-semibold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800">
                      <td className="px-4 py-2.5">Total Sales Value</td>
                      <td />
                      <td className="px-4 py-2.5 text-center font-mono font-bold tabular-nums">
                        {employee.cylinderBreakdown.reduce((sum, i) => sum + i.soldQty, 0)}
                      </td>
                      <td colSpan={2} />
                      <td className="px-4 py-2.5 text-right font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                        {employee.kmBasedExtra > 0 ? `+${formatCurrency(employee.kmBasedExtra)}` : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {formatCurrency(employee.expectedTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Reconciliation fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Cash Collected (Expected)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.cashCollected}
                  onChange={(e) => handleFieldChange("cashCollected", parseFloat(e.target.value) || 0)}
                  className="w-full pl-7 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Online Payment (Total)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.onlineAmount}
                  onChange={(e) => handleFieldChange("onlineAmount", parseFloat(e.target.value) || 0)}
                  className="w-full pl-7 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Udhari / Credit Given
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.udhariAmount}
                  onChange={(e) => handleFieldChange("udhariAmount", parseFloat(e.target.value) || 0)}
                  className="w-full pl-7 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-amber-600 dark:text-amber-400 mb-1">
                Pending Payment Due
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-500 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.pendingAmount ?? 0}
                  onChange={(e) => handleFieldChange("pendingAmount", parseFloat(e.target.value) || 0)}
                  className="w-full pl-7 pr-3 py-1.5 border border-amber-200 dark:border-amber-800/70 bg-amber-50/30 dark:bg-amber-950/20 rounded-md text-xs font-mono font-semibold text-amber-800 dark:text-amber-300 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-200 dark:disabled:border-slate-700 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-blue-600 dark:text-blue-400 mb-1">
                Actual Physical Cash Received
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-600 dark:text-blue-400 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.actualCashGiven || ""}
                  onChange={(e) => handleFieldChange("actualCashGiven", parseFloat(e.target.value) || 0)}
                  placeholder="0"
                  className="w-full pl-7 pr-3 py-1.5 border border-blue-300 dark:border-blue-700 bg-blue-50/20 dark:bg-blue-950/20 rounded-md text-xs font-mono font-bold text-blue-700 dark:text-blue-300 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-200 dark:disabled:border-slate-700 tabular-nums"
                />
              </div>
            </div>

            {isShortage && (
              <div className="md:col-span-5 p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  <span className="font-semibold">Cash Shortage of {formatCurrency(Math.abs(discrepancy))}:</span>
                  <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300/90">
                    This cash shortage will be added directly into <strong>{employee.deliveryBoyName}</strong>&apos;s Udhari (Advance) account upon Manager &amp; Admin confirmation.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Editable Payment Methods Breakdown (PhonePe, GPay, Paytm, Paybook, Custom Apps) */}
          {(!readOnly || employee.onlineAmount > 0 || (employee.onlineBreakdown && employee.onlineBreakdown.length > 0)) && (
            <OnlinePaymentBreakdownCard
              items={employee.onlineBreakdown}
              totalOnlineAmount={employee.onlineAmount}
              title="Payment Methods Counter (Online / UPI / Paybook)"
              editable={!readOnly}
              defaultExpanded={!readOnly || (employee.onlineBreakdown?.some((i) => i.amount > 0) ?? false)}
              onChange={(updatedItems, newTotalOnline) => {
                const nextCashCollected = Math.max(
                  0,
                  employee.expectedTotal - newTotalOnline - employee.udhariAmount
                );
                onChange({
                  ...employee,
                  onlineBreakdown: updatedItems,
                  onlineAmount: newTotalOnline,
                  cashCollected: nextCashCollected,
                });
              }}
            />
          )}

          {/* Pending Cylinders & Pending Payments Summary */}
          {(employee.pendingQty > 0 ||
            (employee.pendingAmount || 0) > 0 ||
            (employee.pendingDetails && employee.pendingDetails.length > 0)) && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  Pending Deliveries &amp; Pending Payments
                </span>
                <div className="flex items-center gap-3 font-mono font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                  <span>Pending Cylinders: <b>{employee.pendingQty}</b></span>
                  {(employee.pendingAmount || 0) > 0 && (
                    <span>Pending Payment: <b>{formatCurrency(employee.pendingAmount || 0)}</b></span>
                  )}
                </div>
              </div>
              {employee.pendingDetails && employee.pendingDetails.length > 0 && (
                <div className="divide-y divide-amber-200/60 dark:divide-amber-900/50 bg-white dark:bg-[#0F172A] rounded-md border border-amber-200 dark:border-amber-800/70">
                  {employee.pendingDetails.map((pd) => (
                    <div key={pd.deliveryId} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900 dark:text-white">{pd.customerName}</span>
                        <span className="text-slate-500 dark:text-slate-400 ml-1.5">· {pd.productName} ({pd.paymentMode})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono font-semibold tabular-nums">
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
          )}

          {/* Cash Denominations (Notes & Coins Count) */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
            <CashDenominationCounter
              initialDenominations={employee.cashDenominations}
              readOnly={readOnly}
              defaultExpanded={readOnly && (employee.cashDenominations?.some((d) => (d.count || 0) > 0) ?? false)}
              onChange={(updatedDenoms, totalAmount) => {
                onChange({
                  ...employee,
                  cashDenominations: updatedDenoms,
                  actualCashGiven: totalAmount,
                });
              }}
            />
          </div>

          {/* Multi-Trip & Cylinder Return Summary Banner */}
          {employee.tripsSummary && employee.tripsSummary.tripCount > 0 && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <span>Vehicle Trips Today ({employee.tripsSummary.tripCount})</span>
                  {employee.tripsSummary.tripCount > 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold">
                      Multi-Trip
                    </span>
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-semibold tabular-nums">
                  <span className="text-slate-700 dark:text-slate-300">Loaded: <b>{employee.tripsSummary.totalLoaded}</b></span>
                  <span className="text-emerald-600 dark:text-emerald-400">Filled Ret: <b>{employee.tripsSummary.totalUnsoldReturned}</b></span>
                  <span className="text-violet-600 dark:text-violet-400">Empty Ret: <b>{employee.tripsSummary.totalEmptyReturned}</b></span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Closing: <b>{employee.tripsSummary.verifiedClosingCount}/{employee.tripsSummary.totalClosingCount}</b> verified
                  </span>
                </div>
              </div>
              {employee.tripsSummary.trips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {employee.tripsSummary.trips.map((tr) => (
                    <span
                      key={tr.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-[#0F172A] border border-blue-200 dark:border-blue-800 text-[11px] text-slate-700 dark:text-slate-200 font-mono tabular-nums"
                    >
                      <strong className="text-blue-600 dark:text-blue-400">Trip #{tr.tripNumber}</strong>
                      <span>Loaded: <b>{tr.loaded}</b></span>
                      <span>· Filled Ret: <b className="text-emerald-600 dark:text-emerald-400">{tr.unsoldReturned}</b></span>
                      <span>· Empty Ret: <b className="text-violet-600 dark:text-violet-400">{tr.emptyReturned}</b></span>
                      <span className={`font-sans px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        tr.closingStatus === "CONFIRMED"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : tr.closingStatus === "VERIFIED_BY_GODOWN"
                          ? "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      }`}>
                        {tr.closingStatus === "CONFIRMED"
                          ? "Confirmed"
                          : tr.closingStatus === "VERIFIED_BY_GODOWN"
                          ? "Verified"
                          : tr.closingStatus === "SUBMITTED_TO_GODOWN"
                          ? "Submitted"
                          : tr.tripStatus}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Delivery Boy details and notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-3.5">
            <div className="flex gap-4 items-center">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Pending Deliveries</p>
                {readOnly ? (
                  <p className="text-sm font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {employee.pendingQty}
                  </p>
                ) : (
                  <input
                    type="number"
                    min="0"
                    value={employee.pendingQty}
                    onChange={(e) => handleFieldChange("pendingQty", parseInt(e.target.value) || 0)}
                    className="w-20 mt-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 font-semibold text-slate-900 dark:text-white tabular-nums"
                  />
                )}
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Returned Empty Cylinders</p>
                {readOnly ? (
                  <p className="text-sm font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {employee.returnedQty}
                  </p>
                ) : (
                  <input
                    type="number"
                    min="0"
                    value={employee.returnedQty}
                    onChange={(e) => handleFieldChange("returnedQty", parseInt(e.target.value) || 0)}
                    className="w-20 mt-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 font-semibold text-slate-900 dark:text-white tabular-nums"
                  />
                )}
              </div>
            </div>

            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mb-1">
                Notes / Reconciliation Remarks
              </p>
              <textarea
                disabled={readOnly}
                value={employee.notes || ""}
                onChange={(e) => handleFieldChange("notes", e.target.value)}
                placeholder="Discrepancy explanation, km override details, etc."
                rows={1}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 resize-none text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-800/60"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
