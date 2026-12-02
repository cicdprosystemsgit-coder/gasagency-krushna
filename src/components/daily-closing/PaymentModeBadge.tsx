"use client";

import { formatCurrency } from "@/lib/utils";

interface PaymentModeBadgeProps {
  paymentMode?: string;
  modeKey?: string;
  cashAmt?: number;
  onlineAmt?: number;
  creditAmt?: number;
}

export function PaymentModeBadge({
  paymentMode,
  modeKey,
  cashAmt,
  onlineAmt,
  creditAmt,
}: PaymentModeBadgeProps) {
  if (!paymentMode) {
    return <span className="text-[11px] text-zinc-400">—</span>;
  }

  const key = (modeKey || paymentMode).toUpperCase();
  const isCash = key === "CASH";
  const isCredit = key === "CREDIT" || key.includes("UDHARI");
  const isPartial = key.startsWith("PARTIAL");

  const pillClasses = isCash
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : isCredit
    ? "bg-amber-50 text-amber-800 border-amber-200"
    : isPartial
    ? "bg-sky-50 text-sky-800 border-sky-200"
    : "bg-purple-50 text-purple-700 border-purple-200";

  const splitParts: string[] = [];
  if (isPartial) {
    if ((cashAmt ?? 0) > 0) splitParts.push(`Cash: ${formatCurrency(cashAmt!)}`);
    if ((onlineAmt ?? 0) > 0) splitParts.push(`Online: ${formatCurrency(onlineAmt!)}`);
    if ((creditAmt ?? 0) > 0) splitParts.push(`Credit: ${formatCurrency(creditAmt!)}`);
  } else if (isCredit && (creditAmt ?? 0) > 0) {
    splitParts.push(`Udhari: ${formatCurrency(creditAmt!)}`);
  }

  return (
    <div className="inline-flex flex-col items-start gap-0.5">
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${pillClasses}`}
      >
        {paymentMode}
      </span>
      {splitParts.length > 0 && (
        <span className="text-[10px] font-medium text-zinc-500 whitespace-nowrap">
          {splitParts.join(" · ")}
        </span>
      )}
    </div>
  );
}

