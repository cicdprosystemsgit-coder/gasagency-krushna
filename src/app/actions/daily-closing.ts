"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import {
  businessDate,
  firstError,
  money,
  nonNegativeFieldError,
  parseBoundedJson,
  payloadBoundsError,
} from "@/lib/validation/common";
import { notifyRolesWithLink } from "@/lib/server/notifications";
import {
  accumulateOnlineMode,
  accumulateDeliveryToProductMap,
  aggregateOnlineBreakdowns,
  buildPartialModeHintMap,
  extractOnlineFromOfficeTx,
  mapToSortedBreakdown,
  mergeWithStandardPaymentMethods,
  parseSavedOnlineBreakdown,
  resolveDeliveryPayment,
  type CylinderBreakdownItemData,
  type OnlinePaymentBreakdownItem,
  type PendingDeliveryDetailItem,
} from "@/lib/daily-closing-helpers";

export async function getDeliveryBoysForDate(dateStr: string) {
  const session = await getAuthorizedSession("dailyClosings", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const start = new Date(dateStr);
  start.setHours(0, 0, 0, 0);
  const end = new Date(dateStr);
  end.setHours(23, 59, 59, 999);

  const dateKey = dateStr.slice(0, 10);

  const [deliveries, tripLogsToday, cylinderClosingsToday] = await Promise.all([
    prisma.deliveryRecord.findMany({
      where: {
        agencyId: session.agencyId,
        date: { gte: start, lte: end },
      },
      include: {
        deliveredBy: {
          select: { id: true, name: true },
        },
        product: {
          select: { id: true, name: true, saleRate: true },
        },
        customer: {
          select: { type: true, customerCode: true, name: true, phone: true },
        },
      },
    }),
    prisma.vehicleTripLog.findMany({
      where: {
        agencyId: session.agencyId,
        isDeleted: false,
        date: { gte: start, lte: end },
      },
      include: {
        vehicle: {
          select: {
            id: true,
            vehicleNo: true,
            vehicleName: true,
            assignedToId: true,
            assignedTo: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
    }),
    prisma.cylinderClosing.findMany({
      where: {
        agencyId: session.agencyId,
        dateKey,
      },
      include: {
        deliveryBoy: { select: { id: true, name: true } },
      },
      orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const partialHints = await buildPartialModeHintMap(session.agencyId, start, end, deliveries);

  // Group by delivery boy
  const grouped: Record<string, {
    deliveryBoy: { id: string; name: string };
    totalDelivered: number;
    pendingQty: number;
    pendingAmount: number;
    pendingDetails: PendingDeliveryDetailItem[];
    returnedQty: number;
    cashCollected: number;
    onlineAmount: number;
    onlineBreakdownMap: Map<string, { count: number; amount: number }>;
    udhariAmount: number;
    products: Record<string, CylinderBreakdownItemData>;
  }> = {};

  for (const d of deliveries) {
    const boyId = d.deliveredById;
    if (!boyId || !d.deliveredBy) continue;
    if (!grouped[boyId]) {
      grouped[boyId] = {
        deliveryBoy: { id: d.deliveredBy.id, name: d.deliveredBy.name },
        totalDelivered: 0,
        pendingQty: 0,
        pendingAmount: 0,
        pendingDetails: [],
        returnedQty: 0,
        cashCollected: 0,
        onlineAmount: 0,
        onlineBreakdownMap: new Map(),
        udhariAmount: 0,
        products: {},
      };
    }

    const group = grouped[boyId];
    group.totalDelivered += d.deliveredQty;
    group.pendingQty += d.pendingQty;
    group.returnedQty += d.returnedQty;

    const resolved = resolveDeliveryPayment({ ...d, partialModeHint: partialHints.get(d.id) });

    group.cashCollected += resolved.cashVal;
    group.onlineAmount += resolved.onlineVal;
    group.udhariAmount += resolved.creditVal;
    group.pendingAmount += resolved.pendingVal;

    if (d.pendingQty > 0 || resolved.pendingVal > 0 || d.status === "PENDING") {
      group.pendingDetails.push({
        deliveryId: d.id,
        customerName: d.customer?.name || "Customer",
        productName: d.product?.name || "Cylinder",
        deliveredQty: d.deliveredQty,
        pendingQty: d.pendingQty,
        pendingAmount: resolved.pendingVal,
        paymentMode: resolved.modeLabel,
        status: d.status,
      });
    }

    accumulateOnlineMode(group.onlineBreakdownMap, resolved.onlineMode);
    accumulateDeliveryToProductMap(group.products, d, resolved);
  }

  // Check if any boys already have closed entries for this date
  const closedEntries = await prisma.dailyClosingEmployee.findMany({
    where: {
      agencyId: session.agencyId!,
      isOfficeSale: false,
      dailyClosing: {
        date: { gte: start, lte: end },
        agencyId: session.agencyId!,
      }
    },
    select: {
      id: true,
      deliveryBoyId: true,
      submissionStatus: true,
      actualCashGiven: true,
      onlineAmount: true,
      onlineBreakdown: true,
      cashDenominations: true,
      udhariAmount: true,
      shortageAmount: true,
      excessAmount: true,
      shortageAddedToUdhari: true,
      submittedAt: true,
      managerVerifiedAt: true,
      adminConfirmedAt: true,
      notes: true,
      returnedQty: true,
    }
  });
  const closedMap = new Map(closedEntries.map((e) => [e.deliveryBoyId, e]));

  // Ensure delivery boys who took vehicle trips or submitted cylinder closings also appear even if 0 deliveries logged yet
  for (const trip of tripLogsToday) {
    const boy = trip.vehicle?.assignedTo;
    if (!boy?.id) continue;
    if (!grouped[boy.id]) {
      grouped[boy.id] = {
        deliveryBoy: { id: boy.id, name: boy.name },
        totalDelivered: 0,
        pendingQty: 0,
        pendingAmount: 0,
        pendingDetails: [],
        returnedQty: 0,
        cashCollected: 0,
        onlineAmount: 0,
        onlineBreakdownMap: new Map(),
        udhariAmount: 0,
        products: {},
      };
    }
  }
  for (const cc of cylinderClosingsToday) {
    if (!cc.deliveryBoy?.id) continue;
    if (!grouped[cc.deliveryBoy.id]) {
      grouped[cc.deliveryBoy.id] = {
        deliveryBoy: { id: cc.deliveryBoy.id, name: cc.deliveryBoy.name },
        totalDelivered: 0,
        pendingQty: 0,
        pendingAmount: 0,
        pendingDetails: [],
        returnedQty: 0,
        cashCollected: 0,
        onlineAmount: 0,
        onlineBreakdownMap: new Map(),
        udhariAmount: 0,
        products: {},
      };
    }
  }

  // Group tripLogs & cylinderClosings per deliveryBoyId
  const tripsByBoy = new Map<string, typeof tripLogsToday>();
  for (const trip of tripLogsToday) {
    const boyId = trip.vehicle?.assignedToId;
    if (!boyId) continue;
    if (!tripsByBoy.has(boyId)) tripsByBoy.set(boyId, []);
    tripsByBoy.get(boyId)!.push(trip);
  }
  const closingsByBoy = new Map<string, typeof cylinderClosingsToday>();
  for (const cc of cylinderClosingsToday) {
    if (!closingsByBoy.has(cc.deliveryBoyId)) closingsByBoy.set(cc.deliveryBoyId, []);
    closingsByBoy.get(cc.deliveryBoyId)!.push(cc);
  }

  // Convert products record to array
  const result = Object.values(grouped).map(({ onlineBreakdownMap, ...g }) => {
    const entry = closedMap.get(g.deliveryBoy.id);
    const boyTrips = tripsByBoy.get(g.deliveryBoy.id) || [];
    const boyClosings = closingsByBoy.get(g.deliveryBoy.id) || [];
    const closingByTripId = new Map(
      boyClosings.filter((c) => c.tripLogId).map((c) => [c.tripLogId!, c])
    );

    const tripRows = boyTrips.map((t, idx) => {
      const tripNo = t.tripNumber || idx + 1;
      const matchedClosing =
        closingByTripId.get(t.id) || boyClosings.find((c) => (c.tripNumber || 1) === tripNo) || null;
      const isReturned = t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN";
      return {
        id: t.id,
        tripNumber: tripNo,
        tripStatus: t.tripStatus,
        vehicleNo: t.vehicle?.vehicleNo || "",
        loaded: t.cylindersLoaded,
        unsoldReturned: isReturned ? t.cylindersReturned : matchedClosing?.totalFilledReturned ?? 0,
        emptyReturned: isReturned ? t.cylindersDelivered : matchedClosing?.totalEmptyReturned ?? 0,
        damaged: matchedClosing?.totalDamaged ?? 0,
        closingStatus: matchedClosing?.status ?? "PENDING",
        closingId: matchedClosing?.id ?? null,
        departureTime: t.departureTime ? t.departureTime.toISOString() : null,
        returnTime: t.returnTime ? t.returnTime.toISOString() : null,
      };
    });

    const totalLoadedAllTrips =
      tripRows.length > 0
        ? tripRows.reduce((s, t) => s + t.loaded, 0)
        : boyClosings.reduce((s, c) => s + c.totalLoaded, 0);
    const closingEmptyTotal = boyClosings.reduce((s, c) => s + c.totalEmptyReturned, 0);
    const closingFilledTotal = boyClosings.reduce((s, c) => s + c.totalFilledReturned, 0);
    const closingDamagedTotal = boyClosings.reduce((s, c) => s + c.totalDamaged, 0);
    const tripEmptyTotal = boyTrips
      .filter((t) => t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN")
      .reduce((s, t) => s + t.cylindersDelivered, 0);
    const tripUnsoldTotal = boyTrips
      .filter((t) => t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN")
      .reduce((s, t) => s + t.cylindersReturned, 0);

    const syncedEmptyReturned = closingEmptyTotal > 0 ? closingEmptyTotal : tripEmptyTotal;
    const syncedFilledReturned = closingFilledTotal > 0 ? closingFilledTotal : tripUnsoldTotal;
    const effectiveReturnedQty =
      syncedEmptyReturned > 0 ? syncedEmptyReturned : g.returnedQty;

    const systemBreakdown = mapToSortedBreakdown(onlineBreakdownMap);
    const savedBreakdown = parseSavedOnlineBreakdown(entry?.onlineBreakdown);
    const mergedOnlineBreakdown = mergeWithStandardPaymentMethods(savedBreakdown, systemBreakdown);
    const effectiveOnlineAmount =
      savedBreakdown && entry
        ? entry.onlineAmount
        : g.onlineAmount;
    const expectedTotal = g.cashCollected + g.onlineAmount + g.udhariAmount;
    const effectiveCashCollected =
      savedBreakdown && entry
        ? Math.max(0, expectedTotal - effectiveOnlineAmount - g.udhariAmount)
        : g.cashCollected;

    return {
      ...g,
      cashCollected: effectiveCashCollected,
      onlineAmount: effectiveOnlineAmount,
      expectedTotal,
      returnedQty: effectiveReturnedQty,
      onlineBreakdown: mergedOnlineBreakdown,
      products: Object.values(g.products),
      alreadyClosed: entry?.submissionStatus === "APPROVED",
      submissionStatus: entry?.submissionStatus || "PENDING",
      employeeClosingId: entry?.id || null,
      actualCashGiven: entry?.actualCashGiven ?? 0,
      cashDenominations: (entry?.cashDenominations as any) ?? [],
      submittedNotes: entry?.notes ?? "",
      submittedReturnedQty: entry?.returnedQty ?? effectiveReturnedQty,
      shortageAmount: entry?.shortageAmount ?? 0,
      excessAmount: entry?.excessAmount ?? 0,
      shortageAddedToUdhari: entry?.shortageAddedToUdhari ?? false,
      submittedAt: entry?.submittedAt ? entry.submittedAt.toISOString() : null,
      managerVerifiedAt: entry?.managerVerifiedAt ? entry.managerVerifiedAt.toISOString() : null,
      adminConfirmedAt: entry?.adminConfirmedAt ? entry.adminConfirmedAt.toISOString() : null,
      tripsSummary: {
        tripCount: Math.max(tripRows.length, boyClosings.length),
        totalLoaded: totalLoadedAllTrips,
        totalUnsoldReturned: syncedFilledReturned,
        totalEmptyReturned: syncedEmptyReturned,
        totalDamaged: closingDamagedTotal,
        allTripsReturned:
          boyTrips.length > 0 &&
          boyTrips.every((t) => t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN"),
        verifiedClosingCount: boyClosings.filter(
          (c) => c.status === "VERIFIED_BY_GODOWN" || c.status === "CONFIRMED"
        ).length,
        totalClosingCount: boyClosings.length,
        trips: tripRows,
      },
    };
  });

  return { deliveryBoys: result };
}

export async function getOfficeStaffForDate(dateStr: string) {
  const session = await getAuthorizedSession("dailyClosings", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const start = new Date(dateStr);
  start.setHours(0, 0, 0, 0);
  const end = new Date(dateStr);
  end.setHours(23, 59, 59, 999);

  const transactions = await prisma.officeTransaction.findMany({
    where: {
      agencyId: session.agencyId,
      date: { gte: start, lte: end },
    },
    include: {
      addedBy: {
        select: { id: true, name: true },
      },
      product: {
        select: { id: true, name: true },
      },
    },
  });

  // Group by office staff (addedById)
  const grouped: Record<string, {
    deliveryBoyId: string;
    deliveryBoyName: string;
    cylinderBreakdown: any[];
    totalDelivered: number;
    pendingQty: number;
    returnedQty: number;
    cashCollected: number;
    onlineAmount: number;
    onlineBreakdownMap: Map<string, { count: number; amount: number }>;
    udhariAmount: number;
    kmBasedExtra: number;
    expectedTotal: number;
    actualCashGiven: number;
    notes: string;
    officeTransactionItems: {
      type: string;
      description: string | null;
      qty: number;
      unitRate: number;
      amount: number;
      paymentMode: string;
    }[];
  }> = {};

  for (const t of transactions) {
    const staffId = t.addedById;
    if (!staffId || !t.addedBy) continue;
    if (!grouped[staffId]) {
      grouped[staffId] = {
        deliveryBoyId: staffId,
        deliveryBoyName: t.addedBy.name,
        cylinderBreakdown: [],
        totalDelivered: 0,
        pendingQty: 0,
        returnedQty: 0,
        cashCollected: 0,
        onlineAmount: 0,
        onlineBreakdownMap: new Map(),
        udhariAmount: 0,
        kmBasedExtra: 0,
        expectedTotal: 0,
        actualCashGiven: 0,
        notes: "",
        officeTransactionItems: [],
      };
    }

    const group = grouped[staffId];
    group.totalDelivered += t.qty;

    const paymentMode = t.paymentMode || "CASH";
    const isCash = paymentMode === "CASH";
    const isCredit = paymentMode === "CREDIT";

    if (isCash) {
      group.cashCollected += t.amount;
    } else if (isCredit) {
      group.udhariAmount += t.amount;
    } else {
      group.onlineAmount += t.amount;
      accumulateOnlineMode(group.onlineBreakdownMap, extractOnlineFromOfficeTx(t));
    }

    group.expectedTotal += t.amount;
    group.officeTransactionItems.push({
      type: t.type,
      description: t.product?.name ?? t.description ?? "—",
      qty: t.qty,
      unitRate: t.unitRate,
      amount: t.amount,
      paymentMode: paymentMode,
    });
  }

  // Check if any have already closed entries for this date
  const closedEntries = await prisma.dailyClosingEmployee.findMany({
    where: {
      agencyId: session.agencyId!,
      isOfficeSale: true,
      dailyClosing: {
        date: { gte: start, lte: end },
        agencyId: session.agencyId!,
      }
    },
    select: {
      deliveryBoyId: true
    }
  });
  const closedStaffIds = new Set(closedEntries.map(e => e.deliveryBoyId));

  // Convert to array
  const result = Object.values(grouped).map(({ onlineBreakdownMap, ...g }) => ({
    ...g,
    onlineBreakdown: mergeWithStandardPaymentMethods(null, mapToSortedBreakdown(onlineBreakdownMap)),
    alreadyClosed: closedStaffIds.has(g.deliveryBoyId),
  }));

  return { officeStaff: result };
}

/** Online-payment breakdown rows: each amount must be a non-negative number. */
function breakdownAmountError(list: unknown): string | null {
  if (list == null) return null;
  if (!Array.isArray(list)) return "Invalid online payment breakdown";
  for (const row of list) {
    if (!row || typeof row !== "object") return "Invalid online payment breakdown";
    const err = nonNegativeFieldError(row as Record<string, unknown>, ["amount", "count"]);
    if (err) return `Online breakdown ${err}`;
  }
  return null;
}

/** Money / count fields of an employee closing row that must be ≥ 0. */
const EMP_NON_NEGATIVE = [
  "expectedTotal", "onlineAmount", "udhariAmount", "actualCashGiven", "totalDelivered",
  "pendingQty", "pendingAmount", "returnedQty", "cashCollected", "kmBasedExtra",
];

/**
 * Validates a closing payload: business date, notes length, non-negative
 * amounts, and every employee referenced belongs to this agency.
 */
async function employeeClosingsError(
  agencyId: string,
  date: unknown,
  notes: unknown,
  rows: Array<Record<string, unknown>>
): Promise<string | null> {
  const d = businessDate.safeParse(date);
  if (!d.success) return firstError(d.error);
  if (notes != null && (typeof notes !== "string" || notes.length > 1000)) return "Notes must be at most 1000 characters";
  if (rows.length > 300) return "Too many employee closings";

  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object") return "Invalid employee closing";
    const err = nonNegativeFieldError(row, EMP_NON_NEGATIVE);
    if (err) return err;
    if (typeof row.deliveryBoyId !== "string" || !row.deliveryBoyId) return "Employee is required for each closing";
    ids.add(row.deliveryBoyId);
  }
  if (ids.size > 0) {
    const found = await prisma.user.count({ where: { id: { in: [...ids] }, agencyId } });
    if (found !== ids.size) return "One or more employees were not found in your agency.";
  }
  return null;
}

export async function createDailyClosingWithEmployees(formDataJson: string) {
  const session = await getAuthorizedSession("dailyClosings", "create");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const bounded = parseBoundedJson(formDataJson);
  if (!bounded.ok) return { error: bounded.error };
  const payload = bounded.value as Record<string, any>;
  const { date, notes, employeeClosings, cashVerified } = payload;

  if (!date) return { error: "Date is required" };
  if (!employeeClosings || !Array.isArray(employeeClosings)) return { error: "Employee closings are required" };
  const closingError = await employeeClosingsError(session.agencyId, date, notes, employeeClosings);
  if (closingError) return { error: closingError };

  // Calculate master aggregates
  let totalDeliveries = 0;
  let totalCashCollected = 0;
  let totalOnlinePayment = 0;
  let totalUdhari = 0;
  let totalCollection = 0;
  let pendingDeliveries = 0;
  let returnedCylinders = 0;
  let kmBasedExtra = 0;
  let grandExpected = 0;
  let cashOnHand = 0;
  let shortageAmount = 0;
  let excessAmount = 0;

  const result = await prisma.$transaction(async (tx) => {
    // Check if daily closing already exists for this date and agency
    let closing = await tx.dailyClosing.findFirst({
      where: {
        agencyId: session.agencyId!,
        date: {
          gte: new Date(new Date(date).setHours(0,0,0,0)),
          lte: new Date(new Date(date).setHours(23,59,59,999)),
        }
      }
    });

    if (!closing) {
      // 1. Create the DailyClosing master if not exists
      closing = await tx.dailyClosing.create({
        data: {
          date: new Date(date),
          notes: notes || null,
          agencyId: session.agencyId!,
          status: "PENDING",
          cashVerified: !!cashVerified,
          cashVerifiedById: cashVerified ? session.userId : null,
          cashVerifiedAt: cashVerified ? new Date() : null,
        },
      });
    } else {
      // If closing exists, update the master attributes if provided
      closing = await tx.dailyClosing.update({
        where: { id: closing.id },
        data: {
          notes: notes !== undefined ? notes : closing.notes,
          cashVerified: cashVerified !== undefined ? !!cashVerified : closing.cashVerified,
          cashVerifiedById: cashVerified ? session.userId : (cashVerified === false ? null : closing.cashVerifiedById),
          cashVerifiedAt: cashVerified ? new Date() : (cashVerified === false ? null : closing.cashVerifiedAt),
        }
      });
    }

    // 2. Create or update employee closings
    for (const emp of employeeClosings) {
      const expectedTotal = emp.expectedTotal || 0;
      const expectedCash = expectedTotal - (emp.onlineAmount || 0) - (emp.udhariAmount || 0);
      const actualCash = emp.actualCashGiven || 0;
      const empShortage = expectedCash > actualCash ? expectedCash - actualCash : 0;
      const empExcess = actualCash > expectedCash ? actualCash - expectedCash : 0;

      // Check if this employee's closing record already exists
      const existingEmpClosing = await tx.dailyClosingEmployee.findFirst({
        where: {
          dailyClosingId: closing.id,
          deliveryBoyId: emp.deliveryBoyId,
          isOfficeSale: !!emp.isOfficeSale,
          agencyId: session.agencyId!,
        }
      });

      const empData = {
        cylinderBreakdown: emp.cylinderBreakdown || [],
        totalDelivered: emp.totalDelivered || 0,
        pendingQty: emp.pendingQty || 0,
        pendingAmount: emp.pendingAmount || 0,
        pendingDetails: emp.pendingDetails || [],
        returnedQty: emp.returnedQty || 0,
        udhariAmount: emp.udhariAmount || 0,
        cashCollected: emp.cashCollected || 0,
        onlineAmount: emp.onlineAmount || 0,
        onlineBreakdown: emp.onlineBreakdown || [],
        kmBasedExtra: emp.kmBasedExtra || 0,
        expectedTotal: expectedTotal,
        actualCashGiven: actualCash,
        cashDenominations: emp.cashDenominations || [],
        shortageAmount: empShortage,
        excessAmount: empExcess,
        notes: emp.notes || null,
        fetchedFromDeliveries: emp.fetchedFromDeliveries !== false,
        isOfficeSale: !!emp.isOfficeSale,
      };

      if (existingEmpClosing) {
        await tx.dailyClosingEmployee.update({
          where: { id: existingEmpClosing.id },
          data: {
            ...empData,
            editedByManagerId: session.userId,
            editedAt: new Date(),
          }
        });
      } else {
        await tx.dailyClosingEmployee.create({
          data: {
            ...empData,
            dailyClosingId: closing.id,
            deliveryBoyId: emp.deliveryBoyId,
            agencyId: session.agencyId!,
          },
        });
      }
    }

    // 3. Recalculate ALL aggregates for this date from the database rows
    const allEmpClosings = await tx.dailyClosingEmployee.findMany({
      where: {
        dailyClosingId: closing.id,
        agencyId: session.agencyId!,
      }
    });

    let totalDeliveries = 0;
    let totalCashCollected = 0;
    let totalOnlinePayment = 0;
    let totalUdhari = 0;
    let totalCollection = 0;
    let pendingDeliveries = 0;
    let pendingAmountTotal = 0;
    let returnedCylinders = 0;
    let kmBasedExtra = 0;
    let grandExpected = 0;
    let cashOnHand = 0;
    let shortageAmount = 0;
    let excessAmount = 0;
    const allEmpBreakdowns: Array<OnlinePaymentBreakdownItem[] | null> = [];

    for (const ec of allEmpClosings) {
      totalDeliveries += ec.totalDelivered;
      totalCashCollected += ec.cashCollected;
      totalOnlinePayment += ec.onlineAmount;
      totalUdhari += ec.udhariAmount;
      totalCollection += ec.cashCollected + ec.onlineAmount;
      pendingDeliveries += ec.pendingQty;
      pendingAmountTotal += ec.pendingAmount || 0;
      returnedCylinders += ec.returnedQty;
      kmBasedExtra += ec.kmBasedExtra;
      grandExpected += ec.expectedTotal;
      cashOnHand += ec.actualCashGiven;
      shortageAmount += ec.shortageAmount;
      excessAmount += ec.excessAmount;
      allEmpBreakdowns.push(parseSavedOnlineBreakdown(ec.onlineBreakdown));
    }

    const updatedClosing = await tx.dailyClosing.update({
      where: { id: closing.id },
      data: {
        totalDeliveries,
        totalCashCollected,
        totalOnlinePayment,
        onlineBreakdown: aggregateOnlineBreakdowns(allEmpBreakdowns) as any,
        totalUdhari,
        totalCollection,
        pendingDeliveries,
        pendingAmount: pendingAmountTotal,
        returnedCylinders,
        kmBasedExtra,
        grandExpected,
        cashOnHand,
        shortageAmount,
        excessAmount,
      },
    });

    return updatedClosing;
  });

  return { closing: result };
}

export async function updateDailyClosingEmployee(employeeClosingId: string, formDataJson: string) {
  const session = await getAuthorizedSession("dailyClosings", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const bounded = parseBoundedJson(formDataJson);
  if (!bounded.ok) return { error: bounded.error };
  const payload = bounded.value as Record<string, any>;
  const amountError = nonNegativeFieldError(payload, EMP_NON_NEGATIVE);
  if (amountError) return { error: amountError };
  const {
    cylinderBreakdown,
    totalDelivered,
    pendingQty,
    returnedQty,
    udhariAmount,
    cashCollected,
    onlineAmount,
    kmBasedExtra,
    expectedTotal,
    actualCashGiven,
    notes,
  } = payload;

  const expectedCash = (expectedTotal || 0) - (onlineAmount || 0) - (udhariAmount || 0);
  const actualCash = actualCashGiven || 0;
  const shortageAmount = expectedCash > actualCash ? expectedCash - actualCash : 0;
  const excessAmount = actualCash > expectedCash ? actualCash - expectedCash : 0;

  const result = await prisma.$transaction(async (tx) => {
    // 1. Fetch current employee closing to know previous shortage, salaryAdvanceId, and parent closing
    const existing = await tx.dailyClosingEmployee.findUnique({
      where: { id: employeeClosingId, agencyId: session.agencyId! },
      include: { dailyClosing: true },
    });
    if (!existing) throw new Error("Closing record not found");

    let newSalaryAdvanceId = existing.salaryAdvanceId;
    let shortageAddedToUdhari = existing.shortageAddedToUdhari;

    // Check if the closing or employee row is approved
    const isApproved = existing.dailyClosing.status === "APPROVED" || existing.submissionStatus === "APPROVED";

    if (isApproved && !existing.isOfficeSale) {
      const closingDate = existing.dailyClosing.date;

      if (shortageAmount > 0) {
        if (existing.salaryAdvanceId) {
          // Update existing SalaryAdvance amount
          await tx.salaryAdvance.update({
            where: { id: existing.salaryAdvanceId },
            data: {
              amount: shortageAmount,
              balanceAmount: shortageAmount,
              notes: `Daily Closing Cash Shortage updated by Admin on ${closingDate.toISOString().slice(0, 10)}.`,
            },
          });

          // Update corresponding SalaryDrawing if present
          await tx.salaryDrawing.updateMany({
            where: {
              employeeId: existing.deliveryBoyId,
              agencyId: session.agencyId!,
              date: closingDate,
              type: "ADVANCE",
            },
            data: {
              amount: shortageAmount,
              remarks: `Daily Closing Shortage: ₹${shortageAmount.toFixed(0)} (${closingDate.toISOString().slice(0, 10)}) [Admin Adjusted]`,
            },
          });
          shortageAddedToUdhari = true;
        } else {
          // Previously had no shortage advance, create one now
          const advance = await tx.salaryAdvance.create({
            data: {
              employeeId: existing.deliveryBoyId,
              amount: shortageAmount,
              recoveredAmount: 0,
              balanceAmount: shortageAmount,
              advanceDate: closingDate,
              reason: `Daily Closing Cash Shortage - ${closingDate.toISOString().slice(0, 10)}`,
              notes: `Automatically added to delivery boy udhari from Daily Closing cash shortage on ${closingDate.toISOString().slice(0, 10)} (Admin Adjusted).`,
              status: "PENDING",
              agencyId: session.agencyId!,
            },
          });
          newSalaryAdvanceId = advance.id;
          shortageAddedToUdhari = true;

          await tx.salaryDrawing.create({
            data: {
              employeeId: existing.deliveryBoyId,
              type: "ADVANCE",
              amount: shortageAmount,
              month: closingDate.getMonth() + 1,
              year: closingDate.getFullYear(),
              remarks: `Daily Closing Shortage: ₹${shortageAmount.toFixed(0)} (${closingDate.toISOString().slice(0, 10)}) [Admin Adjusted]`,
              date: closingDate,
              agencyId: session.agencyId!,
            },
          });
        }
      } else {
        // Shortage is now 0, but previously had an advance
        if (existing.salaryAdvanceId) {
          try {
            await tx.salaryAdvance.delete({
              where: { id: existing.salaryAdvanceId },
            });
          } catch {
            // Ignore if already deleted
          }

          try {
            await tx.salaryDrawing.deleteMany({
              where: {
                employeeId: existing.deliveryBoyId,
                agencyId: session.agencyId!,
                date: closingDate,
                type: "ADVANCE",
              },
            });
          } catch {
            // Ignore
          }

          newSalaryAdvanceId = null;
          shortageAddedToUdhari = false;
        }
      }
    }

    // 2. Update the employee closing row
    const empClosing = await tx.dailyClosingEmployee.update({
      where: { id: employeeClosingId, agencyId: session.agencyId! },
      data: {
        cylinderBreakdown: cylinderBreakdown || [],
        totalDelivered: totalDelivered || 0,
        pendingQty: pendingQty || 0,
        returnedQty: returnedQty || 0,
        udhariAmount: udhariAmount || 0,
        cashCollected: cashCollected || 0,
        onlineAmount: onlineAmount || 0,
        kmBasedExtra: kmBasedExtra || 0,
        expectedTotal: expectedTotal || 0,
        actualCashGiven: actualCash,
        onlineBreakdown: (payload.onlineBreakdown !== undefined ? payload.onlineBreakdown : (existing.onlineBreakdown ?? [])) as any,
        pendingAmount: payload.pendingAmount !== undefined ? (Number(payload.pendingAmount) || 0) : existing.pendingAmount,
        pendingDetails: (payload.pendingDetails !== undefined ? payload.pendingDetails : (existing.pendingDetails ?? [])) as any,
        cashDenominations: (payload.cashDenominations !== undefined ? payload.cashDenominations : (existing.cashDenominations ?? [])) as any,
        shortageAmount,
        excessAmount,
        salaryAdvanceId: newSalaryAdvanceId,
        shortageAddedToUdhari,
        notes: notes || null,
        editedByManagerId: session.userId,
        editedAt: new Date(),
      },
    });

    // 3. Query all sibling employee closings for this daily closing
    const allEmpClosings = await tx.dailyClosingEmployee.findMany({
      where: { dailyClosingId: empClosing.dailyClosingId },
    });

    // 4. Re-aggregate totals
    let totalDeliveries = 0;
    let totalCashCollected = 0;
    let totalOnlinePayment = 0;
    let totalUdhari = 0;
    let totalCollection = 0;
    let pendingDeliveries = 0;
    let pendingAmountTotal = 0;
    let returnedCylinders = 0;
    let kmBasedExtraTotal = 0;
    let grandExpected = 0;
    let cashOnHand = 0;
    let shortageAmountTotal = 0;
    let excessAmountTotal = 0;
    const allEmpBreakdowns: Array<OnlinePaymentBreakdownItem[] | null> = [];

    for (const emp of allEmpClosings) {
      totalDeliveries += emp.totalDelivered;
      totalCashCollected += emp.cashCollected;
      totalOnlinePayment += emp.onlineAmount;
      totalUdhari += emp.udhariAmount;
      totalCollection += emp.cashCollected + emp.onlineAmount;
      pendingDeliveries += emp.pendingQty;
      pendingAmountTotal += emp.pendingAmount || 0;
      returnedCylinders += emp.returnedQty;
      kmBasedExtraTotal += emp.kmBasedExtra;
      grandExpected += emp.expectedTotal;
      cashOnHand += emp.actualCashGiven;
      shortageAmountTotal += emp.shortageAmount;
      excessAmountTotal += emp.excessAmount;
      allEmpBreakdowns.push(parseSavedOnlineBreakdown(emp.onlineBreakdown));
    }

    // 5. Update parent daily closing
    await tx.dailyClosing.update({
      where: { id: empClosing.dailyClosingId },
      data: {
        totalDeliveries,
        totalCashCollected,
        totalOnlinePayment,
        onlineBreakdown: aggregateOnlineBreakdowns(allEmpBreakdowns) as any,
        totalUdhari,
        totalCollection,
        pendingDeliveries,
        pendingAmount: pendingAmountTotal,
        returnedCylinders,
        kmBasedExtra: kmBasedExtraTotal,
        grandExpected,
        cashOnHand,
        shortageAmount: shortageAmountTotal,
        excessAmount: excessAmountTotal,
      },
    });

    return empClosing;
  });

  revalidatePath("/admin/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/delivery-boy/daily-closing");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");
  revalidatePath("/stock");
  revalidatePath("/salaries");
  revalidatePath("/credit-ledger");

  return { success: true, employeeClosing: result };
}

export async function verifyCash(closingId: string, cashOnHand: number) {
  const session = await getAuthorizedSession("dailyClosings", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const closing = await prisma.dailyClosing.findUnique({
    where: { id: closingId, agencyId: session.agencyId! },
  });

  if (!closing) return { error: "Daily closing not found" };
  const cashParsed = money.safeParse(cashOnHand);
  if (!cashParsed.success) return { error: firstError(cashParsed.error) };
  cashOnHand = cashParsed.data;

  const expectedCash = closing.grandExpected - closing.totalOnlinePayment - closing.totalUdhari;
  const shortageAmount = expectedCash > cashOnHand ? expectedCash - cashOnHand : 0;
  const excessAmount = cashOnHand > expectedCash ? cashOnHand - expectedCash : 0;

  const updated = await prisma.dailyClosing.update({
    where: { id: closingId },
    data: {
      cashOnHand,
      shortageAmount,
      excessAmount,
      cashVerified: true,
      cashVerifiedById: session.userId,
      cashVerifiedAt: new Date(),
    },
  });

  return { success: true, closing: updated };
}

export async function getDailyClosingDetails(closingId: string) {
  const session = await getAuthorizedSession("dailyClosings", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const closing = await prisma.dailyClosing.findUnique({
    where: { id: closingId, agencyId: session.agencyId },
    include: {
      employeeClosings: {
        include: {
          deliveryBoy: {
            select: { id: true, name: true },
          },
        },
        orderBy: {
          deliveryBoy: { name: "asc" },
        },
      },
    },
  });

  return { closing };
}

// `_clientRole` is ignored: the approval level comes from the server session.
// (Trusting it let a MANAGER pass "ADMIN" and perform the final approval.)
export async function approveDailyClosing(id: string, _clientRole?: string) {
  const session = await getAuthorizedSession("dailyClosings", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) return { success: false };
  const role = session.role;

  const result = await prisma.$transaction(async (tx) => {
    const closing = await tx.dailyClosing.findUnique({
      where: { id, agencyId: session.agencyId! },
      include: { employeeClosings: true },
    });
    if (!closing) throw new Error("Closing not found");

    if (role === "ADMIN") {
      // 1. Mark DailyClosing as APPROVED — conditional, so a double submit
      //    cannot run the shortage → udhari payouts twice.
      const claimed = await tx.dailyClosing.updateMany({
        where: { id, agencyId: session.agencyId!, status: { not: "APPROVED" } },
        data: {
          status: "APPROVED",
          adminApprovedAt: new Date(),
        },
      });
      if (claimed.count !== 1) return closing.date;

      // 2. Mark all employee closings as APPROVED and adminConfirmedAt
      for (const emp of closing.employeeClosings) {
        let advanceId = emp.salaryAdvanceId;

        // If there is cash shortage, automatically add directly into that delivery boy's Udhari (Advance)!
        if (emp.shortageAmount > 0 && !emp.salaryAdvanceId && !emp.isOfficeSale) {
          const advanceDate = closing.date;
          const advance = await tx.salaryAdvance.create({
            data: {
              employeeId: emp.deliveryBoyId,
              amount: emp.shortageAmount,
              recoveredAmount: 0,
              balanceAmount: emp.shortageAmount,
              advanceDate: advanceDate,
              reason: `Daily Closing Cash Shortage - ${advanceDate.toISOString().slice(0, 10)}`,
              notes: `Automatically added to delivery boy udhari from Daily Closing cash shortage on ${advanceDate.toISOString().slice(0, 10)}.`,
              status: "PENDING",
              agencyId: session.agencyId!,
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
              agencyId: session.agencyId!,
            },
          });
        }

        await tx.dailyClosingEmployee.update({
          where: { id: emp.id },
          data: {
            submissionStatus: "APPROVED",
            adminConfirmedAt: new Date(),
            shortageAddedToUdhari: emp.shortageAmount > 0,
            salaryAdvanceId: advanceId,
          },
        });
      }

      // 3. Also sync CashierVerificationReport if present
      await tx.cashierVerificationReport.updateMany({
        where: { dailyClosingId: id },
        data: {
          status: "ADMIN_APPROVED",
          adminApprovedById: session.userId,
          adminApprovedAt: new Date(),
        },
      });
    } else {
      // MANAGER: Marks manager approval & verified by manager, forwards to Cashier & Admin
      await tx.dailyClosing.update({
        where: { id },
        data: {
          managerApprovedAt: new Date(),
          cashVerified: true,
          cashVerifiedById: session.userId,
          cashVerifiedAt: new Date(),
        },
      });

      await tx.dailyClosingEmployee.updateMany({
        where: { dailyClosingId: id },
        data: {
          submissionStatus: "VERIFIED_BY_MANAGER",
          managerVerifiedAt: new Date(),
        },
      });
    }

    return closing.date;
  });

  if (result) {
    const dateKey = result.toISOString().slice(0, 10);
    if (role === "MANAGER") {
      await notifyRolesWithLink({
        agencyId: session.agencyId,
        roles: ["CASHIER"],
        type: "CASHIER_READY",
        title: "Daily Closing Ready for Cashier Verification",
        body: `Manager approved the daily closing for ${dateKey}. Please verify cash denominations and all payment methods.`,
        subPath: `/verification?date=${dateKey}`,
        excludeUserId: session.userId,
      });
    } else if (role === "ADMIN") {
      await notifyRolesWithLink({
        agencyId: session.agencyId,
        roles: ["CASHIER", "MANAGER"],
        type: "CASHIER_REPORT_REVIEWED",
        title: "Daily Closing Finalized by Admin",
        body: `Admin approved and finalized the daily closing for ${dateKey}.`,
        subPath: `/daily-closing?date=${dateKey}`,
        excludeUserId: session.userId,
      });
    }
  }

  revalidatePath("/delivery-boy/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/cashier");
  revalidatePath("/cashier/verification");
  revalidatePath("/admin/approvals");
  revalidatePath("/manager/approvals");
  revalidatePath("/stock");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");
  revalidatePath("/salaries");
  revalidatePath("/credit-ledger");

  return { success: !!result };
}

// ─── Delivery Boy Closing Flow Actions ──────────────────────────────────────────

export async function getDeliveryBoyClosingForDate(dateStr?: string) {
  const session = await getAuthorizedSession("dailyClosings", "read");
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const selectedDate = dateStr || new Date().toISOString().slice(0, 10);
  const start = new Date(selectedDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(selectedDate);
  end.setHours(23, 59, 59, 999);

  // 1. Fetch delivery records for today
  const deliveries = await prisma.deliveryRecord.findMany({
    where: {
      agencyId: session.agencyId,
      deliveredById: session.userId,
      date: { gte: start, lte: end },
    },
    include: {
      product: {
        select: { id: true, name: true, saleRate: true },
      },
      customer: {
        select: { type: true, customerCode: true, name: true, phone: true },
      },
    },
  });

  const partialHints = await buildPartialModeHintMap(session.agencyId, start, end, deliveries);

  let totalDelivered = 0;
  let pendingQty = 0;
  let pendingAmount = 0;
  const pendingDetails: PendingDeliveryDetailItem[] = [];
  let returnedQty = 0;
  let cashCollected = 0;
  let onlineAmount = 0;
  let udhariAmount = 0;
  const onlineBreakdownMap = new Map<string, { count: number; amount: number }>();

  const productsMap: Record<string, CylinderBreakdownItemData> = {};

  for (const d of deliveries) {
    totalDelivered += d.deliveredQty;
    pendingQty += d.pendingQty;
    returnedQty += d.returnedQty;

    const resolved = resolveDeliveryPayment({ ...d, partialModeHint: partialHints.get(d.id) });

    cashCollected += resolved.cashVal;
    onlineAmount += resolved.onlineVal;
    udhariAmount += resolved.creditVal;
    pendingAmount += resolved.pendingVal;
    if (d.pendingQty > 0 || resolved.pendingVal > 0 || d.status === "PENDING") {
      pendingDetails.push({
        deliveryId: d.id,
        customerName: d.customer?.name || "Customer",
        productName: d.product?.name || "Cylinder",
        deliveredQty: d.deliveredQty,
        pendingQty: d.pendingQty,
        pendingAmount: resolved.pendingVal,
        paymentMode: resolved.modeLabel,
        status: d.status,
      });
    }
    accumulateOnlineMode(onlineBreakdownMap, resolved.onlineMode);
    accumulateDeliveryToProductMap(productsMap, d, resolved);
  }

  const expectedTotal = cashCollected + onlineAmount + udhariAmount;
  const systemOnlineBreakdown = mapToSortedBreakdown(onlineBreakdownMap);

  // 2. Check if a closing already exists
  const existingClosing = await prisma.dailyClosingEmployee.findFirst({
    where: {
      agencyId: session.agencyId,
      deliveryBoyId: session.userId,
      isOfficeSale: false,
      dailyClosing: {
        date: { gte: start, lte: end },
        agencyId: session.agencyId,
      },
    },
    include: {
      dailyClosing: {
        select: {
          id: true,
          status: true,
          managerApprovedAt: true,
          adminApprovedAt: true,
        },
      },
    },
  });

  // 3. Fetch delivery boy's current total pending advance / udhari balance
  const activeAdvances = await prisma.salaryAdvance.findMany({
    where: {
      agencyId: session.agencyId,
      employeeId: session.userId,
      status: { in: ["PENDING", "PARTIAL"] },
    },
    select: { balanceAmount: true },
  });
  const currentAdvanceBalance = activeAdvances.reduce((sum, a) => sum + (a.balanceAmount || 0), 0);

  const savedBreakdown = parseSavedOnlineBreakdown(existingClosing?.onlineBreakdown);
  const mergedOnlineBreakdown = mergeWithStandardPaymentMethods(savedBreakdown, systemOnlineBreakdown);
  const effectiveOnlineAmount =
    savedBreakdown && existingClosing ? existingClosing.onlineAmount : onlineAmount;
  const effectiveUdhariAmount =
    existingClosing ? existingClosing.udhariAmount : udhariAmount;
  const effectivePendingAmount =
    existingClosing && existingClosing.pendingAmount > 0 ? existingClosing.pendingAmount : pendingAmount;
  const effectiveExpectedCash = expectedTotal - effectiveOnlineAmount - effectiveUdhariAmount;
  const effectiveCashCollected = Math.max(0, effectiveExpectedCash);

  return {
    date: selectedDate,
    totalDelivered,
    pendingQty,
    pendingAmount: effectivePendingAmount,
    pendingDetails,
    returnedQty,
    cashCollected: effectiveCashCollected,
    onlineAmount: effectiveOnlineAmount,
    onlineBreakdown: mergedOnlineBreakdown,
    udhariAmount: effectiveUdhariAmount,
    expectedTotal,
    expectedCash: effectiveExpectedCash,
    products: Object.values(productsMap),
    existingClosing: existingClosing
      ? {
          id: existingClosing.id,
          dailyClosingId: existingClosing.dailyClosingId,
          submissionStatus: existingClosing.submissionStatus,
          actualCashGiven: existingClosing.actualCashGiven,
          onlineAmount: existingClosing.onlineAmount,
          udhariAmount: existingClosing.udhariAmount,
          pendingAmount: existingClosing.pendingAmount,
          onlineBreakdown: mergedOnlineBreakdown,
          cashDenominations: existingClosing.cashDenominations as any,
          shortageAmount: existingClosing.shortageAmount,
          excessAmount: existingClosing.excessAmount,
          notes: existingClosing.notes,
          shortageAddedToUdhari: existingClosing.shortageAddedToUdhari,
          submittedAt: existingClosing.submittedAt ? existingClosing.submittedAt.toISOString() : null,
          managerVerifiedAt: existingClosing.managerVerifiedAt ? existingClosing.managerVerifiedAt.toISOString() : null,
          adminConfirmedAt: existingClosing.adminConfirmedAt ? existingClosing.adminConfirmedAt.toISOString() : null,
          dailyClosingStatus: existingClosing.dailyClosing.status,
        }
      : null,
    currentAdvanceBalance,
  };
}

export async function submitDeliveryBoyClosing(payload: {
  date: string;
  actualCashGiven: number;
  cashDenominations?: any[];
  onlineBreakdown?: OnlinePaymentBreakdownItem[];
  onlineAmount?: number;
  udhariAmount?: number;
  pendingAmount?: number;
  returnedQty?: number;
  notes?: string;
}) {
  const session = await getAuthorizedSession("dailyClosings", "create");
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  const boundsError =
    payloadBoundsError(payload) ??
    nonNegativeFieldError(payload as Record<string, unknown>, [
      "actualCashGiven", "onlineAmount", "udhariAmount", "pendingAmount", "returnedQty",
    ]);
  if (boundsError) return { error: boundsError };
  const dateCheck = businessDate.safeParse(payload?.date);
  if (!dateCheck.success) return { error: firstError(dateCheck.error) };
  if (payload.notes != null && (typeof payload.notes !== "string" || payload.notes.length > 1000)) {
    return { error: "Notes must be at most 1000 characters" };
  }
  if (payload.returnedQty !== undefined && payload.returnedQty !== null && !Number.isInteger(Number(payload.returnedQty))) {
    return { error: "Returned quantity must be a whole number" };
  }
  const breakdownError = breakdownAmountError(payload.onlineBreakdown);
  if (breakdownError) return { error: breakdownError };

  const {
    date,
    actualCashGiven,
    cashDenominations,
    onlineBreakdown,
    onlineAmount: onlineOverride,
    udhariAmount: udhariOverride,
    pendingAmount: pendingOverride,
    returnedQty,
    notes,
  } = payload;
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);

  // Compute live stats for the delivery boy
  const deliveries = await prisma.deliveryRecord.findMany({
    where: {
      agencyId: session.agencyId,
      deliveredById: session.userId,
      date: { gte: start, lte: end },
    },
    include: {
      product: { select: { id: true, name: true, saleRate: true } },
      customer: { select: { name: true, type: true } },
    },
  });

  const partialHintsSub = await buildPartialModeHintMap(session.agencyId, start, end, deliveries);

  let totalDelivered = 0;
  let pendingQty = 0;
  let pendingAmount = 0;
  const pendingDetails: PendingDeliveryDetailItem[] = [];
  let computedReturned = 0;
  let cashCollected = 0;
  let systemOnlineAmount = 0;
  let udhariAmount = 0;
  const onlineBreakdownMap = new Map<string, { count: number; amount: number }>();

  const productsMap: Record<string, CylinderBreakdownItemData> = {};

  for (const d of deliveries) {
    totalDelivered += d.deliveredQty;
    pendingQty += d.pendingQty;
    computedReturned += d.returnedQty;

    const resolved = resolveDeliveryPayment({ ...d, partialModeHint: partialHintsSub.get(d.id) });

    cashCollected += resolved.cashVal;
    systemOnlineAmount += resolved.onlineVal;
    udhariAmount += resolved.creditVal;
    pendingAmount += resolved.pendingVal;
    if (d.pendingQty > 0 || resolved.pendingVal > 0 || d.status === "PENDING") {
      pendingDetails.push({
        deliveryId: d.id,
        customerName: d.customer?.name || "Customer",
        productName: d.product?.name || "Cylinder",
        deliveredQty: d.deliveredQty,
        pendingQty: d.pendingQty,
        pendingAmount: resolved.pendingVal,
        paymentMode: resolved.modeLabel,
        status: d.status,
      });
    }
    accumulateOnlineMode(onlineBreakdownMap, resolved.onlineMode);
    accumulateDeliveryToProductMap(productsMap, d, resolved);
  }

  const systemOnlineBreakdown = mapToSortedBreakdown(onlineBreakdownMap);
  const submittedBreakdown = parseSavedOnlineBreakdown(onlineBreakdown);
  const finalOnlineBreakdown = submittedBreakdown
    ? mergeWithStandardPaymentMethods(submittedBreakdown, systemOnlineBreakdown)
    : mergeWithStandardPaymentMethods(null, systemOnlineBreakdown);
  const onlineAmount = submittedBreakdown
    ? Math.round(finalOnlineBreakdown.reduce((s, i) => s + (Number(i.amount) || 0), 0) * 100) / 100
    : onlineOverride !== undefined
      ? Math.max(0, Number(onlineOverride) || 0)
      : systemOnlineAmount;

  const expectedTotal = cashCollected + systemOnlineAmount + udhariAmount;
  const effectiveUdhari = udhariOverride !== undefined ? Math.max(0, Number(udhariOverride) || 0) : udhariAmount;
  const effectivePendingAmount = pendingOverride !== undefined ? Math.max(0, Number(pendingOverride) || 0) : pendingAmount;
  const expectedCash = expectedTotal - onlineAmount - effectiveUdhari;
  const effectiveCashCollected = Math.max(0, expectedCash);
  const actualCash = Number(actualCashGiven) || 0;
  const shortageAmount = expectedCash > actualCash ? expectedCash - actualCash : 0;
  const excessAmount = actualCash > expectedCash ? actualCash - expectedCash : 0;

  const result = await prisma.$transaction(async (tx) => {
    // 1. Find or create master DailyClosing
    let closing = await tx.dailyClosing.findFirst({
      where: {
        agencyId: session.agencyId!,
        date: { gte: start, lte: end },
      },
    });

    if (!closing) {
      closing = await tx.dailyClosing.create({
        data: {
          date: new Date(date),
          agencyId: session.agencyId!,
          status: "PENDING",
        },
      });
    }

    // 2. Find or create DailyClosingEmployee
    let empClosing = await tx.dailyClosingEmployee.findFirst({
      where: {
        dailyClosingId: closing.id,
        deliveryBoyId: session.userId,
        isOfficeSale: false,
        agencyId: session.agencyId!,
      },
    });

    const empData = {
      cylinderBreakdown: Object.values(productsMap) as any,
      totalDelivered,
      pendingQty,
      pendingAmount: effectivePendingAmount,
      pendingDetails: pendingDetails as any,
      returnedQty: returnedQty !== undefined ? Number(returnedQty) : computedReturned,
      udhariAmount: effectiveUdhari,
      cashCollected: effectiveCashCollected,
      onlineAmount,
      onlineBreakdown: finalOnlineBreakdown as any,
      kmBasedExtra: 0,
      expectedTotal,
      actualCashGiven: actualCash,
      cashDenominations: cashDenominations || [],
      shortageAmount,
      excessAmount,
      notes: notes || null,
      fetchedFromDeliveries: true,
      isOfficeSale: false,
      submissionStatus: "SUBMITTED_TO_MANAGER",
      submittedAt: new Date(),
    };

    if (empClosing) {
      empClosing = await tx.dailyClosingEmployee.update({
        where: { id: empClosing.id },
        data: empData,
      });
    } else {
      empClosing = await tx.dailyClosingEmployee.create({
        data: {
          ...empData,
          dailyClosingId: closing.id,
          deliveryBoyId: session.userId,
          agencyId: session.agencyId!,
        },
      });
    }

    // 3. Recalculate daily closing master aggregates
    const allEmpClosings = await tx.dailyClosingEmployee.findMany({
      where: { dailyClosingId: closing.id },
    });

    let totalDeliveriesSum = 0;
    let totalCashCollectedSum = 0;
    let totalOnlinePaymentSum = 0;
    let totalUdhariSum = 0;
    let totalCollectionSum = 0;
    let pendingDeliveriesSum = 0;
    let pendingAmountSum = 0;
    let returnedCylindersSum = 0;
    let grandExpectedSum = 0;
    let cashOnHandSum = 0;
    let shortageAmountSum = 0;
    let excessAmountSum = 0;
    const allEmpBreakdownsSub: Array<OnlinePaymentBreakdownItem[] | null> = [];

    for (const ec of allEmpClosings) {
      totalDeliveriesSum += ec.totalDelivered;
      totalCashCollectedSum += ec.cashCollected;
      totalOnlinePaymentSum += ec.onlineAmount;
      totalUdhariSum += ec.udhariAmount;
      totalCollectionSum += ec.cashCollected + ec.onlineAmount;
      pendingDeliveriesSum += ec.pendingQty;
      pendingAmountSum += ec.pendingAmount || 0;
      returnedCylindersSum += ec.returnedQty;
      grandExpectedSum += ec.expectedTotal;
      cashOnHandSum += ec.actualCashGiven;
      shortageAmountSum += ec.shortageAmount;
      excessAmountSum += ec.excessAmount;
      allEmpBreakdownsSub.push(parseSavedOnlineBreakdown(ec.onlineBreakdown));
    }

    await tx.dailyClosing.update({
      where: { id: closing.id },
      data: {
        totalDeliveries: totalDeliveriesSum,
        totalCashCollected: totalCashCollectedSum,
        totalOnlinePayment: totalOnlinePaymentSum,
        onlineBreakdown: aggregateOnlineBreakdowns(allEmpBreakdownsSub) as any,
        totalUdhari: totalUdhariSum,
        totalCollection: totalCollectionSum,
        pendingDeliveries: pendingDeliveriesSum,
        pendingAmount: pendingAmountSum,
        returnedCylinders: returnedCylindersSum,
        grandExpected: grandExpectedSum,
        cashOnHand: cashOnHandSum,
        shortageAmount: shortageAmountSum,
        excessAmount: excessAmountSum,
      },
    });

    return empClosing;
  });

  revalidatePath("/delivery-boy/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/stock");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");

  return { success: true, employeeClosing: result };
}

export async function managerVerifyEmployeeClosing(payload: {
  employeeClosingId: string;
  verifiedCash: number;
  cashDenominations?: any[];
  onlineBreakdown?: OnlinePaymentBreakdownItem[];
  onlineAmount?: number;
  udhariAmount?: number;
  addShortageToUdhari?: boolean;
  notes?: string;
}) {
  const session = await getAuthorizedSession("dailyClosings", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  const boundsError =
    payloadBoundsError(payload) ??
    nonNegativeFieldError(payload as Record<string, unknown>, ["verifiedCash", "onlineAmount", "udhariAmount"]) ??
    breakdownAmountError(payload?.onlineBreakdown);
  if (boundsError) return { error: boundsError };
  if (payload.notes != null && (typeof payload.notes !== "string" || payload.notes.length > 1000)) {
    return { error: "Notes must be at most 1000 characters" };
  }

  const {
    employeeClosingId,
    verifiedCash,
    cashDenominations,
    onlineBreakdown,
    onlineAmount,
    udhariAmount,
    addShortageToUdhari = true,
    notes,
  } = payload;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.dailyClosingEmployee.findUnique({
      where: { id: employeeClosingId, agencyId: session.agencyId! },
      include: { dailyClosing: true },
    });
    if (!existing) throw new Error("Closing record not found");

    const parsedBreakdown = parseSavedOnlineBreakdown(onlineBreakdown);
    const effectiveOnlineAmount = parsedBreakdown
      ? Math.round(parsedBreakdown.reduce((s, i) => s + (Number(i.amount) || 0), 0) * 100) / 100
      : onlineAmount !== undefined
        ? Math.max(0, Number(onlineAmount) || 0)
        : existing.onlineAmount;
    const effectiveUdhari = udhariAmount !== undefined ? Math.max(0, Number(udhariAmount) || 0) : existing.udhariAmount;

    const expectedCash = existing.expectedTotal - effectiveOnlineAmount - effectiveUdhari;
    const effectiveCashCollected = Math.max(0, expectedCash);
    const actualCash = Number(verifiedCash) || 0;
    const shortageAmount = expectedCash > actualCash ? expectedCash - actualCash : 0;
    const excessAmount = actualCash > expectedCash ? actualCash - expectedCash : 0;

    const updated = await tx.dailyClosingEmployee.update({
      where: { id: employeeClosingId },
      data: {
        onlineAmount: effectiveOnlineAmount,
        onlineBreakdown: (onlineBreakdown !== undefined ? onlineBreakdown : (existing.onlineBreakdown ?? [])) as any,
        udhariAmount: effectiveUdhari,
        cashCollected: effectiveCashCollected,
        actualCashGiven: actualCash,
        cashDenominations: (cashDenominations !== undefined ? cashDenominations : (existing.cashDenominations ?? [])) as any,
        shortageAmount,
        excessAmount,
        shortageAddedToUdhari: shortageAmount > 0 ? !!addShortageToUdhari : false,
        submissionStatus: "VERIFIED_BY_MANAGER",
        managerVerifiedAt: new Date(),
        editedByManagerId: session.userId,
        editedAt: new Date(),
        notes: notes !== undefined ? notes : existing.notes,
      },
    });

    // Mark dailyClosing master managerApprovedAt and cashVerified
    await tx.dailyClosing.update({
      where: { id: existing.dailyClosingId },
      data: {
        managerApprovedAt: new Date(),
        cashVerified: true,
        cashVerifiedById: session.userId,
        cashVerifiedAt: new Date(),
      },
    });

    // Re-aggregate master totals
    const allEmpClosings = await tx.dailyClosingEmployee.findMany({
      where: { dailyClosingId: existing.dailyClosingId },
    });

    let totalCashCollectedSum = 0;
    let totalOnlinePaymentSum = 0;
    let totalUdhariSum = 0;
    let totalCollectionSum = 0;
    let grandExpectedSum = 0;
    let cashOnHandSum = 0;
    let shortageAmountSum = 0;
    let excessAmountSum = 0;
    const allBreakdownsVerify: Array<OnlinePaymentBreakdownItem[] | null> = [];

    for (const ec of allEmpClosings) {
      totalCashCollectedSum += ec.cashCollected;
      totalOnlinePaymentSum += ec.onlineAmount;
      totalUdhariSum += ec.udhariAmount;
      totalCollectionSum += ec.cashCollected + ec.onlineAmount;
      grandExpectedSum += ec.expectedTotal;
      cashOnHandSum += ec.actualCashGiven;
      shortageAmountSum += ec.shortageAmount;
      excessAmountSum += ec.excessAmount;
      allBreakdownsVerify.push(parseSavedOnlineBreakdown(ec.onlineBreakdown));
    }

    await tx.dailyClosing.update({
      where: { id: existing.dailyClosingId },
      data: {
        totalCashCollected: totalCashCollectedSum,
        totalOnlinePayment: totalOnlinePaymentSum,
        onlineBreakdown: aggregateOnlineBreakdowns(allBreakdownsVerify) as any,
        totalUdhari: totalUdhariSum,
        totalCollection: totalCollectionSum,
        grandExpected: grandExpectedSum,
        cashOnHand: cashOnHandSum,
        shortageAmount: shortageAmountSum,
        excessAmount: excessAmountSum,
      },
    });

    return updated;
  });

  revalidatePath("/delivery-boy/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/stock");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");

  return { success: true, employeeClosing: result };
}

// Old/Simple compatibility export
export async function createDailyClosing(formData: FormData) {
  const session = await getAuthorizedSession("dailyClosings", "create");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) return { error: "Unauthorized" };

  const fields = Object.fromEntries(
    ["totalDeliveries", "totalCollection", "pendingDeliveries", "returnedCylinders", "cashOnHand"]
      .map((k) => [k, formData.get(k)])
  );
  const fieldError = nonNegativeFieldError(fields, Object.keys(fields));
  if (fieldError) return { error: fieldError };
  const dateParsed = businessDate.safeParse(formData.get("date") ?? "");
  if (!dateParsed.success) return { error: firstError(dateParsed.error) };
  const notes = (formData.get("notes") as string) || null;
  if (notes && notes.length > 1000) return { error: "Notes must be at most 1000 characters" };

  const totalDeliveries = Number(formData.get("totalDeliveries"));
  if (formData.get("totalDeliveries") == null || formData.get("totalDeliveries") === "") {
    return { error: "Total deliveries required" };
  }

  const closing = await prisma.dailyClosing.create({
    data: {
      date: dateParsed.data,
      totalDeliveries,
      totalCollection: Number(formData.get("totalCollection")) || 0,
      pendingDeliveries: Number(formData.get("pendingDeliveries")) || 0,
      returnedCylinders: Number(formData.get("returnedCylinders")) || 0,
      cashOnHand: Number(formData.get("cashOnHand")) || 0,
      notes,
      agencyId: session.agencyId,
      status: "PENDING",
    },
  });
  return { closing };
}

