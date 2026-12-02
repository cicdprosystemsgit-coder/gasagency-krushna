import { prisma } from "@/lib/prisma";

export interface OnlinePaymentBreakdownItem {
  mode: string;
  count: number;
  amount: number;
}

export interface ResolvedDeliveryPayment {
  cashVal: number;
  onlineVal: number;
  creditVal: number;
  /** Grouping key combining payment type & app so Cash/Online/Partial/Credit never merge silently */
  modeKey: string;
  /** Clean human-readable payment mode label shown in breakdown tables */
  modeLabel: string;
  /** Online transaction info for OnlinePaymentBreakdownCard */
  onlineMode: { mode: string; amount: number } | null;
}

export function extractPartialModeFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const match = notes.match(/Partial via\s+([^|,\n]+)/i);
  return match ? match[1].trim() : null;
}

export function resolveDeliveryPayment(d: {
  paymentMode: string;
  cashCollected: number;
  creditAmount: number | null;
  customer?: { type: string } | null;
  notes?: string | null;
  partialModeHint?: string | null;
}): ResolvedDeliveryPayment {
  const rawMode = (d.paymentMode || "CASH").trim();
  const upperMode = rawMode.toUpperCase();

  if (upperMode === "CASH") {
    return {
      cashVal: d.cashCollected || 0,
      onlineVal: 0,
      creditVal: 0,
      modeKey: "CASH",
      modeLabel: "Cash",
      onlineMode: null,
    };
  }

  if (upperMode === "CREDIT") {
    const creditVal = d.creditAmount || 0;
    return {
      cashVal: 0,
      onlineVal: 0,
      creditVal,
      modeKey: "CREDIT",
      modeLabel: "Credit / Udhari",
      onlineMode: null,
    };
  }

  if (upperMode === "PARTIAL") {
    const isDom = d.customer?.type === "DOMESTIC";
    const viaMode = extractPartialModeFromNotes(d.notes) || d.partialModeHint || null;

    if (isDom) {
      // Domestic partial splits cashCollected (Cash) + creditAmount (Online UPI)
      const cashVal = d.cashCollected || 0;
      const onlineVal = d.creditAmount || 0;
      const onlineApp = viaMode && viaMode.toUpperCase() !== "CASH" ? viaMode : "Partial UPI";
      return {
        cashVal,
        onlineVal,
        creditVal: 0,
        modeKey: onlineVal > 0 ? `PARTIAL_DOM_${onlineApp}` : "PARTIAL_DOM",
        modeLabel: `Partial (Cash + ${onlineApp})`,
        onlineMode: onlineVal > 0 ? { mode: onlineApp, amount: onlineVal } : null,
      };
    }

    // Commercial partial splits cashCollected (paid now via Cash or Online app) + creditAmount (Credit/Udhari)
    const paidNow = d.cashCollected || 0;
    const creditVal = d.creditAmount || 0;
    const isOnlinePartial = !!(viaMode && viaMode.toUpperCase() !== "CASH");

    if (isOnlinePartial && viaMode) {
      return {
        cashVal: 0,
        onlineVal: paidNow,
        creditVal,
        modeKey: `PARTIAL_COMM_${viaMode}`,
        modeLabel: `Partial (${viaMode} + Credit)`,
        onlineMode: paidNow > 0 ? { mode: viaMode, amount: paidNow } : null,
      };
    }

    return {
      cashVal: paidNow,
      onlineVal: 0,
      creditVal,
      modeKey: "PARTIAL_COMM_CASH",
      modeLabel: "Partial (Cash + Credit)",
      onlineMode: null,
    };
  }

  // Direct Online / UPI / App payments (PhonePe, GPay, Paytm, Paybook, custom app name)
  const onlineVal = d.cashCollected || 0;
  return {
    cashVal: 0,
    onlineVal,
    creditVal: 0,
    modeKey: `ONLINE_${rawMode}`,
    modeLabel: rawMode,
    onlineMode: onlineVal > 0 ? { mode: rawMode, amount: onlineVal } : null,
  };
}

export function extractOnlineFromDelivery(d: {
  paymentMode: string;
  cashCollected: number;
  creditAmount: number | null;
  customer?: { type: string } | null;
  notes?: string | null;
  partialModeHint?: string | null;
}): { mode: string; amount: number } | null {
  return resolveDeliveryPayment(d).onlineMode;
}

export function extractOnlineFromOfficeTx(t: {
  paymentMode: string | null;
  amount: number;
}): { mode: string; amount: number } | null {
  const mode = t.paymentMode || "CASH";
  if (mode === "CASH" || mode === "CREDIT") return null;
  if (t.amount > 0) {
    return { mode, amount: t.amount };
  }
  return null;
}

export function accumulateOnlineMode(
  map: Map<string, { count: number; amount: number }>,
  entry: { mode: string; amount: number } | null
) {
  if (!entry || entry.amount <= 0) return;
  const key = entry.mode.trim() || "Online";
  const prev = map.get(key) || { count: 0, amount: 0 };
  map.set(key, { count: prev.count + 1, amount: prev.amount + entry.amount });
}

export function mapToSortedBreakdown(
  map: Map<string, { count: number; amount: number }>
): OnlinePaymentBreakdownItem[] {
  return Array.from(map.entries())
    .map(([mode, v]) => ({ mode, count: v.count, amount: v.amount }))
    .sort((a, b) => b.amount - a.amount);
}

function mergeBreakdownMaps(
  target: Map<string, { count: number; amount: number }>,
  items: OnlinePaymentBreakdownItem[]
) {
  for (const item of items) {
    const prev = target.get(item.mode) || { count: 0, amount: 0 };
    target.set(item.mode, {
      count: prev.count + item.count,
      amount: prev.amount + item.amount,
    });
  }
}

function dayKey(d: Date | string): string {
  const dt = typeof d === "string" ? new Date(d) : d;
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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

export async function buildPartialModeHintMap(
  agencyId: string,
  minDate: Date,
  maxDate: Date,
  deliveries: Array<{
    id?: string;
    customerId?: string;
    date: Date | string;
    paymentMode: string;
    creditAmount: number | null;
    notes?: string | null;
    customer?: { type: string } | null;
  }>
): Promise<Map<string, string>> {
  const hints = new Map<string, string>();
  const needsLookup = deliveries.filter(
    (d) =>
      d.paymentMode === "PARTIAL" &&
      d.customer?.type === "COMMERCIAL" &&
      !extractPartialModeFromNotes(d.notes) &&
      d.customerId
  );
  if (needsLookup.length === 0) return hints;

  const customerIds = Array.from(new Set(needsLookup.map((d) => d.customerId!)));
  const entries = await prisma.creditLedgerEntry.findMany({
    where: {
      agencyId,
      customerId: { in: customerIds },
      type: "CREDIT",
      date: { gte: minDate, lte: maxDate },
      description: { contains: "Partial payment" },
    },
    select: {
      customerId: true,
      date: true,
      amount: true,
      description: true,
    },
  });

  for (const d of needsLookup) {
    const targetDay = dayKey(d.date);
    const match = entries.find(
      (e) =>
        e.customerId === d.customerId &&
        dayKey(e.date) === targetDay &&
        Math.abs(e.amount - (d.creditAmount || 0)) < 0.01
    );
    if (match?.description) {
      const m = match.description.match(/via\s+([^,]+)/i);
      if (m && m[1]) {
        const mapKey = d.id || `${d.customerId}_${targetDay}_${d.creditAmount || 0}`;
        hints.set(mapKey, m[1].trim());
      }
    }
  }
  return hints;
}

export function accumulateDeliveryToProductMap(
  productsMap: Record<string, CylinderBreakdownItemData>,
  d: {
    productId: string;
    deliveredQty: number;
    product: { name: string; saleRate: number };
  },
  resolved: ResolvedDeliveryPayment
) {
  const totalAmtForDelivery = resolved.cashVal + resolved.onlineVal + resolved.creditVal;
  const actualRate =
    d.deliveredQty > 0
      ? Math.round((totalAmtForDelivery / d.deliveredQty) * 100) / 100
      : d.product.saleRate;

  const key = `${d.productId}_${actualRate}_${resolved.modeKey}`;
  if (!productsMap[key]) {
    productsMap[key] = {
      productId: d.productId,
      productName: d.product.name,
      soldQty: 0,
      baseRate: actualRate,
      kmRate: actualRate,
      kmExtra: 0,
      totalAmt: 0,
      paymentMode: resolved.modeLabel,
      modeKey: resolved.modeKey,
      cashAmt: 0,
      onlineAmt: 0,
      creditAmt: 0,
    };
  }
  const pInfo = productsMap[key];
  pInfo.soldQty += d.deliveredQty;
  pInfo.totalAmt += totalAmtForDelivery > 0 ? totalAmtForDelivery : d.deliveredQty * actualRate;
  pInfo.cashAmt += resolved.cashVal;
  pInfo.onlineAmt += resolved.onlineVal;
  pInfo.creditAmt += resolved.creditVal;
}

export async function enrichClosingsWithOnlineBreakdown<
  T extends {
    date: string;
    employeeClosings: Array<{
      deliveryBoy?: { id: string; name: string };
      deliveryBoyId?: string;
      isOfficeSale?: boolean;
    }>;
  }
>(agencyId: string, closings: T[]): Promise<T[]> {
  if (closings.length === 0) return closings;

  const dates = closings.map((c) => new Date(c.date).getTime());
  const minDate = new Date(Math.min(...dates));
  minDate.setHours(0, 0, 0, 0);
  const maxDate = new Date(Math.max(...dates));
  maxDate.setHours(23, 59, 59, 999);

  const [deliveries, officeTxns] = await Promise.all([
    prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        date: { gte: minDate, lte: maxDate },
      },
      select: {
        id: true,
        customerId: true,
        deliveredById: true,
        date: true,
        paymentMode: true,
        cashCollected: true,
        creditAmount: true,
        notes: true,
        customer: { select: { type: true } },
      },
    }),
    prisma.officeTransaction.findMany({
      where: {
        agencyId,
        date: { gte: minDate, lte: maxDate },
      },
      select: {
        addedById: true,
        date: true,
        paymentMode: true,
        amount: true,
      },
    }),
  ]);

  const partialHints = await buildPartialModeHintMap(agencyId, minDate, maxDate, deliveries);
  const empMaps = new Map<string, Map<string, { count: number; amount: number }>>();

  for (const d of deliveries) {
    if (!d.deliveredById) continue;
    const hint = partialHints.get(d.id);
    const entry = extractOnlineFromDelivery({ ...d, partialModeHint: hint });
    if (!entry) continue;
    const k = `${dayKey(d.date)}_${d.deliveredById}_0`;
    if (!empMaps.has(k)) empMaps.set(k, new Map());
    accumulateOnlineMode(empMaps.get(k)!, entry);
  }

  for (const t of officeTxns) {
    if (!t.addedById) continue;
    const entry = extractOnlineFromOfficeTx(t);
    if (!entry) continue;
    const k = `${dayKey(t.date)}_${t.addedById}_1`;
    if (!empMaps.has(k)) empMaps.set(k, new Map());
    accumulateOnlineMode(empMaps.get(k)!, entry);
  }

  return closings.map((closing) => {
    const cDay = dayKey(closing.date);
    const totalMap = new Map<string, { count: number; amount: number }>();

    const enrichedEmployees = closing.employeeClosings.map((emp) => {
      const empId = emp.deliveryBoy?.id || emp.deliveryBoyId || "";
      const k = `${cDay}_${empId}_${emp.isOfficeSale ? "1" : "0"}`;
      const breakdown = empMaps.has(k) ? mapToSortedBreakdown(empMaps.get(k)!) : [];
      mergeBreakdownMaps(totalMap, breakdown);
      return {
        ...emp,
        onlineBreakdown: breakdown,
      };
    });

    return {
      ...closing,
      employeeClosings: enrichedEmployees,
      onlineBreakdown: mapToSortedBreakdown(totalMap),
    };
  });
}

export async function enrichSingleUserClosingsWithOnlineBreakdown<
  T extends {
    date: string;
    isOfficeSale?: boolean;
  }
>(agencyId: string, userId: string, rows: T[]): Promise<(T & { onlineBreakdown: OnlinePaymentBreakdownItem[] })[]> {
  if (rows.length === 0) return rows.map((r) => ({ ...r, onlineBreakdown: [] }));

  const dates = rows.map((c) => new Date(c.date).getTime());
  const minDate = new Date(Math.min(...dates));
  minDate.setHours(0, 0, 0, 0);
  const maxDate = new Date(Math.max(...dates));
  maxDate.setHours(23, 59, 59, 999);

  const deliveries = await prisma.deliveryRecord.findMany({
    where: {
      agencyId,
      deliveredById: userId,
      date: { gte: minDate, lte: maxDate },
    },
    select: {
      id: true,
      customerId: true,
      date: true,
      paymentMode: true,
      cashCollected: true,
      creditAmount: true,
      notes: true,
      customer: { select: { type: true } },
    },
  });

  const partialHints = await buildPartialModeHintMap(agencyId, minDate, maxDate, deliveries);
  const byDay = new Map<string, Map<string, { count: number; amount: number }>>();
  for (const d of deliveries) {
    const hint = partialHints.get(d.id);
    const entry = extractOnlineFromDelivery({ ...d, partialModeHint: hint });
    if (!entry) continue;
    const k = dayKey(d.date);
    if (!byDay.has(k)) byDay.set(k, new Map());
    accumulateOnlineMode(byDay.get(k)!, entry);
  }

  return rows.map((r) => {
    const k = dayKey(r.date);
    return {
      ...r,
      onlineBreakdown: byDay.has(k) ? mapToSortedBreakdown(byDay.get(k)!) : [],
    };
  });
}

