"use client";

import type { CylinderClosingStatusType } from "@/lib/cylinder-closing-helpers";

interface CylinderClosingStatusBadgeProps {
  status?: CylinderClosingStatusType | string | null;
}

export function CylinderClosingStatusBadge({ status }: CylinderClosingStatusBadgeProps) {
  switch (status) {
    case "CONFIRMED":
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
          Confirmed
        </span>
      );
    case "VERIFIED_BY_GODOWN":
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 whitespace-nowrap">
          Verified by Godown
        </span>
      );
    case "SUBMITTED_TO_GODOWN":
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
          Submitted to Godown
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
          Pending Submission
        </span>
      );
  }
}

