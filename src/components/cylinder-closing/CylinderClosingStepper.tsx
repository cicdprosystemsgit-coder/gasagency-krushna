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
        className={`p-3.5 rounded-xl border flex items-center gap-3 transition ${
          step1Done
            ? "bg-blue-50/70 border-blue-200 text-blue-900"
            : "bg-amber-50/70 border-amber-200 text-amber-900"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
            step1Done ? "bg-blue-600 text-white" : "bg-amber-500 text-white"
          }`}
        >
          {step1Done ? <CheckCircle2 className="w-4 h-4" /> : "1"}
        </div>
        <div className="text-xs min-w-0">
          <span className="font-bold block">1. Delivery Boy Submission</span>
          <span className="text-[11px] text-zinc-500 block truncate">
            {submittedAt
              ? `Submitted ${formatDateTime(submittedAt)}`
              : "Check loads, returns & pending qty"}
          </span>
        </div>
      </div>

      {/* Step 2: Godown Keeper Verification */}
      <div
        className={`p-3.5 rounded-xl border flex items-center gap-3 transition ${
          step2Done
            ? "bg-purple-50/70 border-purple-200 text-purple-900"
            : step1Done
            ? "bg-blue-50/40 border-blue-200 text-zinc-700"
            : "bg-zinc-50 border-zinc-200 text-zinc-400"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
            step2Done
              ? "bg-purple-600 text-white"
              : step1Done
              ? "bg-purple-100 text-purple-700"
              : "bg-zinc-200 text-zinc-600"
          }`}
        >
          {step2Done ? <CheckCircle2 className="w-4 h-4" /> : "2"}
        </div>
        <div className="text-xs min-w-0">
          <span className="font-bold block">2. Godown Keeper Verify</span>
          <span className="text-[11px] text-zinc-500 block truncate">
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
        className={`p-3.5 rounded-xl border flex items-center gap-3 transition ${
          step3Done
            ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
            : step2Done
            ? "bg-emerald-50/30 border-emerald-200 text-zinc-700"
            : "bg-zinc-50 border-zinc-200 text-zinc-400"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
            step3Done
              ? "bg-emerald-600 text-white"
              : step2Done
              ? "bg-emerald-100 text-emerald-700"
              : "bg-zinc-200 text-zinc-600"
          }`}
        >
          {step3Done ? <ShieldCheck className="w-4 h-4" /> : "3"}
        </div>
        <div className="text-xs min-w-0">
          <span className="font-bold block">3. Admin / Manager Confirm</span>
          <span className="text-[11px] text-zinc-500 block truncate">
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

