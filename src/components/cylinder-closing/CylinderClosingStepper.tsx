"use client";

import { CheckCircle2, ShieldCheck } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import type { CylinderClosingStatusType } from "@/lib/cylinder-closing-helpers";

interface CylinderClosingStepperProps {
  status: CylinderClosingStatusType | string;
  submittedAt?: string | null;
  godownVerifiedAt?: string | null;
  godownKeeperName?: string | null;
  confirmedAt?: string | null;
  confirmedByName?: string | null;
  confirmedByRole?: string | null;
}

export function CylinderClosingStepper({
  status,
  submittedAt,
  godownVerifiedAt,
  godownKeeperName,
  confirmedAt,
  confirmedByName,
  confirmedByRole,
}: CylinderClosingStepperProps) {
  const step1Done =
    status === "SUBMITTED_TO_GODOWN" ||
    status === "VERIFIED_BY_GODOWN" ||
    status === "CONFIRMED";
  const step2Done = status === "VERIFIED_BY_GODOWN" || status === "CONFIRMED";
  const step3Done = status === "CONFIRMED";

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {/* Step 1: Delivery Boy Submission */}
      <div
        className={`p-3.5 rounded-lg border flex items-center gap-3 transition ${
          step1Done
            ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-950 dark:text-blue-200"
            : "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-md flex items-center justify-center font-mono font-semibold text-xs shrink-0 ${
            step1Done ? "bg-blue-600 text-white" : "bg-amber-500 text-white"
          }`}
        >
          {step1Done ? <CheckCircle2 className="w-4 h-4" /> : "1"}
        </div>
        <div className="text-xs min-w-0">
          <span className="font-semibold block">1. Delivery Boy Submission</span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
            {submittedAt
              ? `Submitted ${formatDateTime(submittedAt)}`
              : "Check loads, returns & pending qty"}
          </span>
        </div>
      </div>

      {/* Step 2: Godown Keeper Verification */}
      <div
        className={`p-3.5 rounded-lg border flex items-center gap-3 transition ${
          step2Done
            ? "bg-violet-50/70 dark:bg-violet-950/30 border-violet-200 dark:border-violet-800 text-violet-950 dark:text-violet-200"
            : step1Done
            ? "bg-blue-50/40 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800 text-slate-800 dark:text-slate-200"
            : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-md flex items-center justify-center font-mono font-semibold text-xs shrink-0 ${
            step2Done
              ? "bg-violet-600 text-white"
              : step1Done
              ? "bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300"
              : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          {step2Done ? <CheckCircle2 className="w-4 h-4" /> : "2"}
        </div>
        <div className="text-xs min-w-0">
          <span className="font-semibold block">2. Godown Keeper Verify</span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
            {godownVerifiedAt
              ? `${godownKeeperName ? `${godownKeeperName} · ` : ""}${formatDateTime(godownVerifiedAt)}`
              : step1Done
              ? "Awaiting product verification"
              : "Pending delivery boy form"}
          </span>
        </div>
      </div>

      {/* Step 3: Admin / Manager Confirmation */}
      <div
        className={`p-3.5 rounded-lg border flex items-center gap-3 transition ${
          step3Done
            ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200"
            : step2Done
            ? "bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-slate-800 dark:text-slate-200"
            : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-md flex items-center justify-center font-mono font-semibold text-xs shrink-0 ${
            step3Done
              ? "bg-emerald-600 text-white"
              : step2Done
              ? "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
              : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          {step3Done ? <ShieldCheck className="w-4 h-4" /> : "3"}
        </div>
        <div className="text-xs min-w-0">
          <span className="font-semibold block">3. Admin / Manager Confirm</span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
            {confirmedAt
              ? `${confirmedByName ? `${confirmedByName} (${confirmedByRole || "Staff"}) · ` : ""}${formatDateTime(confirmedAt)}`
              : step2Done
              ? "Ready for Admin or Manager"
              : "Awaiting Godown verification"}
          </span>
        </div>
      </div>
    </div>
  );
}

