"use client";

import Link from "next/link";
import { ShieldCheck, AlertTriangle, Clock } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface CashierInfoProps {
  cashierStatus?: string | null;
  cashierVerifiedBy?: { name: string } | null;
  cashierReport?: {
    status: string;
    hadEdits: boolean;
    editReason: string | null;
    grandVerifiedTotal: number;
    cashierNotes: string | null;
  } | null;
}

export function CashierStatusPill({ cashierStatus, cashierReport }: CashierInfoProps) {
  if (cashierStatus === "CASHIER_EDITED" || cashierReport?.hadEdits) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        Edited by Cashier
      </span>
    );
  }
  if (cashierStatus === "CASHIER_VERIFIED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
        <ShieldCheck className="w-3 h-3" /> Cashier Verified
      </span>
    );
  }
  if (cashierStatus === "CORRECTION_NEEDED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
        Correction Needed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
      <Clock className="w-3 h-3" /> Pending Cashier
    </span>
  );
}

export function CashierVerificationBanner({
  cashierStatus,
  cashierVerifiedBy,
  cashierReport,
  role,
  managerApprovedAt,
}: CashierInfoProps & { role: string; managerApprovedAt: string | null }) {
  const approvalsHref = role === "ADMIN" ? "/admin/approvals?tab=cashier-reports" : "/manager/approvals?tab=cashier-reports";

  if (!cashierReport && managerApprovedAt && cashierStatus === "PENDING") {
    return (
      <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold block">Pending Cashier Verification</span>
            <p className="text-[11px] text-amber-800 dark:text-amber-300/90">
              Manager approved this closing, and it is waiting in the Cashier queue for cash &amp; digital payment method verification.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!cashierReport) return null;

  return (
    <div
      className={`p-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
        cashierReport.hadEdits
          ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200"
          : "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200"
      }`}
    >
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Cashier {cashierReport.hadEdits ? "Edited & Verified" : "Verified"} Total:{" "}
            <span className="font-mono tabular-nums">{formatCurrency(cashierReport.grandVerifiedTotal)}</span>
          </span>
          {cashierVerifiedBy?.name && (
            <span className="font-normal opacity-80">by {cashierVerifiedBy.name}</span>
          )}
        </div>
        {cashierReport.editReason && (
          <p className="text-[11px] font-semibold">Edit Reason: {cashierReport.editReason}</p>
        )}
        {cashierReport.cashierNotes && (
          <p className="text-[11px] opacity-90">Cashier Note: {cashierReport.cashierNotes}</p>
        )}
      </div>
      <Link
        href={approvalsHref}
        className="px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-current/20 font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 text-center"
      >
        Open Cashier Report →
      </Link>
    </div>
  );
}

