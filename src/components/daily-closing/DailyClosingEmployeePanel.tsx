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
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden mb-4 transition hover:shadow-md duration-200">
      {/* Header */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between px-5 py-4 bg-slate-50/50 cursor-pointer select-none border-b border-slate-100"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
            <User className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-800 text-sm">{employee.deliveryBoyName}</h3>
              {employee.submissionStatus === "SUBMITTED_TO_MANAGER" && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
                  Submitted by Delivery Boy
                </span>
              )}
              {employee.submissionStatus === "VERIFIED_BY_MANAGER" && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">
                  Verified by Manager
                </span>
              )}
              {employee.submissionStatus === "APPROVED" && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                  Confirmed by Admin
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Delivered: {employee.totalDelivered} | Cash: {formatCurrency(employee.cashCollected)} | Online: {formatCurrency(employee.onlineAmount)} | Udhari: {formatCurrency(employee.udhariAmount)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Expected Cash</p>
            <p className="text-sm font-black text-slate-700">{formatCurrency(expectedCash)}</p>
          </div>

          <div className="text-right">
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Status</p>
            {discrepancy === 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-green-700 bg-green-50 px-2.5 py-0.5 rounded-full">
                Balanced
              </span>
            ) : isShortage ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full">
                Short: {formatCurrency(Math.abs(discrepancy))}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
                Excess: {formatCurrency(discrepancy)}
              </span>
            )}
          </div>

          {isOpen ? (
            <ChevronUp className="w-5 h-5 text-slate-400" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400" />
          )}
        </div>
      </div>

      {/* Content */}
      {isOpen && (
        <div className="p-5 space-y-5 animate-in fade-in duration-200">
          {/* Cylinder breakdown table */}
          <div>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
              Cylinder Sales Breakdown
            </h4>
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-zinc-800 rounded-xl border border-slate-100 dark:border-zinc-800">
              {employee.cylinderBreakdown.length === 0 ? (
                <div className="px-4 py-6 text-center text-slate-400 text-xs">No sales recorded for this date</div>
              ) : (
                employee.cylinderBreakdown.map((item, idx) => (
                  <div key={`mob-dcep-${item.productId}_${item.baseRate}_${item.modeKey || idx}`} className="p-3 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-700 dark:text-zinc-100">{item.productName}</p>
                        <p className="text-[10px] text-slate-400">Base Rate: {formatCurrency(item.baseRate)}</p>
                        <PaymentModeBadge
                          paymentMode={item.paymentMode}
                          modeKey={item.modeKey}
                          cashAmt={item.cashAmt}
                          onlineAmt={item.onlineAmt}
                          creditAmt={item.creditAmt}
                        />
                      </div>
                      <p className="font-black text-slate-800 dark:text-zinc-100">{formatCurrency(item.totalAmt)}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <div>
                        <p className="text-[10px] text-slate-400 mb-0.5">Qty Sold</p>
                        {readOnly ? (
                          <span className="font-bold text-slate-800 dark:text-zinc-200">{item.soldQty}</span>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            value={item.soldQty}
                            onChange={(e) => handleSoldQtyChange(idx, e.target.value)}
                            className="w-full text-center px-1.5 py-1 border border-slate-200 rounded-lg font-bold text-slate-800 bg-slate-50/30"
                          />
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 mb-0.5">Km Rate (₹)</p>
                        {readOnly ? (
                          <span className="font-bold text-slate-800 dark:text-zinc-200">{formatCurrency(item.kmRate)}</span>
                        ) : (
                          <input
                            type="number"
                            min={item.baseRate}
                            step="0.01"
                            value={item.kmRate || ""}
                            onChange={(e) => handleKmRateChange(idx, e.target.value)}
                            className="w-full text-right px-2 py-1 border border-slate-200 rounded-lg font-bold text-slate-800 bg-slate-50/30"
                          />
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-slate-400 mb-0.5">Km Extra</p>
                        <span className="text-amber-700 font-medium">{item.kmExtra > 0 ? `+${formatCurrency(item.kmExtra)}` : "—"}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-100">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50/50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
                    <th className="px-4 py-2.5">Cylinder Type</th>
                    <th className="px-4 py-2.5">Payment Mode</th>
                    <th className="px-4 py-2.5 text-center w-24">Qty Sold</th>
                    <th className="px-4 py-2.5 text-right w-28">Base Rate (₹)</th>
                    <th className="px-4 py-2.5 text-right w-36">Km-based Rate (₹)</th>
                    <th className="px-4 py-2.5 text-right w-28">Km Extra (₹)</th>
                    <th className="px-4 py-2.5 text-right w-32">Total Value (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employee.cylinderBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                        No sales recorded for this date
                      </td>
                    </tr>
                  ) : (
                    employee.cylinderBreakdown.map((item, idx) => (
                      <tr key={`${item.productId}_${item.baseRate}_${item.modeKey || idx}`} className="hover:bg-slate-50/20">
                        <td className="px-4 py-3 font-semibold text-slate-700">
                          {item.productName}
                          <span className="block text-[10px] text-slate-400 font-medium">Rate: {formatCurrency(item.baseRate)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <PaymentModeBadge
                            paymentMode={item.paymentMode}
                            modeKey={item.modeKey}
                            cashAmt={item.cashAmt}
                            onlineAmt={item.onlineAmt}
                            creditAmt={item.creditAmt}
                          />
                        </td>
                        <td className="px-4 py-3 text-center">
                          {readOnly ? (
                            <span className="font-bold text-slate-800">{item.soldQty}</span>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              value={item.soldQty}
                              onChange={(e) => handleSoldQtyChange(idx, e.target.value)}
                              className="w-16 text-center px-1.5 py-1 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-bold text-slate-800 bg-slate-50/30"
                            />
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-500">{formatCurrency(item.baseRate)}</td>
                        <td className="px-4 py-3 text-right">
                          {readOnly ? (
                            <span className="font-bold text-slate-800">{formatCurrency(item.kmRate)}</span>
                          ) : (
                            <input
                              type="number"
                              min={item.baseRate}
                              step="0.01"
                              value={item.kmRate || ""}
                              onChange={(e) => handleKmRateChange(idx, e.target.value)}
                              className="w-24 text-right px-2.5 py-1 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-bold text-slate-800 bg-slate-50/30"
                            />
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-amber-700 font-medium">
                          {item.kmExtra > 0 ? `+${formatCurrency(item.kmExtra)}` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-black text-slate-800">
                          {formatCurrency(item.totalAmt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {employee.cylinderBreakdown.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50/30 font-bold text-slate-800 border-t border-slate-100">
                      <td className="px-4 py-2.5">Total Sales Value</td>
                      <td />
                      <td className="px-4 py-2.5 text-center font-black">
                        {employee.cylinderBreakdown.reduce((sum, i) => sum + i.soldQty, 0)}
                      </td>
                      <td colSpan={2} />
                      <td className="px-4 py-2.5 text-right text-amber-700">
                        {employee.kmBasedExtra > 0 ? `+${formatCurrency(employee.kmBasedExtra)}` : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-black text-blue-700">
                        {formatCurrency(employee.expectedTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Reconciliation fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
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
                  className="w-full pl-7 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold text-slate-700 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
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
                  className="w-full pl-7 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold text-slate-700 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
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
                  className="w-full pl-7 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold text-slate-700 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-amber-600 uppercase tracking-wider mb-1.5">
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
                  className="w-full pl-7 pr-3 py-2 border border-amber-200 bg-amber-50/20 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-bold text-amber-800 disabled:bg-slate-50 disabled:text-slate-500 disabled:border-slate-200"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 text-blue-700">
                Actual Physical Cash Received
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-600 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.actualCashGiven || ""}
                  onChange={(e) => handleFieldChange("actualCashGiven", parseFloat(e.target.value) || 0)}
                  placeholder="0"
                  className="w-full pl-7 pr-3 py-2 border border-blue-200 bg-blue-50/10 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-black text-blue-700 disabled:bg-slate-50 disabled:text-slate-500 disabled:border-slate-200"
                />
              </div>
            </div>

            {isShortage && (
              <div className="md:col-span-5 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900">
                  <span className="font-bold">Cash Shortage of {formatCurrency(Math.abs(discrepancy))}:</span>
                  <p className="mt-0.5 text-[11px] text-amber-700">
                    This cash shortage will be added directly into <strong>{employee.deliveryBoyName}</strong>'s Udhari (Advance) account upon Manager & Admin confirmation.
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
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900">
                  Pending Deliveries &amp; Pending Payments
                </span>
                <div className="flex items-center gap-3 font-semibold text-amber-800">
                  <span>Pending Cylinders: <b>{employee.pendingQty}</b></span>
                  {(employee.pendingAmount || 0) > 0 && (
                    <span>Pending Payment: <b>{formatCurrency(employee.pendingAmount || 0)}</b></span>
                  )}
                </div>
              </div>
              {employee.pendingDetails && employee.pendingDetails.length > 0 && (
                <div className="divide-y divide-amber-200/50 bg-white/80 rounded-lg border border-amber-100">
                  {employee.pendingDetails.map((pd) => (
                    <div key={pd.deliveryId} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-bold text-slate-800">{pd.customerName}</span>
                        <span className="text-slate-500 ml-1.5">· {pd.productName} ({pd.paymentMode})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-semibold">
                        {pd.pendingQty > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                            {pd.pendingQty} cyl pending
                          </span>
                        )}
                        {pd.pendingAmount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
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
          <div className="border-t border-slate-100 pt-3">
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
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-indigo-900 flex items-center gap-1.5">
                  <span>Vehicle Trips Today ({employee.tripsSummary.tripCount})</span>
                  {employee.tripsSummary.tripCount > 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">
                      Multi-Trip
                    </span>
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="text-slate-700">Loaded: <b>{employee.tripsSummary.totalLoaded}</b></span>
                  <span className="text-emerald-700">Filled Ret: <b>{employee.tripsSummary.totalUnsoldReturned}</b></span>
                  <span className="text-purple-700">Empty Ret: <b>{employee.tripsSummary.totalEmptyReturned}</b></span>
                  <span className="text-slate-600">
                    Closing: <b>{employee.tripsSummary.verifiedClosingCount}/{employee.tripsSummary.totalClosingCount}</b> verified
                  </span>
                </div>
              </div>
              {employee.tripsSummary.trips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {employee.tripsSummary.trips.map((tr) => (
                    <span
                      key={tr.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200/80 text-[11px] text-slate-700"
                    >
                      <strong className="text-indigo-700">Trip #{tr.tripNumber}</strong>
                      <span>Loaded: <b>{tr.loaded}</b></span>
                      <span>· Filled Ret: <b className="text-emerald-700">{tr.unsoldReturned}</b></span>
                      <span>· Empty Ret: <b className="text-purple-700">{tr.emptyReturned}</b></span>
                      <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                        tr.closingStatus === "CONFIRMED"
                          ? "bg-emerald-100 text-emerald-700"
                          : tr.closingStatus === "VERIFIED_BY_GODOWN"
                          ? "bg-purple-100 text-purple-700"
                          : "bg-slate-100 text-slate-600"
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
            <div className="flex gap-4 items-center">
              <div>
                <p className="text-[10px] text-slate-400 font-bold uppercase">Pending Deliveries</p>
                {readOnly ? (
                  <p className="text-sm font-bold text-slate-800">{employee.pendingQty}</p>
                ) : (
                  <input
                    type="number"
                    min="0"
                    value={employee.pendingQty}
                    onChange={(e) => handleFieldChange("pendingQty", parseInt(e.target.value) || 0)}
                    className="w-20 mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 font-semibold text-slate-700"
                  />
                )}
              </div>
              <div>
                <p className="text-[10px] text-slate-400 font-bold uppercase">Returned Empty Cylinders</p>
                {readOnly ? (
                  <p className="text-sm font-bold text-slate-800">{employee.returnedQty}</p>
                ) : (
                  <input
                    type="number"
                    min="0"
                    value={employee.returnedQty}
                    onChange={(e) => handleFieldChange("returnedQty", parseInt(e.target.value) || 0)}
                    className="w-20 mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 font-semibold text-slate-700"
                  />
                )}
              </div>
            </div>

            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">Notes / Reconciliation Remarks</p>
              <textarea
                disabled={readOnly}
                value={employee.notes || ""}
                onChange={(e) => handleFieldChange("notes", e.target.value)}
                placeholder="Discrepancy explanation, km override details, etc."
                rows={1}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none font-medium text-slate-600 disabled:bg-slate-50"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
