"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import {
  aggregateOnlineBreakdowns,
  mergeWithStandardPaymentMethods,
  parseSavedOnlineBreakdown,
  type OnlinePaymentBreakdownItem,
} from "@/lib/daily-closing-types";
import {
  accumulateOnlineMode,
  enrichClosingsWithOnlineBreakdown,
  extractOnlineFromOfficeTx,
  mapToSortedBreakdown,
} from "@/lib/daily-closing-helpers";
import type {
  CashierClosingStatus,
  CashierDailyClosingDTO,
  CashierDenominationEntry,
  CashierEmployeeCheckRecord,
  CashierManagerSnapshot,
  CashierOfficeCounterSummary,
  CashierQueueItemSummary,
  CashierReportStatus,
  CashierVerificationReportDTO,
} from "@/lib/cashier-verification-types";
import { notifyRolesWithLink } from "@/lib/server/notifications";
import { nonNegativeFieldError, payloadBoundsError } from "@/lib/validation/common";

function getLocalDayRange(dateStr?: string) {
  const base = dateStr ? new Date(`${dateStr.slice(0, 10)}T00:00:00`) : new Date();
  const y = base.getFullYear();
  const m = base.getMonth();
  const d = base.getDate();
  const dateKey = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return {
    dateKey,
    start: new Date(y, m, d, 0, 0, 0, 0),
    end: new Date(y, m, d, 23, 59, 59, 999),
  };
}

function toDateKey(dt: Date | string): string {
  const d = typeof dt === "string" ? new Date(dt) : dt;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseDenominations(raw: unknown): CashierDenominationEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === "object")
    .map((entry) => {
      const obj = entry as Record<string, unknown>;
      return {
        id: String(obj.id ?? `denom_${obj.denomination ?? "0"}`),
        denomination: Number(obj.denomination) || 0,
        count: Number(obj.count) || 0,
        total: round2(Number(obj.total) || 0),
        type: (obj.type === "COIN" || obj.type === "CUSTOM" ? obj.type : "NOTE") as "NOTE" | "COIN" | "CUSTOM",
        label: typeof obj.label === "string" ? obj.label : undefined,
        currencySymbol: typeof obj.currencySymbol === "string" ? obj.currencySymbol : "₹",
      };
    });
}

function aggregateDenominationLists(lists: CashierDenominationEntry[][]): CashierDenominationEntry[] {
  const map = new Map<string, CashierDenominationEntry>();
  for (const list of lists) {
    for (const item of list) {
      const key = `${item.id}_${item.denomination}`;
      const prev = map.get(key);
      if (prev) {
        prev.count += item.count;
        prev.total = round2(prev.total + item.total);
      } else {
        map.set(key, { ...item });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.denomination - a.denomination);
}

function serializeReport(raw: {
  id: string;
  dailyClosingId: string;
  date: Date;
  dateKey: string;
  verifiedCashOnHand: number;
  verifiedExpectedCash: number;
  verifiedOnlineTotal: number;
  verifiedUdhariTotal: number;
  verifiedPendingTotal: number;
  officeCashTotal: number;
  officeOnlineTotal: number;
  officeCreditTotal: number;
  grandVerifiedTotal: number;
  shortageAmount: number;
  excessAmount: number;
  cashDenominations: unknown;
  onlineBreakdown: unknown;
  paymentMethodChecks: unknown;
  employeeChecks: unknown;
  officeChecks: unknown;
  managerSnapshot: unknown;
  hadEdits: boolean;
  editReason: string | null;
  status: string;
  submittedById: string;
  submittedBy: { id: string; name: string };
  submittedAt: Date;
  cashierNotes: string | null;
  managerReviewedBy: { id: string; name: string } | null;
  managerReviewedAt: Date | null;
  managerNote: string | null;
  adminApprovedBy: { id: string; name: string } | null;
  adminApprovedAt: Date | null;
  adminNote: string | null;
}): CashierVerificationReportDTO {
  return {
    id: raw.id,
    dailyClosingId: raw.dailyClosingId,
    date: raw.date.toISOString(),
    dateKey: raw.dateKey,
    verifiedCashOnHand: round2(raw.verifiedCashOnHand),
    verifiedExpectedCash: round2(raw.verifiedExpectedCash),
    verifiedOnlineTotal: round2(raw.verifiedOnlineTotal),
    verifiedUdhariTotal: round2(raw.verifiedUdhariTotal),
    verifiedPendingTotal: round2(raw.verifiedPendingTotal),
    officeCashTotal: round2(raw.officeCashTotal),
    officeOnlineTotal: round2(raw.officeOnlineTotal),
    officeCreditTotal: round2(raw.officeCreditTotal),
    grandVerifiedTotal: round2(raw.grandVerifiedTotal),
    shortageAmount: round2(raw.shortageAmount),
    excessAmount: round2(raw.excessAmount),
    cashDenominations: parseDenominations(raw.cashDenominations),
    onlineBreakdown: parseSavedOnlineBreakdown(raw.onlineBreakdown) ?? [],
    paymentMethodChecks:
      raw.paymentMethodChecks && typeof raw.paymentMethodChecks === "object" && !Array.isArray(raw.paymentMethodChecks)
        ? (raw.paymentMethodChecks as Record<string, boolean>)
        : {},
    employeeChecks: Array.isArray(raw.employeeChecks)
      ? (raw.employeeChecks as unknown as CashierEmployeeCheckRecord[])
      : [],
    officeChecks:
      raw.officeChecks && typeof raw.officeChecks === "object" && !Array.isArray(raw.officeChecks)
        ? (raw.officeChecks as Record<string, boolean>)
        : {},
    managerSnapshot:
      raw.managerSnapshot && typeof raw.managerSnapshot === "object" && !Array.isArray(raw.managerSnapshot) && Object.keys(raw.managerSnapshot).length > 0
        ? (raw.managerSnapshot as unknown as CashierManagerSnapshot)
        : null,
    hadEdits: raw.hadEdits,
    editReason: raw.editReason,
    status: raw.status as CashierReportStatus,
    submittedById: raw.submittedById,
    submittedBy: raw.submittedBy,
    submittedAt: raw.submittedAt.toISOString(),
    cashierNotes: raw.cashierNotes,
    managerReviewedBy: raw.managerReviewedBy,
    managerReviewedAt: raw.managerReviewedAt ? raw.managerReviewedAt.toISOString() : null,
    managerNote: raw.managerNote,
    adminApprovedBy: raw.adminApprovedBy,
    adminApprovedAt: raw.adminApprovedAt ? raw.adminApprovedAt.toISOString() : null,
    adminNote: raw.adminNote,
  };
}

export async function getCashierVerificationDashboard(dateStr?: string) {
  const session = await getAuthorizedSession("cashierVerification", "read");
  if (!session || !["CASHIER", "MANAGER", "ADMIN"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  const { dateKey, start, end } = getLocalDayRange(dateStr);

  const [agency, rawClosing, recentClosings, officeTxns, paymentReceipts, reconciliation] = await Promise.all([
    prisma.agency.findUnique({
      where: { id: agencyId },
      select: { name: true, phone: true, address: true },
    }),
    prisma.dailyClosing.findFirst({
      where: {
        agencyId,
        date: { gte: start, lte: end },
      },
      include: {
        cashierVerifiedBy: { select: { id: true, name: true } },
        employeeClosings: {
          include: {
            deliveryBoy: { select: { id: true, name: true } },
          },
          orderBy: [
            { isOfficeSale: "asc" },
            { deliveryBoy: { name: "asc" } },
          ],
        },
        cashierReport: {
          include: {
            submittedBy: { select: { id: true, name: true } },
            managerReviewedBy: { select: { id: true, name: true } },
            adminApprovedBy: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.dailyClosing.findMany({
      where: {
        agencyId,
      },
      orderBy: { date: "desc" },
      take: 45,
      include: {
        employeeClosings: {
          select: { id: true, isOfficeSale: true, deliveryBoyId: true, onlineBreakdown: true },
        },
        cashierReport: {
          select: {
            status: true,
            hadEdits: true,
            grandVerifiedTotal: true,
          },
        },
      },
    }),
    prisma.officeTransaction.findMany({
      where: {
        agencyId,
        date: { gte: start, lte: end },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        paymentMode: true,
        amount: true,
        description: true,
        customer: { select: { name: true } },
        addedBy: { select: { name: true } },
      },
    }),
    prisma.paymentReceipt.findMany({
      where: {
        agencyId,
        date: { gte: start, lte: end },
      },
      select: {
        id: true,
        amount: true,
        paymentMode: true,
        receiptNo: true,
      },
    }),
    prisma.dailyCashReconciliation.findFirst({
      where: {
        agencyId,
        date: { gte: start, lte: end },
      },
      select: {
        openingCash: true,
        actualClosing: true,
        expectedClosing: true,
        status: true,
      },
    }),
  ]);

  // Enrich closing online breakdowns from DeliveryRecord + OfficeTransaction
  let selectedClosing: CashierDailyClosingDTO | null = null;
  if (rawClosing) {
    const serialized = {
      ...rawClosing,
      date: rawClosing.date.toISOString(),
      dateKey: toDateKey(rawClosing.date),
      managerApprovedAt: rawClosing.managerApprovedAt ? rawClosing.managerApprovedAt.toISOString() : null,
      adminApprovedAt: rawClosing.adminApprovedAt ? rawClosing.adminApprovedAt.toISOString() : null,
      cashierVerifiedAt: rawClosing.cashierVerifiedAt ? rawClosing.cashierVerifiedAt.toISOString() : null,
      cashierStatus: rawClosing.cashierStatus as CashierClosingStatus,
      cashDenominations: parseDenominations(rawClosing.cashDenominations),
      employeeClosings: rawClosing.employeeClosings.map((e) => ({
        ...e,
        cashierVerifiedAt: e.cashierVerifiedAt ? e.cashierVerifiedAt.toISOString() : null,
        cashDenominations: parseDenominations(e.cashDenominations),
        onlineBreakdown: parseSavedOnlineBreakdown(e.onlineBreakdown) ?? [],
      })),
      cashierReport: rawClosing.cashierReport ? serializeReport(rawClosing.cashierReport) : null,
    };

    const [enriched] = await enrichClosingsWithOnlineBreakdown(agencyId, [serialized]);
    const aggregatedDenoms =
      enriched.cashDenominations.length > 0
        ? enriched.cashDenominations
        : aggregateDenominationLists(enriched.employeeClosings.map((e) => e.cashDenominations));

    selectedClosing = {
      ...enriched,
      cashDenominations: aggregatedDenoms,
      onlineBreakdown: mergeWithStandardPaymentMethods(
        parseSavedOnlineBreakdown(enriched.onlineBreakdown),
        parseSavedOnlineBreakdown(enriched.onlineBreakdown)
      ),
      employeeClosings: enriched.employeeClosings.map((emp) => ({
        id: emp.id,
        dailyClosingId: emp.dailyClosingId,
        deliveryBoyId: emp.deliveryBoyId,
        deliveryBoy: emp.deliveryBoy,
        isOfficeSale: emp.isOfficeSale,
        totalDelivered: emp.totalDelivered,
        pendingQty: emp.pendingQty,
        returnedQty: emp.returnedQty,
        cashCollected: round2(emp.cashCollected),
        actualCashGiven: round2(emp.actualCashGiven),
        cashDenominations: emp.cashDenominations,
        onlineAmount: round2(emp.onlineAmount),
        onlineBreakdown: mergeWithStandardPaymentMethods(emp.onlineBreakdown, emp.onlineBreakdown),
        udhariAmount: round2(emp.udhariAmount),
        pendingAmount: round2(emp.pendingAmount),
        expectedTotal: round2(emp.expectedTotal),
        shortageAmount: round2(emp.shortageAmount),
        excessAmount: round2(emp.excessAmount),
        notes: emp.notes,
        submissionStatus: emp.submissionStatus,
        cashierVerified: emp.cashierVerified,
        cashierEdited: emp.cashierEdited,
        cashierVerifiedAt: emp.cashierVerifiedAt,
        cashierNotes: emp.cashierNotes,
      })),
    };
  }

  // Office counter & receipt aggregates for selected date
  let officeCash = 0;
  let officeOnline = 0;
  let officeCredit = 0;
  const officeOnlineMap = new Map<string, { count: number; amount: number }>();

  for (const tx of officeTxns) {
    const mode = (tx.paymentMode || "CASH").toUpperCase();
    if (mode === "CASH") {
      officeCash += tx.amount;
    } else if (mode === "CREDIT") {
      officeCredit += tx.amount;
    } else {
      officeOnline += tx.amount;
      const entry = extractOnlineFromOfficeTx(tx);
      if (entry) accumulateOnlineMode(officeOnlineMap, entry);
    }
  }

  let receiptCash = 0;
  let receiptOnline = 0;
  for (const rc of paymentReceipts) {
    const mode = (rc.paymentMode || "CASH").toUpperCase();
    if (mode === "CASH") {
      receiptCash += rc.amount;
    } else {
      receiptOnline += rc.amount;
      accumulateOnlineMode(officeOnlineMap, { mode: rc.paymentMode, amount: rc.amount });
    }
  }

  const officeSummary: CashierOfficeCounterSummary = {
    totalCash: round2(officeCash),
    totalOnline: round2(officeOnline),
    totalCredit: round2(officeCredit),
    totalAmount: round2(officeCash + officeOnline + officeCredit),
    transactionCount: officeTxns.length,
    receiptCount: paymentReceipts.length,
    receiptCash: round2(receiptCash),
    receiptOnline: round2(receiptOnline),
    onlineBreakdown: mapToSortedBreakdown(officeOnlineMap),
    includedInDailyClosing: Boolean(
      selectedClosing?.employeeClosings.some((e) => e.isOfficeSale)
    ),
  };

  const queue: CashierQueueItemSummary[] = recentClosings.map((c) => ({
    id: c.id,
    date: c.date.toISOString(),
    dateKey: toDateKey(c.date),
    status: c.status,
    managerApprovedAt: c.managerApprovedAt ? c.managerApprovedAt.toISOString() : null,
    adminApprovedAt: c.adminApprovedAt ? c.adminApprovedAt.toISOString() : null,
    cashierStatus: c.cashierStatus as CashierClosingStatus,
    cashOnHand: round2(c.cashOnHand),
    totalOnlinePayment: round2(c.totalOnlinePayment),
    totalUdhari: round2(c.totalUdhari),
    pendingAmount: round2(c.pendingAmount),
    totalCollection: round2(c.totalCollection),
    employeeCount: c.employeeClosings.length,
    hadEdits: c.cashierReport?.hadEdits ?? false,
    reportStatus: (c.cashierReport?.status as CashierReportStatus | undefined) ?? null,
    grandVerifiedTotal: round2(c.cashierReport?.grandVerifiedTotal ?? (c.cashOnHand + c.totalOnlinePayment + c.totalUdhari)),
  }));

  return {
    agency: agency ?? { name: "Gas Agency", phone: null, address: null },
    dateKey,
    closing: selectedClosing,
    officeSummary,
    reconciliation: reconciliation
      ? {
          openingCash: round2(reconciliation.openingCash),
          closingCash: round2(reconciliation.actualClosing),
          expectedCash: round2(reconciliation.expectedClosing),
          status: reconciliation.status,
        }
      : null,
    queue,
  };
}

export interface CashierSubmitPayload {
  dailyClosingId: string;
  paymentMethodChecks: Record<string, boolean>;
  officeChecks?: Record<string, boolean>;
  cashierNotes?: string;
  editReason?: string;
  employeeUpdates: Array<{
    employeeClosingId: string;
    cashierVerified: boolean;
    actualCashGiven: number;
    cashCollected?: number;
    cashDenominations: CashierDenominationEntry[];
    onlineAmount: number;
    onlineBreakdown: OnlinePaymentBreakdownItem[];
    udhariAmount: number;
    pendingAmount: number;
    cashierNotes?: string;
  }>;
}

/**
 * Structural + numeric bounds for the cashier payload: finite, non-negative
 * cash / online / udhari / pending amounts, sane array sizes and text lengths.
 * Every figure is re-derived against the stored closing afterwards.
 */
function cashierPayloadError(payload: CashierSubmitPayload): string | null {
  const structural = payloadBoundsError(payload);
  if (structural) return structural;
  if (!Array.isArray(payload.employeeUpdates)) return "Employee updates are required";
  for (const note of [payload.editReason, payload.cashierNotes]) {
    if (note != null && (typeof note !== "string" || note.length > 2000)) return "Notes must be at most 2000 characters";
  }
  for (const upd of payload.employeeUpdates) {
    if (!upd || typeof upd !== "object") return "Invalid employee update";
    const err = nonNegativeFieldError(upd as unknown as Record<string, unknown>, [
      "actualCashGiven", "cashCollected", "onlineAmount", "udhariAmount", "pendingAmount",
    ]);
    if (err) return err;
    for (const row of upd.onlineBreakdown ?? []) {
      const rowErr = nonNegativeFieldError(row as unknown as Record<string, unknown>, ["amount", "count"]);
      if (rowErr) return `Online breakdown ${rowErr}`;
      if (typeof row.mode !== "string" || row.mode.length > 40) return "Invalid online payment mode";
    }
    if (upd.cashierNotes != null && (typeof upd.cashierNotes !== "string" || upd.cashierNotes.length > 1000)) {
      return "Notes must be at most 1000 characters";
    }
  }
  return null;
}

export async function submitOrUpdateCashierVerification(payload: CashierSubmitPayload) {
  const session = await getAuthorizedSession("cashierVerification", "create");
  if (!session || !["CASHIER", "ADMIN"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  if (!payload?.dailyClosingId || typeof payload.dailyClosingId !== "string") {
    return { error: "Daily closing ID is required" };
  }
  const boundsError = cashierPayloadError(payload);
  if (boundsError) return { error: boundsError };

  const existingClosing = await prisma.dailyClosing.findFirst({
    where: { id: payload.dailyClosingId, agencyId },
    include: {
      employeeClosings: {
        include: { deliveryBoy: { select: { id: true, name: true } } },
      },
      cashierReport: true,
    },
  });

  if (!existingClosing) {
    return { error: "Daily closing record not found" };
  }

  if (!existingClosing.managerApprovedAt && existingClosing.status !== "APPROVED") {
    return { error: "Manager must verify and approve this daily closing before Cashier verification." };
  }
  // Workflow lock: once the admin approved the report, a resubmit would reset
  // it to SUBMITTED and rewrite approved figures. Only the ADMIN may reopen it.
  if (existingClosing.cashierReport?.status === "ADMIN_APPROVED" && session.role !== "ADMIN") {
    return { error: "This verification report is already approved by the admin and can no longer be changed." };
  }

  const dateKey = toDateKey(existingClosing.date);
  const { start, end } = getLocalDayRange(dateKey);

  // Preserve original Manager-approved baseline snapshot on first Cashier edit/verification
  const existingSnapshot = existingClosing.cashierReport?.managerSnapshot;
  const hasExistingSnapshot =
    existingSnapshot &&
    typeof existingSnapshot === "object" &&
    !Array.isArray(existingSnapshot) &&
    "cashOnHand" in (existingSnapshot as Record<string, unknown>);

  const managerSnapshot: CashierManagerSnapshot = hasExistingSnapshot
    ? (existingSnapshot as unknown as CashierManagerSnapshot)
    : {
        capturedAt: new Date().toISOString(),
        cashOnHand: round2(existingClosing.cashOnHand),
        totalCashCollected: round2(existingClosing.totalCashCollected),
        totalOnlinePayment: round2(existingClosing.totalOnlinePayment),
        totalUdhari: round2(existingClosing.totalUdhari),
        pendingAmount: round2(existingClosing.pendingAmount),
        totalCollection: round2(existingClosing.totalCollection),
        grandExpected: round2(existingClosing.grandExpected),
        shortageAmount: round2(existingClosing.shortageAmount),
        excessAmount: round2(existingClosing.excessAmount),
        onlineBreakdown: parseSavedOnlineBreakdown(existingClosing.onlineBreakdown) ?? [],
        employees: existingClosing.employeeClosings.map((e) => ({
          employeeClosingId: e.id,
          deliveryBoyId: e.deliveryBoyId,
          employeeName: e.deliveryBoy.name,
          isOfficeSale: e.isOfficeSale,
          actualCashGiven: round2(e.actualCashGiven),
          cashCollected: round2(e.cashCollected),
          onlineAmount: round2(e.onlineAmount),
          udhariAmount: round2(e.udhariAmount),
          pendingAmount: round2(e.pendingAmount),
          expectedTotal: round2(e.expectedTotal),
          shortageAmount: round2(e.shortageAmount),
          excessAmount: round2(e.excessAmount),
          onlineBreakdown: parseSavedOnlineBreakdown(e.onlineBreakdown) ?? [],
          cashDenominations: parseDenominations(e.cashDenominations),
        })),
      };

  // Detect edits comparing submitted employee updates against baseline Manager snapshot
  const updateMap = new Map(payload.employeeUpdates.map((u) => [u.employeeClosingId, u]));
  const diffClose = (a: number, b: number) => Math.abs((Number(a) || 0) - (Number(b) || 0)) > 0.01;

  let anyEditDetected = false;
  for (const baseEmp of managerSnapshot.employees) {
    const upd = updateMap.get(baseEmp.employeeClosingId);
    if (!upd) continue;
    const updOnlineSum = round2(
      (upd.onlineBreakdown ?? []).reduce((s, i) => s + (Number(i.amount) || 0), 0) || upd.onlineAmount
    );
    if (
      diffClose(upd.actualCashGiven, baseEmp.actualCashGiven) ||
      diffClose(updOnlineSum, baseEmp.onlineAmount) ||
      diffClose(upd.udhariAmount, baseEmp.udhariAmount) ||
      diffClose(upd.pendingAmount, baseEmp.pendingAmount)
    ) {
      anyEditDetected = true;
      break;
    }

    // Also inspect per-app shifts even if total online stayed identical (e.g. PhonePe +200, GPay -200)
    const baseAppMap = new Map(baseEmp.onlineBreakdown.map((b) => [b.mode.toLowerCase(), round2(b.amount)]));
    for (const item of upd.onlineBreakdown ?? []) {
      const prevAmt = baseAppMap.get(item.mode.toLowerCase()) ?? 0;
      if (diffClose(item.amount, prevAmt)) {
        anyEditDetected = true;
        break;
      }
    }
    if (anyEditDetected) break;
  }

  if (anyEditDetected && !payload.editReason?.trim() && !payload.cashierNotes?.trim()) {
    return {
      error: "Please provide an edit reason or discrepancy note when modifying Manager-approved cash or payment figures.",
    };
  }

  // Fetch OfficeTransaction & PaymentReceipt totals for same date for complete report summary
  const [officeTxns, paymentReceipts] = await Promise.all([
    prisma.officeTransaction.findMany({
      where: { agencyId, date: { gte: start, lte: end } },
      select: { paymentMode: true, amount: true },
    }),
    prisma.paymentReceipt.findMany({
      where: { agencyId, date: { gte: start, lte: end } },
      select: { paymentMode: true, amount: true },
    }),
  ]);

  let officeCashTotal = 0;
  let officeOnlineTotal = 0;
  let officeCreditTotal = 0;
  for (const tx of officeTxns) {
    const mode = (tx.paymentMode || "CASH").toUpperCase();
    if (mode === "CASH") officeCashTotal += tx.amount;
    else if (mode === "CREDIT") officeCreditTotal += tx.amount;
    else officeOnlineTotal += tx.amount;
  }
  for (const rc of paymentReceipts) {
    const mode = (rc.paymentMode || "CASH").toUpperCase();
    if (mode === "CASH") officeCashTotal += rc.amount;
    else officeOnlineTotal += rc.amount;
  }

  const now = new Date();

  const saved = await prisma.$transaction(async (tx) => {
    const employeeChecks: CashierEmployeeCheckRecord[] = [];
    const empBreakdowns: Array<OnlinePaymentBreakdownItem[] | null> = [];
    const empDenoms: CashierDenominationEntry[][] = [];

    let totalCashCollected = 0;
    let totalOnlinePayment = 0;
    let totalUdhari = 0;
    let pendingAmountTotal = 0;
    let totalCollection = 0;
    let grandExpected = 0;
    let cashOnHand = 0;
    let shortageAmount = 0;
    let excessAmount = 0;

    for (const emp of existingClosing.employeeClosings) {
      const upd = updateMap.get(emp.id);
      const baseEmp = managerSnapshot.employees.find((b) => b.employeeClosingId === emp.id);

      const finalDenoms = upd ? parseDenominations(upd.cashDenominations) : parseDenominations(emp.cashDenominations);
      const denomTotal = round2(finalDenoms.reduce((s, d) => s + d.total, 0));

      const finalBreakdown = upd
        ? (upd.onlineBreakdown ?? []).filter((i) => i.amount > 0 || (i.systemAmount ?? 0) > 0)
        : (parseSavedOnlineBreakdown(emp.onlineBreakdown) ?? []);

      const finalOnline = upd
        ? round2(finalBreakdown.reduce((s, i) => s + (Number(i.amount) || 0), 0) || upd.onlineAmount)
        : round2(emp.onlineAmount);

      const finalActualCash = upd
        ? round2(upd.actualCashGiven > 0 || denomTotal === 0 ? upd.actualCashGiven : denomTotal)
        : round2(emp.actualCashGiven);

      const finalUdhari = upd ? round2(upd.udhariAmount) : round2(emp.udhariAmount);
      const finalPending = upd ? round2(upd.pendingAmount) : round2(emp.pendingAmount);

      // Keep cashCollected synced when cashier updates actualCashGiven or explicit cashCollected
      const finalCashCollected = upd
        ? round2(
            upd.cashCollected !== undefined
              ? upd.cashCollected
              : diffClose(finalActualCash, emp.actualCashGiven)
              ? finalActualCash
              : emp.cashCollected
          )
        : round2(emp.cashCollected);

      const expectedCash = round2(emp.expectedTotal - finalOnline - finalUdhari);
      const empShortage = expectedCash > finalActualCash ? round2(expectedCash - finalActualCash) : 0;
      const empExcess = finalActualCash > expectedCash ? round2(finalActualCash - expectedCash) : 0;

      const empEdited = baseEmp
        ? diffClose(finalActualCash, baseEmp.actualCashGiven) ||
          diffClose(finalOnline, baseEmp.onlineAmount) ||
          diffClose(finalUdhari, baseEmp.udhariAmount) ||
          diffClose(finalPending, baseEmp.pendingAmount) ||
          finalBreakdown.some((item) => {
            const prev = baseEmp.onlineBreakdown.find((b) => b.mode.toLowerCase() === item.mode.toLowerCase());
            return diffClose(item.amount, prev?.amount ?? 0);
          })
        : false;

      const empVerified = upd ? Boolean(upd.cashierVerified) : emp.cashierVerified;

      await tx.dailyClosingEmployee.update({
        where: { id: emp.id },
        data: {
          actualCashGiven: finalActualCash,
          cashCollected: finalCashCollected,
          cashDenominations: finalDenoms as any,
          onlineAmount: finalOnline,
          onlineBreakdown: finalBreakdown as any,
          udhariAmount: finalUdhari,
          pendingAmount: finalPending,
          shortageAmount: empShortage,
          excessAmount: empExcess,
          cashierVerified: empVerified,
          cashierVerifiedById: empVerified ? session.userId : null,
          cashierVerifiedAt: empVerified ? now : null,
          cashierEdited: empEdited,
          cashierNotes: upd?.cashierNotes ?? emp.cashierNotes,
        },
      });

      totalCashCollected += finalCashCollected;
      totalOnlinePayment += finalOnline;
      totalUdhari += finalUdhari;
      pendingAmountTotal += finalPending;
      totalCollection += finalCashCollected + finalOnline;
      grandExpected += emp.expectedTotal;
      cashOnHand += finalActualCash;
      shortageAmount += empShortage;
      excessAmount += empExcess;

      empBreakdowns.push(finalBreakdown);
      empDenoms.push(finalDenoms);

      employeeChecks.push({
        employeeClosingId: emp.id,
        employeeId: emp.deliveryBoyId,
        employeeName: emp.deliveryBoy.name,
        isOfficeSale: emp.isOfficeSale,
        verified: empVerified,
        edited: empEdited,
        actualCashGiven: finalActualCash,
        cashCollected: finalCashCollected,
        onlineAmount: finalOnline,
        udhariAmount: finalUdhari,
        pendingAmount: finalPending,
        expectedTotal: round2(emp.expectedTotal),
        shortageAmount: empShortage,
        excessAmount: empExcess,
        onlineBreakdown: finalBreakdown,
        cashDenominations: finalDenoms,
        note: upd?.cashierNotes ?? emp.cashierNotes ?? null,
      });
    }

    const masterBreakdown = aggregateOnlineBreakdowns(empBreakdowns);
    const masterDenoms = aggregateDenominationLists(empDenoms);
    const verifiedExpectedCash = round2(grandExpected - totalOnlinePayment - totalUdhari);
    const hasOfficeRow = existingClosing.employeeClosings.some((e) => e.isOfficeSale);

    // Avoid double counting if Office Sales were already closed inside DailyClosingEmployee
    const effectiveOfficeCash = hasOfficeRow ? 0 : round2(officeCashTotal);
    const effectiveOfficeOnline = hasOfficeRow ? 0 : round2(officeOnlineTotal);
    const effectiveOfficeCredit = hasOfficeRow ? 0 : round2(officeCreditTotal);

    const grandVerifiedTotal = round2(
      cashOnHand +
        totalOnlinePayment +
        totalUdhari +
        effectiveOfficeCash +
        effectiveOfficeOnline +
        effectiveOfficeCredit
    );

    const newCashierStatus: CashierClosingStatus = anyEditDetected
      ? "CASHIER_EDITED"
      : "CASHIER_VERIFIED";

    await tx.dailyClosing.update({
      where: { id: existingClosing.id },
      data: {
        totalCashCollected: round2(totalCashCollected),
        totalOnlinePayment: round2(totalOnlinePayment),
        onlineBreakdown: masterBreakdown as any,
        cashDenominations: masterDenoms as any,
        totalUdhari: round2(totalUdhari),
        totalCollection: round2(totalCollection),
        pendingAmount: round2(pendingAmountTotal),
        cashOnHand: round2(cashOnHand),
        shortageAmount: round2(shortageAmount),
        excessAmount: round2(excessAmount),
        cashierStatus: newCashierStatus,
        cashierVerifiedById: session.userId,
        cashierVerifiedAt: now,
        cashierNotes: payload.cashierNotes?.trim() || payload.editReason?.trim() || null,
      },
    });

    const report = await tx.cashierVerificationReport.upsert({
      where: { dailyClosingId: existingClosing.id },
      create: {
        agencyId,
        dailyClosingId: existingClosing.id,
        date: existingClosing.date,
        dateKey,
        verifiedCashOnHand: round2(cashOnHand),
        verifiedExpectedCash,
        verifiedOnlineTotal: round2(totalOnlinePayment),
        verifiedUdhariTotal: round2(totalUdhari),
        verifiedPendingTotal: round2(pendingAmountTotal),
        officeCashTotal: round2(officeCashTotal),
        officeOnlineTotal: round2(officeOnlineTotal),
        officeCreditTotal: round2(officeCreditTotal),
        grandVerifiedTotal,
        shortageAmount: round2(shortageAmount),
        excessAmount: round2(excessAmount),
        cashDenominations: masterDenoms as any,
        onlineBreakdown: masterBreakdown as any,
        paymentMethodChecks: payload.paymentMethodChecks as any,
        employeeChecks: employeeChecks as any,
        officeChecks: (payload.officeChecks ?? {}) as any,
        managerSnapshot: managerSnapshot as any,
        hadEdits: anyEditDetected,
        editReason: payload.editReason?.trim() || null,
        status: "SUBMITTED",
        submittedById: session.userId,
        submittedAt: now,
        cashierNotes: payload.cashierNotes?.trim() || null,
      },
      update: {
        verifiedCashOnHand: round2(cashOnHand),
        verifiedExpectedCash,
        verifiedOnlineTotal: round2(totalOnlinePayment),
        verifiedUdhariTotal: round2(totalUdhari),
        verifiedPendingTotal: round2(pendingAmountTotal),
        officeCashTotal: round2(officeCashTotal),
        officeOnlineTotal: round2(officeOnlineTotal),
        officeCreditTotal: round2(officeCreditTotal),
        grandVerifiedTotal,
        shortageAmount: round2(shortageAmount),
        excessAmount: round2(excessAmount),
        cashDenominations: masterDenoms as any,
        onlineBreakdown: masterBreakdown as any,
        paymentMethodChecks: payload.paymentMethodChecks as any,
        employeeChecks: employeeChecks as any,
        officeChecks: (payload.officeChecks ?? {}) as any,
        managerSnapshot: managerSnapshot as any,
        hadEdits: anyEditDetected,
        editReason: payload.editReason?.trim() || null,
        status: "SUBMITTED",
        submittedById: session.userId,
        submittedAt: now,
        cashierNotes: payload.cashierNotes?.trim() || null,
        managerReviewedById: null,
        managerReviewedAt: null,
        managerNote: null,
      },
    });

    return {
      reportId: report.id,
      hadEdits: anyEditDetected,
      grandVerifiedTotal,
    };
  });

  await notifyRolesWithLink({
    agencyId,
    roles: ["MANAGER", "ADMIN"],
    type: saved.hadEdits ? "CASHIER_REPORT_EDITED" : "CASHIER_REPORT_SUBMITTED",
    title: saved.hadEdits
      ? `Cashier Edited & Verified Closing (${dateKey})`
      : `Cashier Verified & Submitted Closing (${dateKey})`,
    body: saved.hadEdits
      ? `Cashier ${session.name} edited mismatched figures and verified total ₹${saved.grandVerifiedTotal.toLocaleString("en-IN")} for ${dateKey}. Reason: ${payload.editReason || payload.cashierNotes || "Adjusted"}`
      : `Cashier ${session.name} verified cash and all payment methods (₹${saved.grandVerifiedTotal.toLocaleString("en-IN")}) for ${dateKey}.`,
    subPath: "/approvals?tab=cashier-reports",
    excludeUserId: session.userId,
  });

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/cashier");
  revalidatePath("/cashier/verification");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/manager/approvals");
  revalidatePath("/admin/approvals");
  revalidatePath("/admin/monthly-records");
  revalidatePath("/manager/monthly-records");

  return { success: true, ...saved };
}

export async function reviewCashierVerificationReport(payload: {
  reportId: string;
  action: "MANAGER_ACKNOWLEDGE" | "ADMIN_APPROVE" | "CORRECTION_NEEDED";
  note?: string;
}) {
  const session = await getAuthorizedSession("cashierVerification", "update");
  if (!session || !["MANAGER", "ADMIN"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  const report = await prisma.cashierVerificationReport.findFirst({
    where: { id: payload.reportId, agencyId },
    include: {
      dailyClosing: {
        include: { employeeClosings: true },
      },
      submittedBy: { select: { id: true, name: true, role: true } },
    },
  });

  if (!report) {
    return { error: "Cashier verification report not found" };
  }

  if (!["MANAGER_ACKNOWLEDGE", "ADMIN_APPROVE", "CORRECTION_NEEDED"].includes(payload.action)) {
    return { error: "Invalid review action" };
  }
  if (payload.action === "ADMIN_APPROVE" && session.role !== "ADMIN") {
    return { error: "Only Admin can give final approval" };
  }
  if (report.status === "ADMIN_APPROVED" && session.role !== "ADMIN") {
    return { error: "This report is already approved by the admin." };
  }
  if (payload.note != null && (typeof payload.note !== "string" || payload.note.length > 1000)) {
    return { error: "Note must be at most 1000 characters" };
  }

  const now = new Date();
  const note = payload.note?.trim() || null;

  if (payload.action === "CORRECTION_NEEDED" && !note) {
    return { error: "Please provide a correction remark for the Cashier" };
  }

  await prisma.$transaction(async (tx) => {
    if (payload.action === "CORRECTION_NEEDED") {
      await tx.cashierVerificationReport.update({
        where: { id: report.id },
        data: {
          status: "CORRECTION_NEEDED",
          ...(session.role === "MANAGER"
            ? {
                managerReviewedById: session.userId,
                managerReviewedAt: now,
                managerNote: note,
              }
            : {
                adminApprovedById: session.userId,
                adminApprovedAt: now,
                adminNote: note,
              }),
        },
      });
      await tx.dailyClosing.update({
        where: { id: report.dailyClosingId },
        data: { cashierStatus: "CORRECTION_NEEDED" },
      });
      return;
    }

    if (payload.action === "MANAGER_ACKNOWLEDGE") {
      await tx.cashierVerificationReport.update({
        where: { id: report.id },
        data: {
          status: "MANAGER_ACKNOWLEDGED",
          managerReviewedById: session.userId,
          managerReviewedAt: now,
          managerNote: note,
        },
      });
      return;
    }

    // ADMIN_APPROVE: also finalize DailyClosing if not yet finalized
    await tx.cashierVerificationReport.update({
      where: { id: report.id },
      data: {
        status: "ADMIN_APPROVED",
        adminApprovedById: session.userId,
        adminApprovedAt: now,
        adminNote: note,
      },
    });

    if (report.dailyClosing.status !== "APPROVED") {
      await tx.dailyClosing.update({
        where: { id: report.dailyClosingId },
        data: {
          status: "APPROVED",
          adminApprovedAt: now,
        },
      });

      for (const emp of report.dailyClosing.employeeClosings) {
        let advanceId = emp.salaryAdvanceId;
        if (emp.shortageAmount > 0 && !emp.salaryAdvanceId && !emp.isOfficeSale) {
          const advanceDate = report.dailyClosing.date;
          const advance = await tx.salaryAdvance.create({
            data: {
              employeeId: emp.deliveryBoyId,
              amount: emp.shortageAmount,
              recoveredAmount: 0,
              balanceAmount: emp.shortageAmount,
              advanceDate,
              reason: `Daily Closing Cash Shortage - ${advanceDate.toISOString().slice(0, 10)}`,
              notes: `Automatically added to delivery boy udhari from Cashier-verified Daily Closing shortage on ${advanceDate.toISOString().slice(0, 10)}.`,
              status: "PENDING",
              agencyId,
            },
          });
          advanceId = advance.id;

          await tx.salaryDrawing.create({
            data: {
              employeeId: emp.deliveryBoyId,
              type: "ADVANCE",
              amount: emp.shortageAmount,
              month: advanceDate.getMonth() + 1,
              year: advanceDate.getFullYear(),
              remarks: `Daily Closing Shortage: ₹${emp.shortageAmount.toFixed(0)} (${advanceDate.toISOString().slice(0, 10)})`,
              date: advanceDate,
              agencyId,
            },
          });
        }

        await tx.dailyClosingEmployee.update({
          where: { id: emp.id },
          data: {
            submissionStatus: "APPROVED",
            adminConfirmedAt: now,
            shortageAddedToUdhari: emp.shortageAmount > 0,
            salaryAdvanceId: advanceId,
          },
        });
      }
    }
  });

  if (payload.action === "CORRECTION_NEEDED") {
    await notifyRolesWithLink({
      agencyId,
      roles: ["CASHIER"],
      type: "CASHIER_REPORT_REVIEWED",
      title: `Cashier Report Needs Correction (${report.dateKey})`,
      body: `${session.name} marked the Cashier report for ${report.dateKey} as Correction Needed: ${note}`,
      subPath: `/verification?date=${report.dateKey}`,
      excludeUserId: session.userId,
    });
  } else {
    await notifyRolesWithLink({
      agencyId,
      roles: ["CASHIER", ...(payload.action === "ADMIN_APPROVE" ? (["MANAGER"] as const) : (["ADMIN"] as const))],
      type: "CASHIER_REPORT_REVIEWED",
      title:
        payload.action === "ADMIN_APPROVE"
          ? `Cashier Report Final Approved (${report.dateKey})`
          : `Manager Acknowledged Cashier Report (${report.dateKey})`,
      body:
        payload.action === "ADMIN_APPROVE"
          ? `Admin finalized the Cashier verification report for ${report.dateKey}.`
          : `Manager reviewed and acknowledged the Cashier verification report for ${report.dateKey}. Ready for Admin final approval.`,
      subPath: `/verification?date=${report.dateKey}`,
      excludeUserId: session.userId,
    });
  }

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/cashier");
  revalidatePath("/cashier/verification");
  revalidatePath("/admin/approvals");
  revalidatePath("/manager/approvals");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/delivery-boy/daily-closing");

  return { success: true };
}

export async function getCashierVerificationReportsList(): Promise<{
  reports: CashierVerificationReportDTO[];
  error?: string;
}> {
  const session = await getAuthorizedSession("cashierVerification", "read");
  if (!session || !["ADMIN", "MANAGER", "CASHIER"].includes(session.role) || !session.agencyId) {
    return { reports: [], error: "Unauthorized" };
  }

  const rows = await prisma.cashierVerificationReport.findMany({
    where: { agencyId: session.agencyId },
    include: {
      submittedBy: { select: { id: true, name: true } },
      managerReviewedBy: { select: { id: true, name: true } },
      adminApprovedBy: { select: { id: true, name: true } },
    },
    orderBy: [{ date: "desc" }, { submittedAt: "desc" }],
    take: 60,
  });

  return { reports: rows.map(serializeReport) };
}

