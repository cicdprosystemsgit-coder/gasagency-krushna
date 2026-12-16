"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, User, DollarSign, AlertCircle, FileText, CheckCircle, Receipt } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { OnlinePaymentBreakdownCard } from "./OnlinePaymentBreakdownCard";
import type { OnlinePaymentBreakdownItem } from "@/lib/daily-closing-helpers";

export interface OfficeTransactionItem {
  type: string;
  description: string | null;
  qty: number;
  unitRate: number;
  amount: number;
  paymentMode: string;
}

export interface OfficeEmployeeClosingData {
  deliveryBoyId: string;
  deliveryBoyName: string;
  cylinderBreakdown?: any[];
  totalDelivered: number;
  pendingQty: number;
  pendingAmount?: number;
  pendingDetails?: any[] | null;
  returnedQty: number;
  udhariAmount: number;
  cashCollected: number;
  onlineAmount: number;
  onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
  kmBasedExtra: number;
  expectedTotal: number;
  actualCashGiven: number;
  notes: string;
  isOfficeSale: boolean;
  officeTransactionItems: OfficeTransactionItem[];
}

interface OfficeSalesPanelProps {
  employee: OfficeEmployeeClosingData;
  onChange: (updated: OfficeEmployeeClosingData) => void;
  readOnly?: boolean;
}

export function OfficeSalesPanel({
  employee,
  onChange,
  readOnly = false,
}: OfficeSalesPanelProps) {
  const [isOpen, setIsOpen] = useState(true);

  const handleFieldChange = (field: keyof OfficeEmployeeClosingData, val: any) => {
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

  const expectedCash = employee.expectedTotal - employee.onlineAmount - employee.udhariAmount;
  const discrepancy = employee.actualCashGiven - expectedCash;
  const isShortage = discrepancy < 0;
  const isExcess = discrepancy > 0;

  const getPaymentModeDisplay = (mode: string) => {
    if (mode === "CASH") return "Cash";
    if (mode === "ONLINE") return "Online";
    if (mode === "CREDIT") return "Credit";
    return mode;
  };

  return (
    <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden mb-4 transition-colors">
      {/* Header */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between px-4 py-3.5 bg-slate-50 dark:bg-slate-900/70 cursor-pointer select-none border-b border-slate-200 dark:border-slate-800"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 rounded-md">
            <User className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
              {employee.deliveryBoyName} (Office Sales)
            </h3>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Items Sold: {employee.totalDelivered} | Cash: {formatCurrency(employee.cashCollected)} | Udhari: {formatCurrency(employee.udhariAmount)}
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
          {/* Office Transactions Table */}
          <div>
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
              Office Counter Sales Breakdown
            </h4>
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {employee.officeTransactionItems.length === 0 ? (
                <div className="px-4 py-6 text-center text-slate-500 dark:text-slate-400 text-xs">
                  No transactions recorded for this date
                </div>
              ) : (
                <>
                  {employee.officeTransactionItems.map((item, index) => (
                    <div key={`mob-osp-${index}`} className="p-3 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded font-semibold">
                          {item.type}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatCurrency(item.amount)}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 break-words">{item.description}</p>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>Qty: {item.qty} × {formatCurrency(item.unitRate)}</span>
                        <span className="font-sans font-medium text-slate-700 dark:text-slate-200">
                          {getPaymentModeDisplay(item.paymentMode)}
                        </span>
                      </div>
                    </div>
                  ))}
                  <div className="p-3 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700 dark:text-slate-200">
                      Total ({employee.officeTransactionItems.reduce((sum, i) => sum + i.qty, 0)} items)
                    </span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                      {formatCurrency(employee.expectedTotal)}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                    <th className="px-4 py-2.5">Transaction Type</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-center w-24">Qty</th>
                    <th className="px-4 py-2.5 text-right w-28">Unit Rate (₹)</th>
                    <th className="px-4 py-2.5 text-center w-28">Payment Mode</th>
                    <th className="px-4 py-2.5 text-right w-32">Total Value (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {employee.officeTransactionItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        No transactions recorded for this date
                      </td>
                    </tr>
                  ) : (
                    employee.officeTransactionItems.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                          <span className="text-[11px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded font-semibold">
                            {item.type}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{item.description}</td>
                        <td className="px-4 py-2.5 text-center font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {item.qty}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatCurrency(item.unitRate)}
                        </td>
                        <td className="px-4 py-2.5 text-center text-slate-600 dark:text-slate-300 font-medium">
                          {getPaymentModeDisplay(item.paymentMode)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {employee.officeTransactionItems.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-slate-900/70 font-semibold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800">
                      <td colSpan={2} className="px-4 py-2.5">Total Sales Value</td>
                      <td className="px-4 py-2.5 text-center font-mono font-bold tabular-nums">
                        {employee.officeTransactionItems.reduce((sum, i) => sum + i.qty, 0)}
                      </td>
                      <td colSpan={2} />
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(employee.expectedTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Reconciliation fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Cash Collected (System)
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
                Online Payment (UPI/Cards)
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
              <label className="block text-[11px] font-medium text-emerald-600 dark:text-emerald-400 mb-1">
                Actual Physical Cash Received
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600 dark:text-emerald-400 font-semibold text-xs">₹</span>
                <input
                  type="number"
                  min="0"
                  disabled={readOnly}
                  value={employee.actualCashGiven || ""}
                  onChange={(e) => handleFieldChange("actualCashGiven", parseFloat(e.target.value) || 0)}
                  placeholder="0"
                  className="w-full pl-7 pr-3 py-1.5 border border-emerald-300 dark:border-emerald-700 bg-emerald-50/20 dark:bg-emerald-950/20 rounded-md text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-200 dark:disabled:border-slate-700 tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Online Payment Types Breakdown */}
          {(!readOnly || employee.onlineAmount > 0 || (employee.onlineBreakdown && employee.onlineBreakdown.length > 0)) && (
            <OnlinePaymentBreakdownCard
              items={employee.onlineBreakdown}
              totalOnlineAmount={employee.onlineAmount}
              title="Office Counter Payment Methods (Online / UPI / Paybook)"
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

          {/* Notes */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mb-1">
              Notes / Reconciliation Remarks
            </p>
            <textarea
              disabled={readOnly}
              value={employee.notes || ""}
              onChange={(e) => handleFieldChange("notes", e.target.value)}
              placeholder="Discrepancy explanation, register sync notes, etc."
              rows={1}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 resize-none text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-800/60"
            />
          </div>
        </div>
      )}
    </div>
  );
}
