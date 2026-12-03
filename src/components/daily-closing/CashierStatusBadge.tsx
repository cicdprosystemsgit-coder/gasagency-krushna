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
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        Edited by Cashier
      </span>
    );
  }
  if (cashierStatus === "CASHIER_VERIFIED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <ShieldCheck className="w-3 h-3" /> Cashier Verified
      </span>
    );
  }
  if (cashierStatus === "CORRECTION_NEEDED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
        Correction Needed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 text-zinc-600 border border-zinc-200">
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
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start justify-between gap-3 text-xs text-amber-900">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block">Pending Cashier Verification</span>
            <p className="text-[11px] text-amber-800">
              Manager approved this closing, and it is waiting in the Cashier queue for cash & digital payment method verification.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!cashierReport) return null;

  return (
    <div
      className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
        cashierReport.hadEdits
          ? "bg-amber-50/70 border-amber-200 text-amber-950"
          : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
      }`}
    >
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 font-bold">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Cashier {cashierReport.hadEdits ? "Edited & Verified" : "Verified"} Total:{" "}
            {formatCurrency(cashierReport.grandVerifiedTotal)}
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
        className="px-3 py-1.5 rounded-lg bg-white border border-current/20 font-bold text-[11px] hover:bg-slate-50 shrink-0 text-center"
      >
        Open Cashier Report →
      </Link>
    </div>
  );
}

