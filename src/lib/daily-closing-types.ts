export const STANDARD_ONLINE_METHODS = ["PhonePe", "GPay", "Paytm", "Paybook", "Others"] as const;

export interface OnlinePaymentBreakdownItem {
  mode: string;
  count: number;
  amount: number;
  systemAmount?: number;
  isCustom?: boolean;
}

export interface PendingDeliveryDetailItem {
  deliveryId: string;
  customerName: string;
  productName: string;
  deliveredQty: number;
  pendingQty: number;
  pendingAmount: number;
  paymentMode: string;
  status: string;
}

export interface CylinderBreakdownItemData {
  productId: string;
  productName: string;
  soldQty: number;
  baseRate: number;
  kmRate: number;
  kmExtra: number;
  totalAmt: number;
  paymentMode: string;
  modeKey: string;
  cashAmt: number;
  onlineAmt: number;
  creditAmt: number;
}

export function normalizePaymentMethodName(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "Online";
  const lower = trimmed.toLowerCase();
  if (lower === "phonepe" || lower === "phone pe") return "PhonePe";
  if (lower === "gpay" || lower === "google pay" || lower === "googlepay") return "GPay";
  if (lower === "paytm") return "Paytm";
  if (lower === "paybook") return "Paybook";
  if (lower === "cash") return "CASH";
  if (lower === "others" || lower === "other") return "Others";
  return trimmed;
}

/**
 * Ensures all standard delivery online methods (PhonePe, GPay, Paytm, Paybook)
 * plus any custom methods present in saved or system items appear in order.
 */
export function mergeWithStandardPaymentMethods(
  savedOrCurrent?: OnlinePaymentBreakdownItem[] | null,
  systemItems?: OnlinePaymentBreakdownItem[] | null
): OnlinePaymentBreakdownItem[] {
  const byKey = new Map<string, OnlinePaymentBreakdownItem>();

  for (const std of STANDARD_ONLINE_METHODS) {
    byKey.set(std.toLowerCase(), {
      mode: std,
      count: 0,
      amount: 0,
      systemAmount: 0,
      isCustom: false,
    });
  }

  for (const sys of systemItems ?? []) {
    const modeName = normalizePaymentMethodName(sys.mode);
    const key = modeName.toLowerCase();
    const existing = byKey.get(key);
    const sysAmt = Math.round((Number(sys.systemAmount ?? sys.amount) || 0) * 100) / 100;
    if (existing) {
      existing.count = Number(sys.count) || 0;
      existing.systemAmount = sysAmt;
      if (!savedOrCurrent || savedOrCurrent.length === 0) {
        existing.amount = Math.round((Number(sys.amount) || 0) * 100) / 100;
      }
    } else {
      byKey.set(key, {
        mode: modeName,
        count: Number(sys.count) || 0,
        amount: !savedOrCurrent || savedOrCurrent.length === 0 ? (Math.round((Number(sys.amount) || 0) * 100) / 100) : 0,
        systemAmount: sysAmt,
        isCustom: sys.isCustom ?? !STANDARD_ONLINE_METHODS.some((m) => m.toLowerCase() === key),
      });
    }
  }

  for (const item of savedOrCurrent ?? []) {
    const modeName = normalizePaymentMethodName(item.mode);
    const key = modeName.toLowerCase();
    const existing = byKey.get(key);
    const amt = Math.round((Number(item.amount) || 0) * 100) / 100;
    if (existing) {
      existing.amount = amt;
      if (existing.count === 0 && (item.count || 0) > 0) existing.count = item.count;
      if (existing.systemAmount === undefined && item.systemAmount !== undefined) {
        existing.systemAmount = item.systemAmount;
      }
    } else {
      byKey.set(key, {
        mode: modeName,
        count: Number(item.count) || 0,
        amount: amt,
        systemAmount: item.systemAmount ?? 0,
        isCustom: item.isCustom ?? !STANDARD_ONLINE_METHODS.some((m) => m.toLowerCase() === key),
      });
    }
  }

  return Array.from(byKey.values());
}

export function parseSavedOnlineBreakdown(raw: unknown): OnlinePaymentBreakdownItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const parsed: OnlinePaymentBreakdownItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const mode = typeof obj.mode === "string" ? obj.mode.trim() : "";
    if (!mode) continue;
    parsed.push({
      mode: normalizePaymentMethodName(mode),
      count: Number(obj.count) || 0,
      amount: Math.round((Number(obj.amount) || 0) * 100) / 100,
      systemAmount: obj.systemAmount !== undefined ? Math.round((Number(obj.systemAmount) || 0) * 100) / 100 : undefined,
      isCustom: typeof obj.isCustom === "boolean" ? obj.isCustom : undefined,
    });
  }
  return parsed.length > 0 ? parsed : null;
}

export function aggregateOnlineBreakdowns(
  lists: Array<OnlinePaymentBreakdownItem[] | null | undefined>
): OnlinePaymentBreakdownItem[] {
  const agg = new Map<string, OnlinePaymentBreakdownItem>();
  for (const list of lists) {
    for (const item of list ?? []) {
      const modeName = normalizePaymentMethodName(item.mode);
      const key = modeName.toLowerCase();
      const prev = agg.get(key);
      if (prev) {
        prev.count += Number(item.count) || 0;
        prev.amount = Math.round((prev.amount + (Number(item.amount) || 0)) * 100) / 100;
        prev.systemAmount = Math.round(((prev.systemAmount || 0) + (Number(item.systemAmount ?? item.amount) || 0)) * 100) / 100;
      } else {
        agg.set(key, {
          mode: modeName,
          count: Number(item.count) || 0,
          amount: Math.round((Number(item.amount) || 0) * 100) / 100,
          systemAmount: Math.round((Number(item.systemAmount ?? item.amount) || 0) * 100) / 100,
          isCustom: item.isCustom,
        });
      }
    }
  }
  return Array.from(agg.values()).sort((a, b) => b.amount - a.amount);
}

