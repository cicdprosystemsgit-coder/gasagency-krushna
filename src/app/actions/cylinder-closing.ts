"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import {
  CylinderClosingStatus,
  CylinderFlowType,
  TripStatus,
} from "@/generated/prisma";
import {
  computeClosingAggregates,
  type AwaitingDeliveryBoyDTO,
  type CylinderClosingDTO,
  type CylinderClosingItemDTO,
  type CylinderClosingStatusType,
  type CylinderFlowTypeValue,
  type ReturnHandoffPayload,
} from "@/lib/cylinder-closing-helpers";
import { createNotification } from "@/lib/server/notifications";
import { getRoleDashboardPrefix } from "@/lib/notification-link";
import { payloadBoundsError } from "@/lib/validation/common";

function normalizeDateBounds(dateStr: string) {
  const cleanKey = dateStr.slice(0, 10);
  const start = new Date(`${cleanKey}T00:00:00.000`);
  const end = new Date(`${cleanKey}T23:59:59.999`);
  return { cleanKey, start, end };
}

function revalidateCylinderClosingPaths() {
  const paths = [
    "/delivery-boy",
    "/delivery-boy/cylinder-closing",
    "/godown-keeper/cylinder-closing",
    "/manager/cylinder-closing",
    "/admin/cylinder-closing",
    "/admin/daily-closing",
    "/manager/daily-closing",
    "/godown-keeper/godown",
    "/manager/godown",
    "/admin/godown",
    "/godown-keeper/stock",
    "/manager/stock",
    "/admin/stock",
    "/staff/stock",
    "/admin/daily-sheet",
    "/manager/daily-sheet",
    "/godown-keeper/daily-sheet",
    "/stock",
  ];
  for (const p of paths) revalidatePath(p);
}

async function notifyUsersByRoles(params: {
  agencyId: string;
  roles: Array<"GODOWN_KEEPER" | "MANAGER" | "ADMIN" | "DELIVERY_BOY">;
  userIds?: string[];
  type: "DAILY_SUMMARY" | "DAILY_SUMMARY_REVIEWED" | "DELIVERY_FULFILLED";
  title: string;
  body: string;
}) {
  try {
    const users = params.userIds?.length
      ? await prisma.user.findMany({
          where: { id: { in: params.userIds }, agencyId: params.agencyId, isActive: true },
          select: { id: true, role: true },
        })
      : await prisma.user.findMany({
          where: { agencyId: params.agencyId, role: { in: params.roles }, isActive: true },
          select: { id: true, role: true },
        });

    for (const u of users) {
      const prefix = getRoleDashboardPrefix(u.role);
      const link = prefix ? `${prefix}/cylinder-closing` : "/cylinder-closing";
      await createNotification({
        agencyId: params.agencyId,
        userId: u.id,
        type: params.type,
        title: params.title,
        body: params.body,
        link,
      });
    }
  } catch {
    // Non-critical — never fail closing workflow due to notification dispatch
  }
}

function serializeClosing(c: any): CylinderClosingDTO {
  return {
    id: c.id,
    date: (c.date as Date).toISOString(),
    dateKey: c.dateKey,
    deliveryBoyId: c.deliveryBoyId,
    deliveryBoy: c.deliveryBoy,
    vehicleId: c.vehicleId ?? null,
    vehicle: c.vehicle ?? null,
    tripNumber: Number(c.tripNumber) || 1,
    tripLogId: c.tripLogId ?? null,
    tripLogIds: Array.isArray(c.tripLogIds) ? c.tripLogIds : [],
    totalLoaded: c.totalLoaded,
    totalDelivered: c.totalDelivered,
    totalPending: c.totalPending,
    totalFilledReturned: c.totalFilledReturned,
    totalEmptyReturned: c.totalEmptyReturned,
    totalDamaged: c.totalDamaged,
    filledVariance: c.filledVariance,
    emptyVariance: c.emptyVariance,
    status: c.status as CylinderClosingStatusType,
    deliveryBoyNotes: c.deliveryBoyNotes ?? null,
    submittedAt: c.submittedAt ? (c.submittedAt as Date).toISOString() : null,
    godownKeeperId: c.godownKeeperId ?? null,
    godownKeeper: c.godownKeeper ?? null,
    godownNotes: c.godownNotes ?? null,
    godownVerifiedAt: c.godownVerifiedAt ? (c.godownVerifiedAt as Date).toISOString() : null,
    confirmedById: c.confirmedById ?? null,
    confirmedBy: c.confirmedBy ?? null,
    confirmedByRole: c.confirmedByRole ?? null,
    adminManagerNotes: c.adminManagerNotes ?? null,
    confirmedAt: c.confirmedAt ? (c.confirmedAt as Date).toISOString() : null,
    lastEditedById: c.lastEditedById ?? null,
    lastEditedByRole: c.lastEditedByRole ?? null,
    lastEditedAt: c.lastEditedAt ? (c.lastEditedAt as Date).toISOString() : null,
    syncedToTripLogs: !!c.syncedToTripLogs,
    items: (c.items ?? []).map((it: any) => ({
      id: it.id,
      productId: it.productId,
      productName: it.productName,
      loadedQty: it.loadedQty,
      deliveredQty: it.deliveredQty,
      pendingQty: it.pendingQty,
      expectedEmptyQty: it.expectedEmptyQty,
      filledReturnQty: it.filledReturnQty,
      emptyReturnQty: it.emptyReturnQty,
      damagedQty: it.damagedQty,
      flowType: (it.flowType || "NORMAL") as CylinderFlowTypeValue,
      itemNotes: it.itemNotes || "",
      verifiedFilledQty: it.verifiedFilledQty,
      verifiedEmptyQty: it.verifiedEmptyQty,
      verifiedDamagedQty: it.verifiedDamagedQty,
      isVerifiedByGodown: !!it.isVerifiedByGodown,
      verifiedAt: it.verifiedAt ? (it.verifiedAt as Date).toISOString() : null,
      godownItemNotes: it.godownItemNotes ?? null,
      finalFilledQty: it.finalFilledQty,
      finalEmptyQty: it.finalEmptyQty,
      finalDamagedQty: it.finalDamagedQty,
    })),
  };
}

const FLOW_TYPES = new Set([
  "NORMAL", "UNSOLD_FILLED_RETURN", "NO_EMPTY_NC", "EXTRA_EMPTY_RECOVERY",
  "DAMAGED_LEAKAGE", "SWAPPED_PRODUCT", "SHORTAGE_MISSING",
]);
const QTY_FIELDS = [
  "loadedQty", "deliveredQty", "pendingQty", "expectedEmptyQty", "filledReturnQty", "emptyReturnQty",
  "damagedQty", "verifiedFilledQty", "verifiedEmptyQty", "verifiedDamagedQty",
  "finalFilledQty", "finalEmptyQty", "finalDamagedQty",
] as const;

/**
 * Validates a cylinder-closing payload before any business logic: structural
 * bounds, whole non-negative quantities, known flow types, note lengths, and
 * that every referenced product / trip / vehicle / delivery boy belongs to
 * the caller's agency.
 */
async function cylinderPayloadError(
  agencyId: string,
  payload: {
    items?: unknown;
    tripLogId?: string | null;
    tripLogIds?: string[];
    vehicleId?: string | null;
    deliveryBoyId?: string;
    tripNumber?: number;
    [k: string]: unknown;
  }
): Promise<string | null> {
  const structural = payloadBoundsError(payload, { maxNumber: 100_000 });
  if (structural) return structural;
  for (const key of ["deliveryBoyNotes", "godownNotes", "adminManagerNotes", "notes"]) {
    const v = payload[key];
    if (v != null && (typeof v !== "string" || v.length > 1000)) return "Notes must be at most 1000 characters";
  }
  if (payload.tripNumber != null && (!Number.isInteger(Number(payload.tripNumber)) || Number(payload.tripNumber) < 1 || Number(payload.tripNumber) > 50)) {
    return "Invalid trip number";
  }

  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length > 50) return "Too many product rows";
  const productIds = new Set<string>();
  for (const raw of items) {
    if (!raw || typeof raw !== "object") return "Invalid product row";
    const it = raw as Record<string, unknown>;
    if (typeof it.productId === "string" && it.productId) productIds.add(it.productId);
    for (const f of QTY_FIELDS) {
      const v = it[f];
      if (v === undefined || v === null || v === "") continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0) return "Quantities must be whole numbers and cannot be negative.";
    }
    if (it.flowType != null && it.flowType !== "" && !FLOW_TYPES.has(String(it.flowType))) return "Invalid flow type";
    for (const f of ["itemNotes", "godownItemNotes"]) {
      const v = it[f];
      if (v != null && (typeof v !== "string" || v.length > 500)) return "Row notes must be at most 500 characters";
    }
  }

  const tripIds = [...new Set([payload.tripLogId, ...(payload.tripLogIds ?? [])].filter((x): x is string => typeof x === "string" && !!x))];
  if (tripIds.length > 20) return "Too many trip references";

  const [products, trips, vehicle, boy] = await Promise.all([
    productIds.size ? prisma.product.count({ where: { id: { in: [...productIds] }, agencyId } }) : 0,
    tripIds.length ? prisma.vehicleTripLog.count({ where: { id: { in: tripIds }, agencyId } }) : 0,
    payload.vehicleId ? prisma.deliveryVehicle.count({ where: { id: payload.vehicleId, agencyId } }) : 1,
    payload.deliveryBoyId ? prisma.user.count({ where: { id: payload.deliveryBoyId, agencyId } }) : 1,
  ]);
  if (products !== productIds.size) return "One or more products were not found in your agency catalog.";
  if (trips !== tripIds.length) return "One or more trips were not found.";
  if (vehicle !== 1) return "Vehicle not found.";
  if (boy !== 1) return "Delivery boy not found.";
  return null;
}

function parseTripItemsJson(rawItems: unknown): any[] {
  if (typeof rawItems === "string") {
    try {
      const p = JSON.parse(rawItems);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(rawItems) ? (rawItems as any[]) : [];
}

function buildItemsSlice(params: {
  tripLogsSlice: Array<{
    id: string;
    tripNumber: number;
    tripStatus: string;
    items: unknown;
  }>;
  requestsSlice: Array<{ fulfilledItems: unknown }>;
  deliveriesSlice: Array<{
    productId: string;
    productName: string | null;
    deliveredQty: number;
    pendingQty: number;
    returnedQty: number;
    product?: { name: string } | null;
  }>;
}): CylinderClosingItemDTO[] {
  const productBucket = new Map<
    string,
    {
      productId: string;
      productName: string;
      loadedQty: number;
      deliveredQty: number;
      pendingQty: number;
      expectedEmptyQty: number;
      returnedFilledFromTrip: number;
      returnedEmptyFromTrip: number;
      hasTripReturnData: boolean;
    }
  >();

  const ensureBucket = (productId: string, productName: string) => {
    if (!productBucket.has(productId)) {
      productBucket.set(productId, {
        productId,
        productName,
        loadedQty: 0,
        deliveredQty: 0,
        pendingQty: 0,
        expectedEmptyQty: 0,
        returnedFilledFromTrip: 0,
        returnedEmptyFromTrip: 0,
        hasTripReturnData: false,
      });
    }
    return productBucket.get(productId)!;
  };

  if (params.tripLogsSlice.length > 0) {
    for (const trip of params.tripLogsSlice) {
      const tripItems = parseTripItemsJson(trip.items);
      const isReturned = trip.tripStatus === "RETURNED" || trip.tripStatus === "PARTIAL_RETURN";
      for (const it of tripItems) {
        if (!it?.productId) continue;
        const loaded = Number(it.loaded) || 0;
        const unsoldRet = Number(it.unsoldReturned) || 0;
        const emptyRet = Number(it.emptyReturned) || 0;
        if (loaded <= 0 && (!isReturned || (unsoldRet <= 0 && emptyRet <= 0))) continue;
        const b = ensureBucket(it.productId, it.productName || "Cylinder");
        b.loadedQty += loaded;
        if (isReturned) {
          b.hasTripReturnData = true;
          b.returnedFilledFromTrip += unsoldRet;
          b.returnedEmptyFromTrip += emptyRet;
        }
      }
    }
  } else if (params.requestsSlice.length > 0) {
    for (const req of params.requestsSlice) {
      const fItems = Array.isArray(req.fulfilledItems) ? (req.fulfilledItems as any[]) : [];
      for (const it of fItems) {
        if (!it?.productId) continue;
        const loaded = Number(it.loadedQty) || 0;
        if (loaded <= 0) continue;
        const b = ensureBucket(it.productId, it.productName || "Cylinder");
        b.loadedQty += loaded;
      }
    }
  }

  for (const d of params.deliveriesSlice) {
    const b = ensureBucket(d.productId, d.product?.name || d.productName || "Cylinder");
    b.deliveredQty += d.deliveredQty || 0;
    b.pendingQty += d.pendingQty || 0;
    b.expectedEmptyQty += d.returnedQty || 0;
  }

  return Array.from(productBucket.values()).map((b) => {
    const filledReturn = b.hasTripReturnData
      ? b.returnedFilledFromTrip
      : Math.max(0, b.loadedQty - b.deliveredQty);
    const emptyReturn = b.hasTripReturnData
      ? b.returnedEmptyFromTrip
      : b.expectedEmptyQty;
    const defaultFlow: CylinderFlowTypeValue =
      filledReturn > 0
        ? "UNSOLD_FILLED_RETURN"
        : b.deliveredQty > b.expectedEmptyQty
        ? "NO_EMPTY_NC"
        : "NORMAL";

    return {
      productId: b.productId,
      productName: b.productName,
      loadedQty: b.loadedQty,
      deliveredQty: b.deliveredQty,
      pendingQty: b.pendingQty,
      expectedEmptyQty: b.expectedEmptyQty,
      filledReturnQty: filledReturn,
      emptyReturnQty: emptyReturn,
      damagedQty: 0,
      flowType: defaultFlow,
      itemNotes: "",
      verifiedFilledQty: filledReturn,
      verifiedEmptyQty: emptyReturn,
      verifiedDamagedQty: 0,
      isVerifiedByGodown: false,
      verifiedAt: null,
      godownItemNotes: null,
      finalFilledQty: filledReturn,
      finalEmptyQty: emptyReturn,
      finalDamagedQty: 0,
    };
  });
}

/** Builds live auto-fetched per-trip and consolidated loaded/delivered/pending/empty baselines per delivery boy for a date. */
async function buildBoyLiveBaseline(
  agencyId: string,
  deliveryBoyId: string,
  dateStr: string
) {
  const { start, end } = normalizeDateBounds(dateStr);

  const [assignedVehicle, deliveries, fulfilledRequests] = await Promise.all([
    prisma.deliveryVehicle.findFirst({
      where: { agencyId, assignedToId: deliveryBoyId },
      select: { id: true, vehicleNo: true, vehicleName: true },
    }),
    prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        deliveredById: deliveryBoyId,
        date: { gte: start, lte: end },
      },
      include: {
        product: { select: { id: true, name: true, isCylinder: true } },
        customer: { select: { id: true, name: true, customerCode: true, type: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.deliveryCountRequest.findMany({
      where: {
        agencyId,
        requestedById: deliveryBoyId,
        status: "FULFILLED",
        date: { gte: start, lte: end },
      },
      select: { id: true, tripNumber: true, tripLogId: true, fulfilledItems: true, totalLoaded: true },
      orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const tripLogs = await prisma.vehicleTripLog.findMany({
    where: {
      agencyId,
      isDeleted: false,
      date: { gte: start, lte: end },
      ...(assignedVehicle
        ? {
            OR: [
              { vehicleId: assignedVehicle.id },
              { vehicle: { assignedToId: deliveryBoyId } },
            ],
          }
        : { vehicle: { assignedToId: deliveryBoyId } }),
    },
    include: {
      vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
    },
    orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
  });

  // Partition deliveries by tripLogId (falling back cleanly to chronological windows for legacy/unlinked deliveries)
  const deliveriesByTripId = new Map<string, typeof deliveries>();
  for (const t of tripLogs) deliveriesByTripId.set(t.id, []);

  const tripNumberById = new Map<string, number>();
  tripLogs.forEach((t, idx) => {
    tripNumberById.set(t.id, t.tripNumber || idx + 1);
  });

  for (const d of deliveries) {
    if (d.tripLogId && deliveriesByTripId.has(d.tripLogId)) {
      deliveriesByTripId.get(d.tripLogId)!.push(d);
    } else if (tripLogs.length === 1) {
      deliveriesByTripId.get(tripLogs[0].id)!.push(d);
    } else if (tripLogs.length > 1) {
      let matchedTrip = tripLogs[0];
      for (let i = tripLogs.length - 1; i >= 0; i--) {
        const anchor = tripLogs[i].departureTime || tripLogs[i].createdAt;
        if (d.createdAt >= anchor) {
          matchedTrip = tripLogs[i];
          break;
        }
      }
      deliveriesByTripId.get(matchedTrip.id)!.push(d);
    }
  }

  const mapDeliverySummaryRow = (d: (typeof deliveries)[number]) => {
    const resolvedTripId =
      d.tripLogId && tripNumberById.has(d.tripLogId) ? d.tripLogId : null;
    return {
      id: d.id,
      tripLogId: resolvedTripId,
      tripNumber: resolvedTripId ? tripNumberById.get(resolvedTripId)! : null,
      customerName: d.customer?.name || "Customer",
      customerCode: d.customer?.customerCode || null,
      customerType: d.customer?.type || "DOMESTIC",
      productId: d.productId,
      productName: d.product?.name || d.productName || "Cylinder",
      deliveredQty: d.deliveredQty,
      pendingQty: d.pendingQty,
      returnedQty: d.returnedQty,
      paymentMode: d.paymentMode,
      status: d.status,
    };
  };

  const tripsBaselines = tripLogs.map((t, idx) => {
    const tripNo = t.tripNumber || idx + 1;
    const tripDeliveries = deliveriesByTripId.get(t.id) || [];
    const reqSlice = fulfilledRequests.filter(
      (r) => r.tripLogId === t.id || (!r.tripLogId && (r.tripNumber || 1) === tripNo)
    );
    return {
      tripNumber: tripNo,
      tripLogId: t.id,
      tripStatus: t.tripStatus,
      cylindersLoaded: t.cylindersLoaded,
      cylindersReturned: t.cylindersReturned,
      cylindersDelivered: t.cylindersDelivered,
      departureTime: t.departureTime ? t.departureTime.toISOString() : null,
      returnTime: t.returnTime ? t.returnTime.toISOString() : null,
      items: buildItemsSlice({
        tripLogsSlice: [{ ...t, tripNumber: tripNo }],
        requestsSlice: reqSlice,
        deliveriesSlice: tripDeliveries,
      }),
      deliveriesSummary: tripDeliveries.slice().reverse().map(mapDeliverySummaryRow),
    };
  });

  const items = buildItemsSlice({
    tripLogsSlice: tripLogs.map((t, idx) => ({ ...t, tripNumber: t.tripNumber || idx + 1 })),
    requestsSlice: fulfilledRequests,
    deliveriesSlice: deliveries,
  });

  const vehicleInfo = tripLogs[0]?.vehicle || assignedVehicle || null;

  return {
    vehicle: vehicleInfo,
    tripLogs: tripLogs.map((t, idx) => ({
      id: t.id,
      tripNumber: t.tripNumber || idx + 1,
      tripStatus: t.tripStatus,
      cylindersLoaded: t.cylindersLoaded,
      cylindersReturned: t.cylindersReturned,
      cylindersDelivered: t.cylindersDelivered,
      departureTime: t.departureTime ? t.departureTime.toISOString() : null,
      returnTime: t.returnTime ? t.returnTime.toISOString() : null,
    })),
    tripLogIds: tripLogs.map((t) => t.id),
    items,
    tripsBaselines,
    deliveriesSummary: deliveries.slice().reverse().map(mapDeliverySummaryRow),
  };
}

export async function getDeliveryBoyCylinderClosingForDate(dateStr: string) {
  const session = await getAuthorizedSession("cylinderClosings", "read");
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const { cleanKey } = normalizeDateBounds(dateStr);

  const [baseline, existingClosingsForDate, pastClosings, products] = await Promise.all([
    buildBoyLiveBaseline(session.agencyId, session.userId, cleanKey),
    prisma.cylinderClosing.findMany({
      where: {
        agencyId: session.agencyId,
        deliveryBoyId: session.userId,
        dateKey: cleanKey,
      },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
    }),
    prisma.cylinderClosing.findMany({
      where: { agencyId: session.agencyId, deliveryBoyId: session.userId },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ date: "desc" }, { tripNumber: "desc" }, { createdAt: "desc" }],
      take: 40,
    }),
    prisma.product.findMany({
      where: { agencyId: session.agencyId, isDeleted: false, isActive: true },
      select: { id: true, name: true, isCylinder: true },
      orderBy: [{ isCylinder: "desc" }, { sortOrder: "asc" }],
    }),
  ]);

  const serializedForDate = existingClosingsForDate.map(serializeClosing);

  return {
    dateKey: cleanKey,
    baseline,
    existingClosing: serializedForDate[0] ?? null,
    existingClosings: serializedForDate,
    pastClosings: pastClosings.map(serializeClosing),
    products,
  };
}

export async function submitDeliveryBoyCylinderClosing(payload: {
  date: string;
  tripNumber?: number;
  tripLogId?: string | null;
  vehicleId?: string | null;
  tripLogIds?: string[];
  deliveryBoyNotes?: string;
  items: CylinderClosingItemDTO[];
}) {
  const session = await getAuthorizedSession("cylinderClosings", "create");
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  const payloadError = await cylinderPayloadError(session.agencyId, payload);
  if (payloadError) return { error: payloadError };

  const { cleanKey, start } = normalizeDateBounds(payload.date);
  const tripNumber = Math.max(1, Number(payload.tripNumber) || 1);
  const tripLogId = payload.tripLogId || payload.tripLogIds?.[0] || null;
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { error: "Please include at least one cylinder product row before submitting." };
  }

  for (const it of payload.items) {
    if (!it.productId) return { error: "Each row must have a valid product selected." };
    if (
      (Number(it.filledReturnQty) || 0) < 0 ||
      (Number(it.emptyReturnQty) || 0) < 0 ||
      (Number(it.damagedQty) || 0) < 0
    ) {
      return { error: "Return quantities cannot be negative." };
    }
  }

  const existing = await prisma.cylinderClosing.findUnique({
    where: {
      agencyId_deliveryBoyId_dateKey_tripNumber: {
        agencyId: session.agencyId,
        deliveryBoyId: session.userId,
        dateKey: cleanKey,
        tripNumber,
      },
    },
    select: { id: true, status: true },
  });

  if (existing && (existing.status === "VERIFIED_BY_GODOWN" || existing.status === "CONFIRMED")) {
    return {
      error: `Trip #${tripNumber} cylinder closing has already been verified by Godown Keeper and cannot be changed.`,
    };
  }

  const normalizedItems: CylinderClosingItemDTO[] = payload.items.map((it) => ({
    ...it,
    loadedQty: Math.max(0, Number(it.loadedQty) || 0),
    deliveredQty: Math.max(0, Number(it.deliveredQty) || 0),
    pendingQty: Math.max(0, Number(it.pendingQty) || 0),
    expectedEmptyQty: Math.max(0, Number(it.expectedEmptyQty) || 0),
    filledReturnQty: Math.max(0, Number(it.filledReturnQty) || 0),
    emptyReturnQty: Math.max(0, Number(it.emptyReturnQty) || 0),
    damagedQty: Math.max(0, Number(it.damagedQty) || 0),
    flowType: (it.flowType || "NORMAL") as CylinderFlowTypeValue,
    itemNotes: (it.itemNotes || "").trim(),
    verifiedFilledQty: Math.max(0, Number(it.filledReturnQty) || 0),
    verifiedEmptyQty: Math.max(0, Number(it.emptyReturnQty) || 0),
    verifiedDamagedQty: Math.max(0, Number(it.damagedQty) || 0),
    isVerifiedByGodown: false,
    finalFilledQty: Math.max(0, Number(it.filledReturnQty) || 0),
    finalEmptyQty: Math.max(0, Number(it.emptyReturnQty) || 0),
    finalDamagedQty: Math.max(0, Number(it.damagedQty) || 0),
  }));

  const aggregates = computeClosingAggregates(normalizedItems, "SUBMITTED_TO_GODOWN");
  const agencyId = session.agencyId;

  const saved = await prisma.$transaction(async (tx) => {
    let closingId = existing?.id;

    const effectiveTripIds = payload.tripLogIds?.length
      ? payload.tripLogIds
      : tripLogId
      ? [tripLogId]
      : [];

    if (closingId) {
      await tx.cylinderClosing.update({
        where: { id: closingId },
        data: {
          vehicleId: payload.vehicleId || null,
          tripNumber,
          tripLogId,
          tripLogIds: effectiveTripIds,
          ...aggregates,
          status: CylinderClosingStatus.SUBMITTED_TO_GODOWN,
          deliveryBoyNotes: payload.deliveryBoyNotes?.trim() || null,
          submittedAt: new Date(),
        },
      });
      await tx.cylinderClosingItem.deleteMany({ where: { closingId } });
    } else {
      const created = await tx.cylinderClosing.create({
        data: {
          date: start,
          dateKey: cleanKey,
          agencyId,
          deliveryBoyId: session.userId,
          vehicleId: payload.vehicleId || null,
          tripNumber,
          tripLogId,
          tripLogIds: effectiveTripIds,
          ...aggregates,
          status: CylinderClosingStatus.SUBMITTED_TO_GODOWN,
          deliveryBoyNotes: payload.deliveryBoyNotes?.trim() || null,
          submittedAt: new Date(),
        },
      });
      closingId = created.id;
    }

    await tx.cylinderClosingItem.createMany({
      data: normalizedItems.map((it) => ({
        closingId: closingId!,
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loadedQty,
        deliveredQty: it.deliveredQty,
        pendingQty: it.pendingQty,
        expectedEmptyQty: it.expectedEmptyQty,
        filledReturnQty: it.filledReturnQty,
        emptyReturnQty: it.emptyReturnQty,
        damagedQty: it.damagedQty,
        flowType: it.flowType as CylinderFlowType,
        itemNotes: it.itemNotes || null,
        verifiedFilledQty: it.filledReturnQty,
        verifiedEmptyQty: it.emptyReturnQty,
        verifiedDamagedQty: it.damagedQty,
        isVerifiedByGodown: false,
        finalFilledQty: it.filledReturnQty,
        finalEmptyQty: it.emptyReturnQty,
        finalDamagedQty: it.damagedQty,
      })),
    });

    return tx.cylinderClosing.findUnique({
      where: { id: closingId },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });
  });

  await notifyUsersByRoles({
    agencyId,
    roles: ["GODOWN_KEEPER"],
    type: "DAILY_SUMMARY",
    title: "Cylinder Closing Submitted",
    body: `${session.name || "Delivery Boy"} submitted cylinder closing for ${cleanKey} (${aggregates.totalFilledReturned} filled, ${aggregates.totalEmptyReturned} empty returned). Ready for product verification.`,
  });

  revalidateCylinderClosingPaths();
  return { success: true, closing: saved ? serializeClosing(saved) : null };
}

export async function getCylinderClosingsOverview(dateStr: string) {
  const session = await getAuthorizedSession("cylinderClosings", "read");
  if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  const { cleanKey, start, end } = normalizeDateBounds(dateStr);

  const [closings, activeDeliveryBoys, tripLogsForDate, deliveriesForDate, products] =
    await Promise.all([
      prisma.cylinderClosing.findMany({
        where: { agencyId },
        include: {
          deliveryBoy: { select: { id: true, name: true, phone: true } },
          vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
          godownKeeper: { select: { id: true, name: true } },
          confirmedBy: { select: { id: true, name: true, role: true } },
          items: { orderBy: { createdAt: "asc" } },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 60,
      }),
      prisma.user.findMany({
        where: { agencyId, role: "DELIVERY_BOY", isActive: true },
        select: {
          id: true,
          name: true,
          phone: true,
          assignedVehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.vehicleTripLog.findMany({
        where: { agencyId, isDeleted: false, date: { gte: start, lte: end } },
        select: { id: true, vehicleId: true, cylindersLoaded: true },
      }),
      prisma.deliveryRecord.findMany({
        where: { agencyId, date: { gte: start, lte: end } },
        select: { deliveredById: true },
      }),
      prisma.product.findMany({
        where: { agencyId, isDeleted: false, isActive: true },
        select: { id: true, name: true, isCylinder: true },
        orderBy: [{ isCylinder: "desc" }, { sortOrder: "asc" }],
      }),
    ]);

  const closingsForDate = closings.filter((c) => c.dateKey === cleanKey);
  const closedBoyKeys = new Set(
    closingsForDate.map((c) => `${c.deliveryBoyId}::${c.tripNumber || 1}`)
  );
  const closedTripLogIds = new Set(
    closingsForDate.flatMap((c) => {
      const arr = Array.isArray(c.tripLogIds) ? (c.tripLogIds as string[]) : [];
      return c.tripLogId ? [c.tripLogId, ...arr] : arr;
    })
  );
  const deliveredBoyIds = new Set(deliveriesForDate.map((d) => d.deliveredById));
  const tripVehicleIds = new Set(tripLogsForDate.map((t) => t.vehicleId));

  const awaitingCandidates = activeDeliveryBoys.filter(
    (boy) =>
      deliveredBoyIds.has(boy.id) ||
      (boy.assignedVehicle && tripVehicleIds.has(boy.assignedVehicle.id)) ||
      closingsForDate.some((c) => c.deliveryBoyId === boy.id)
  );

  const awaitingBoys: AwaitingDeliveryBoyDTO[] = [];
  for (const boy of awaitingCandidates) {
    const b = await buildBoyLiveBaseline(agencyId, boy.id, cleanKey);
    const vehicleLabel = b.vehicle
      ? `${b.vehicle.vehicleNo} · ${b.vehicle.vehicleName}`
      : boy.assignedVehicle
      ? `${boy.assignedVehicle.vehicleNo} · ${boy.assignedVehicle.vehicleName}`
      : null;

    if (b.tripsBaselines.length > 0) {
      for (const tb of b.tripsBaselines) {
        const isAlreadyClosed =
          closedTripLogIds.has(tb.tripLogId) ||
          closedBoyKeys.has(`${boy.id}::${tb.tripNumber}`);
        if (isAlreadyClosed) continue;
        const totals = computeClosingAggregates(tb.items, "PENDING");
        awaitingBoys.push({
          deliveryBoyId: boy.id,
          deliveryBoyName: boy.name,
          deliveryBoyPhone: boy.phone,
          vehicleId: b.vehicle?.id || boy.assignedVehicle?.id || null,
          vehicleLabel,
          tripNumber: tb.tripNumber,
          tripLogId: tb.tripLogId,
          tripLogIds: [tb.tripLogId],
          totalLoaded: totals.totalLoaded,
          totalDelivered: totals.totalDelivered,
          totalPending: totals.totalPending,
          expectedEmptyQty: tb.items.reduce((s, it) => s + it.expectedEmptyQty, 0),
          items: tb.items,
        });
      }
    } else if (!closedBoyKeys.has(`${boy.id}::1`)) {
      const totals = computeClosingAggregates(b.items, "PENDING");
      awaitingBoys.push({
        deliveryBoyId: boy.id,
        deliveryBoyName: boy.name,
        deliveryBoyPhone: boy.phone,
        vehicleId: b.vehicle?.id || boy.assignedVehicle?.id || null,
        vehicleLabel,
        tripNumber: 1,
        tripLogId: null,
        tripLogIds: b.tripLogIds,
        totalLoaded: totals.totalLoaded,
        totalDelivered: totals.totalDelivered,
        totalPending: totals.totalPending,
        expectedEmptyQty: b.items.reduce((s, it) => s + it.expectedEmptyQty, 0),
        items: b.items,
      });
    }
  }

  return {
    dateKey: cleanKey,
    closings: closings.map(serializeClosing),
    awaitingBoys,
    products,
  };
}

/** Syncs confirmed/final cylinder returns back into linked VehicleTripLog rows for live stock accuracy. */
async function syncClosingToTripLogsTx(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  closing: {
    id: string;
    agencyId: string;
    dateKey: string;
    vehicleId: string | null;
    tripNumber?: number;
    tripLogId?: string | null;
    tripLogIds: unknown;
    totalDamaged: number;
    filledVariance: number;
    emptyVariance: number;
  },
  items: CylinderClosingItemDTO[],
  stage: CylinderClosingStatusType
) {
  const { start, end } = normalizeDateBounds(closing.dateKey);
  const rawLinked = Array.isArray(closing.tripLogIds)
    ? (closing.tripLogIds as string[]).filter(Boolean)
    : [];
  const linkedIds = closing.tripLogId
    ? Array.from(new Set([closing.tripLogId, ...rawLinked]))
    : rawLinked;

  const tripLogs = linkedIds.length
    ? await tx.vehicleTripLog.findMany({
        where: { id: { in: linkedIds }, agencyId: closing.agencyId, isDeleted: false },
        orderBy: { createdAt: "asc" },
      })
    : closing.vehicleId
    ? await tx.vehicleTripLog.findMany({
        where: {
          vehicleId: closing.vehicleId,
          agencyId: closing.agencyId,
          isDeleted: false,
          date: { gte: start, lte: end },
          ...(closing.tripNumber ? { tripNumber: closing.tripNumber } : {}),
        },
        orderBy: { createdAt: "asc" },
      })
    : [];

  if (tripLogs.length === 0) return false;

  const isPartialReturn =
    closing.totalDamaged > 0 || closing.filledVariance !== 0 || closing.emptyVariance !== 0;
  const targetStatus = isPartialReturn ? TripStatus.PARTIAL_RETURN : TripStatus.RETURNED;

  if (tripLogs.length === 1) {
    const trip = tripLogs[0];
    const tripItems = items.map((it) => {
      const active =
        stage === "CONFIRMED"
          ? { filled: it.finalFilledQty, empty: it.finalEmptyQty }
          : { filled: it.verifiedFilledQty, empty: it.verifiedEmptyQty };
      return {
        productId: it.productId,
        productName: it.productName,
        loaded: it.loadedQty,
        unsoldReturned: active.filled,
        emptyReturned: active.empty,
      };
    });
    const sumFilled = tripItems.reduce((s, r) => s + r.unsoldReturned, 0);
    const sumEmpty = tripItems.reduce((s, r) => s + r.emptyReturned, 0);

    await tx.vehicleTripLog.update({
      where: { id: trip.id },
      data: {
        items: tripItems as any,
        cylindersReturned: sumFilled,
        cylindersDelivered: sumEmpty,
        tripStatus: targetStatus,
        returnTime: trip.returnTime || new Date(),
      },
    });
    return true;
  }

  // Multiple trips on same date: allocate remaining returns sequentially across trips
  const remainingFilled = new Map<string, number>();
  const remainingEmpty = new Map<string, number>();
  for (const it of items) {
    const filled = stage === "CONFIRMED" ? it.finalFilledQty : it.verifiedFilledQty;
    const empty = stage === "CONFIRMED" ? it.finalEmptyQty : it.verifiedEmptyQty;
    remainingFilled.set(it.productId, filled);
    remainingEmpty.set(it.productId, empty);
  }

  for (let idx = 0; idx < tripLogs.length; idx++) {
    const trip = tripLogs[idx];
    const isLast = idx === tripLogs.length - 1;
    const rawItems = Array.isArray(trip.items) ? (trip.items as any[]) : [];
    const seenProducts = new Set<string>();
    const updatedTripItems: any[] = [];

    for (const raw of rawItems) {
      if (!raw?.productId) continue;
      seenProducts.add(raw.productId);
      const loaded = Number(raw.loaded) || 0;
      const availF = remainingFilled.get(raw.productId) ?? 0;
      const availE = remainingEmpty.get(raw.productId) ?? 0;
      const assignF = isLast ? availF : Math.min(loaded, availF);
      const assignE = isLast ? availE : Math.min(loaded, availE);
      remainingFilled.set(raw.productId, Math.max(0, availF - assignF));
      remainingEmpty.set(raw.productId, Math.max(0, availE - assignE));
      updatedTripItems.push({
        productId: raw.productId,
        productName: raw.productName || "Cylinder",
        loaded,
        unsoldReturned: assignF,
        emptyReturned: assignE,
      });
    }

    if (isLast) {
      for (const it of items) {
        if (seenProducts.has(it.productId)) continue;
        const f = remainingFilled.get(it.productId) ?? 0;
        const e = remainingEmpty.get(it.productId) ?? 0;
        if (f > 0 || e > 0 || it.loadedQty > 0) {
          updatedTripItems.push({
            productId: it.productId,
            productName: it.productName,
            loaded: 0,
            unsoldReturned: f,
            emptyReturned: e,
          });
        }
      }
    }

    const sumFilled = updatedTripItems.reduce((s, r) => s + (Number(r.unsoldReturned) || 0), 0);
    const sumEmpty = updatedTripItems.reduce((s, r) => s + (Number(r.emptyReturned) || 0), 0);

    await tx.vehicleTripLog.update({
      where: { id: trip.id },
      data: {
        items: updatedTripItems as any,
        cylindersReturned: sumFilled,
        cylindersDelivered: sumEmpty,
        tripStatus: targetStatus,
        returnTime: trip.returnTime || new Date(),
      },
    });
  }

  return true;
}

export async function godownVerifyCylinderClosing(payload: {
  closingId: string;
  godownNotes?: string;
  items: CylinderClosingItemDTO[];
}) {
  const session = await getAuthorizedSession("cylinderClosings", "update");
  if (!session ||
    !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized" };
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { error: "Product verification rows are required." };
  }
  const payloadError = await cylinderPayloadError(session.agencyId, payload);
  if (payloadError) return { error: payloadError };

  const unverified = payload.items.filter((it) => !it.isVerifiedByGodown);
  if (unverified.length > 0) {
    return {
      error: `Please mark all products as verified (${unverified.length} product row(s) still unchecked).`,
    };
  }

  const agencyId = session.agencyId;
  const existing = await prisma.cylinderClosing.findFirst({
    where: { id: payload.closingId, agencyId },
    select: { id: true, status: true, dateKey: true, deliveryBoyId: true },
  });
  if (!existing) return { error: "Cylinder closing record not found." };
  if (existing.status === "CONFIRMED") {
    return { error: "This cylinder closing is already confirmed by Admin/Manager." };
  }

  const normalized: CylinderClosingItemDTO[] = payload.items.map((it) => ({
    ...it,
    loadedQty: Math.max(0, Number(it.loadedQty) || 0),
    deliveredQty: Math.max(0, Number(it.deliveredQty) || 0),
    pendingQty: Math.max(0, Number(it.pendingQty) || 0),
    expectedEmptyQty: Math.max(0, Number(it.expectedEmptyQty) || 0),
    filledReturnQty: Math.max(0, Number(it.filledReturnQty) || 0),
    emptyReturnQty: Math.max(0, Number(it.emptyReturnQty) || 0),
    damagedQty: Math.max(0, Number(it.damagedQty) || 0),
    verifiedFilledQty: Math.max(0, Number(it.verifiedFilledQty) || 0),
    verifiedEmptyQty: Math.max(0, Number(it.verifiedEmptyQty) || 0),
    verifiedDamagedQty: Math.max(0, Number(it.verifiedDamagedQty) || 0),
    isVerifiedByGodown: true,
    godownItemNotes: it.godownItemNotes?.trim() || null,
    finalFilledQty: Math.max(0, Number(it.verifiedFilledQty) || 0),
    finalEmptyQty: Math.max(0, Number(it.verifiedEmptyQty) || 0),
    finalDamagedQty: Math.max(0, Number(it.verifiedDamagedQty) || 0),
  }));

  const aggregates = computeClosingAggregates(normalized, "VERIFIED_BY_GODOWN");
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    await tx.cylinderClosingItem.deleteMany({ where: { closingId: existing.id } });
    await tx.cylinderClosingItem.createMany({
      data: normalized.map((it) => ({
        closingId: existing.id,
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loadedQty,
        deliveredQty: it.deliveredQty,
        pendingQty: it.pendingQty,
        expectedEmptyQty: it.expectedEmptyQty,
        filledReturnQty: it.filledReturnQty,
        emptyReturnQty: it.emptyReturnQty,
        damagedQty: it.damagedQty,
        flowType: (it.flowType || "NORMAL") as CylinderFlowType,
        itemNotes: it.itemNotes || null,
        verifiedFilledQty: it.verifiedFilledQty,
        verifiedEmptyQty: it.verifiedEmptyQty,
        verifiedDamagedQty: it.verifiedDamagedQty,
        isVerifiedByGodown: true,
        verifiedById: session.userId,
        verifiedAt: now,
        godownItemNotes: it.godownItemNotes || null,
        finalFilledQty: it.verifiedFilledQty,
        finalEmptyQty: it.verifiedEmptyQty,
        finalDamagedQty: it.verifiedDamagedQty,
      })),
    });

    const c = await tx.cylinderClosing.update({
      where: { id: existing.id },
      data: {
        ...aggregates,
        status: CylinderClosingStatus.VERIFIED_BY_GODOWN,
        godownKeeperId: session.userId,
        godownNotes: payload.godownNotes?.trim() || null,
        godownVerifiedAt: now,
        lastEditedById: session.userId,
        lastEditedByRole: session.role,
        lastEditedAt: now,
      },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });

    await tx.auditLog.create({
      data: {
        agencyId,
        userId: session.userId,
        action: "VERIFY",
        entityType: "CylinderClosing",
        entityId: existing.id,
        details: {
          dateKey: existing.dateKey,
          role: session.role,
          ...aggregates,
        },
      },
    });

    return c;
  });

  await notifyUsersByRoles({
    agencyId,
    roles: ["ADMIN", "MANAGER"],
    type: "DAILY_SUMMARY_REVIEWED",
    title: "Cylinder Closing Verified by Godown",
    body: `${updated.deliveryBoy.name}'s cylinder closing (${existing.dateKey}) was verified by ${session.name || "Godown Keeper"} and awaits Admin/Manager confirmation.`,
  });

  revalidateCylinderClosingPaths();
  return { success: true, closing: serializeClosing(updated) };
}

export async function confirmCylinderClosing(payload: {
  closingId: string;
  adminManagerNotes?: string;
  items: CylinderClosingItemDTO[];
}) {
  const session = await getAuthorizedSession("cylinderClosings", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Only Admin or Manager can confirm cylinder closings." };
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { error: "Product rows are required to confirm." };
  }
  const payloadError = await cylinderPayloadError(session.agencyId, payload);
  if (payloadError) return { error: payloadError };

  const agencyId = session.agencyId;
  const existing = await prisma.cylinderClosing.findFirst({
    where: { id: payload.closingId, agencyId },
    select: {
      id: true,
      agencyId: true,
      dateKey: true,
      vehicleId: true,
      tripNumber: true,
      tripLogId: true,
      tripLogIds: true,
      deliveryBoyId: true,
      godownKeeperId: true,
      syncedToTripLogs: true,
    },
  });
  if (!existing) return { error: "Cylinder closing record not found." };

  // Prevent changing cylinder values in DB before the Vehicle Return Entry form has been submitted
  if (!existing.syncedToTripLogs) {
    const rawLinked = Array.isArray(existing.tripLogIds)
      ? (existing.tripLogIds as string[]).filter(Boolean)
      : [];
    const linkedIds = existing.tripLogId
      ? Array.from(new Set([existing.tripLogId, ...rawLinked]))
      : rawLinked;
    const { start, end } = normalizeDateBounds(existing.dateKey);
    const hasPendingTrip = await prisma.vehicleTripLog.findFirst({
      where: {
        agencyId,
        isDeleted: false,
        ...(linkedIds.length > 0
          ? { id: { in: linkedIds } }
          : existing.vehicleId
          ? { vehicleId: existing.vehicleId, date: { gte: start, lte: end }, tripNumber: existing.tripNumber || 1 }
          : { id: "__none__" }),
      },
      select: { id: true },
    });

    if (hasPendingTrip) {
      return {
        error:
          "Please submit the Vehicle Return Entry form in Godown first. Cylinder closing syncs automatically once the Vehicle Return Entry form is submitted.",
        requiresReturnEntry: true,
      };
    }
  }

  const normalized: CylinderClosingItemDTO[] = payload.items.map((it) => ({
    ...it,
    loadedQty: Math.max(0, Number(it.loadedQty) || 0),
    deliveredQty: Math.max(0, Number(it.deliveredQty) || 0),
    pendingQty: Math.max(0, Number(it.pendingQty) || 0),
    expectedEmptyQty: Math.max(0, Number(it.expectedEmptyQty) || 0),
    filledReturnQty: Math.max(0, Number(it.filledReturnQty) || 0),
    emptyReturnQty: Math.max(0, Number(it.emptyReturnQty) || 0),
    damagedQty: Math.max(0, Number(it.damagedQty) || 0),
    verifiedFilledQty: Math.max(0, Number(it.verifiedFilledQty) || 0),
    verifiedEmptyQty: Math.max(0, Number(it.verifiedEmptyQty) || 0),
    verifiedDamagedQty: Math.max(0, Number(it.verifiedDamagedQty) || 0),
    isVerifiedByGodown: !!it.isVerifiedByGodown,
    finalFilledQty: Math.max(0, Number(it.finalFilledQty) || 0),
    finalEmptyQty: Math.max(0, Number(it.finalEmptyQty) || 0),
    finalDamagedQty: Math.max(0, Number(it.finalDamagedQty) || 0),
  }));

  const aggregates = computeClosingAggregates(normalized, "CONFIRMED");
  const now = new Date();

  const confirmed = await prisma.$transaction(async (tx) => {
    await tx.cylinderClosingItem.deleteMany({ where: { closingId: existing.id } });
    await tx.cylinderClosingItem.createMany({
      data: normalized.map((it) => ({
        closingId: existing.id,
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loadedQty,
        deliveredQty: it.deliveredQty,
        pendingQty: it.pendingQty,
        expectedEmptyQty: it.expectedEmptyQty,
        filledReturnQty: it.filledReturnQty,
        emptyReturnQty: it.emptyReturnQty,
        damagedQty: it.damagedQty,
        flowType: (it.flowType || "NORMAL") as CylinderFlowType,
        itemNotes: it.itemNotes || null,
        verifiedFilledQty: it.verifiedFilledQty,
        verifiedEmptyQty: it.verifiedEmptyQty,
        verifiedDamagedQty: it.verifiedDamagedQty,
        isVerifiedByGodown: it.isVerifiedByGodown,
        verifiedById: it.isVerifiedByGodown ? existing.godownKeeperId || session.userId : null,
        verifiedAt: it.verifiedAt ? new Date(it.verifiedAt) : it.isVerifiedByGodown ? now : null,
        godownItemNotes: it.godownItemNotes || null,
        finalFilledQty: it.finalFilledQty,
        finalEmptyQty: it.finalEmptyQty,
        finalDamagedQty: it.finalDamagedQty,
      })),
    });

    // Only re-sync existing trip logs in place if Return Entry already happened (never before Return Entry)
    const synced = existing.syncedToTripLogs
      ? await syncClosingToTripLogsTx(
          tx,
          {
            ...existing,
            totalDamaged: aggregates.totalDamaged,
            filledVariance: aggregates.filledVariance,
            emptyVariance: aggregates.emptyVariance,
          },
          normalized,
          "CONFIRMED"
        )
      : false;

    const updatedClosing = await tx.cylinderClosing.update({
      where: { id: existing.id },
      data: {
        ...aggregates,
        status: CylinderClosingStatus.CONFIRMED,
        confirmedById: session.userId,
        confirmedByRole: session.role,
        adminManagerNotes: payload.adminManagerNotes?.trim() || null,
        confirmedAt: now,
        lastEditedById: session.userId,
        lastEditedByRole: session.role,
        lastEditedAt: now,
        syncedToTripLogs: synced,
      },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });

    await tx.auditLog.create({
      data: {
        agencyId,
        userId: session.userId,
        action: "CONFIRM",
        entityType: "CylinderClosing",
        entityId: existing.id,
        details: {
          dateKey: existing.dateKey,
          confirmedByRole: session.role,
          syncedToTripLogs: synced,
          ...aggregates,
        },
      },
    });

    return updatedClosing;
  });

  const recipients = [existing.deliveryBoyId, existing.godownKeeperId].filter(
    (id): id is string => !!id
  );
  if (recipients.length > 0) {
    await notifyUsersByRoles({
      agencyId,
      roles: [],
      userIds: recipients,
      type: "DAILY_SUMMARY_REVIEWED",
      title: "Cylinder Closing Confirmed",
      body: `Cylinder closing for ${existing.dateKey} has been confirmed by ${session.name || session.role}.`,
    });
  }

  revalidateCylinderClosingPaths();
  return { success: true, closing: serializeClosing(confirmed) };
}

export async function editCylinderClosing(payload: {
  closingId: string;
  godownNotes?: string | null;
  adminManagerNotes?: string | null;
  items: CylinderClosingItemDTO[];
}) {
  const session = await getAuthorizedSession("cylinderClosings", "update");
  if (!session ||
    !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized" };
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { error: "At least one product row is required." };
  }
  const payloadError = await cylinderPayloadError(session.agencyId, payload);
  if (payloadError) return { error: payloadError };

  const agencyId = session.agencyId;
  const existing = await prisma.cylinderClosing.findFirst({
    where: { id: payload.closingId, agencyId },
    select: {
      id: true,
      agencyId: true,
      dateKey: true,
      vehicleId: true,
      tripLogIds: true,
      status: true,
      godownKeeperId: true,
      syncedToTripLogs: true,
    },
  });
  if (!existing) return { error: "Cylinder closing record not found." };

  if (session.role === "GODOWN_KEEPER" && existing.status === "CONFIRMED") {
    return {
      error: "Confirmed closings can only be edited by Admin or Manager.",
    };
  }

  const normalized: CylinderClosingItemDTO[] = payload.items.map((it) => {
    const vf = Math.max(0, Number(it.verifiedFilledQty) || 0);
    const ve = Math.max(0, Number(it.verifiedEmptyQty) || 0);
    const vd = Math.max(0, Number(it.verifiedDamagedQty) || 0);
    const ff =
      existing.status === "CONFIRMED"
        ? Math.max(0, Number(it.finalFilledQty) || 0)
        : vf;
    const fe =
      existing.status === "CONFIRMED"
        ? Math.max(0, Number(it.finalEmptyQty) || 0)
        : ve;
    const fd =
      existing.status === "CONFIRMED"
        ? Math.max(0, Number(it.finalDamagedQty) || 0)
        : vd;

    return {
      ...it,
      loadedQty: Math.max(0, Number(it.loadedQty) || 0),
      deliveredQty: Math.max(0, Number(it.deliveredQty) || 0),
      pendingQty: Math.max(0, Number(it.pendingQty) || 0),
      expectedEmptyQty: Math.max(0, Number(it.expectedEmptyQty) || 0),
      filledReturnQty: Math.max(0, Number(it.filledReturnQty) || 0),
      emptyReturnQty: Math.max(0, Number(it.emptyReturnQty) || 0),
      damagedQty: Math.max(0, Number(it.damagedQty) || 0),
      verifiedFilledQty: vf,
      verifiedEmptyQty: ve,
      verifiedDamagedQty: vd,
      isVerifiedByGodown: !!it.isVerifiedByGodown,
      finalFilledQty: ff,
      finalEmptyQty: fe,
      finalDamagedQty: fd,
    };
  });

  const stage = existing.status as CylinderClosingStatusType;
  const aggregates = computeClosingAggregates(normalized, stage);
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    await tx.cylinderClosingItem.deleteMany({ where: { closingId: existing.id } });
    await tx.cylinderClosingItem.createMany({
      data: normalized.map((it) => ({
        closingId: existing.id,
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loadedQty,
        deliveredQty: it.deliveredQty,
        pendingQty: it.pendingQty,
        expectedEmptyQty: it.expectedEmptyQty,
        filledReturnQty: it.filledReturnQty,
        emptyReturnQty: it.emptyReturnQty,
        damagedQty: it.damagedQty,
        flowType: (it.flowType || "NORMAL") as CylinderFlowType,
        itemNotes: it.itemNotes || null,
        verifiedFilledQty: it.verifiedFilledQty,
        verifiedEmptyQty: it.verifiedEmptyQty,
        verifiedDamagedQty: it.verifiedDamagedQty,
        isVerifiedByGodown: it.isVerifiedByGodown,
        verifiedById: it.isVerifiedByGodown ? existing.godownKeeperId || session.userId : null,
        verifiedAt: it.verifiedAt ? new Date(it.verifiedAt) : it.isVerifiedByGodown ? now : null,
        godownItemNotes: it.godownItemNotes || null,
        finalFilledQty: it.finalFilledQty,
        finalEmptyQty: it.finalEmptyQty,
        finalDamagedQty: it.finalDamagedQty,
      })),
    });

    let synced = existing.syncedToTripLogs;
    if (existing.status === "CONFIRMED" && existing.syncedToTripLogs) {
      synced = await syncClosingToTripLogsTx(
        tx,
        {
          ...existing,
          totalDamaged: aggregates.totalDamaged,
          filledVariance: aggregates.filledVariance,
          emptyVariance: aggregates.emptyVariance,
        },
        normalized,
        "CONFIRMED"
      );
    }

    const c = await tx.cylinderClosing.update({
      where: { id: existing.id },
      data: {
        ...aggregates,
        ...(payload.godownNotes !== undefined ? { godownNotes: payload.godownNotes?.trim() || null } : {}),
        ...(payload.adminManagerNotes !== undefined
          ? { adminManagerNotes: payload.adminManagerNotes?.trim() || null }
          : {}),
        lastEditedById: session.userId,
        lastEditedByRole: session.role,
        lastEditedAt: now,
        ...(existing.status === "CONFIRMED" ? { syncedToTripLogs: synced } : {}),
      },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });

    await tx.auditLog.create({
      data: {
        agencyId,
        userId: session.userId,
        action: "UPDATE",
        entityType: "CylinderClosing",
        entityId: existing.id,
        details: {
          dateKey: existing.dateKey,
          editedByRole: session.role,
          status: existing.status,
          ...aggregates,
        },
      },
    });

    return c;
  });

  revalidateCylinderClosingPaths();
  return { success: true, closing: serializeClosing(updated) };
}

/** Allows Admin, Manager, or Godown Keeper to log a closing directly on behalf of an awaiting delivery boy. */
export async function createStaffCylinderClosing(payload: {
  deliveryBoyId: string;
  date: string;
  tripNumber?: number;
  tripLogId?: string | null;
  vehicleId?: string | null;
  tripLogIds?: string[];
  notes?: string;
  items: CylinderClosingItemDTO[];
}) {
  const session = await getAuthorizedSession("cylinderClosings", "create");
  if (!session ||
    !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized" };
  }
  if (!payload?.deliveryBoyId) return { error: "Delivery boy is required." };
  const payloadError = await cylinderPayloadError(session.agencyId, payload);
  if (payloadError) return { error: payloadError };

  const { cleanKey, start } = normalizeDateBounds(payload.date);
  const tripNumber = Math.max(1, Number(payload.tripNumber) || 1);
  const tripLogId = payload.tripLogId || payload.tripLogIds?.[0] || null;
  const agencyId = session.agencyId;

  const existing = await prisma.cylinderClosing.findUnique({
    where: {
      agencyId_deliveryBoyId_dateKey_tripNumber: {
        agencyId,
        deliveryBoyId: payload.deliveryBoyId,
        dateKey: cleanKey,
        tripNumber,
      },
    },
    select: { id: true },
  });
  if (existing) {
    return { error: `A Trip #${tripNumber} cylinder closing already exists for this delivery boy on this date.` };
  }

  const unverified = payload.items.filter((it) => !it.isVerifiedByGodown);
  if (unverified.length > 0) {
    return { error: "Please mark all products as verified before saving." };
  }

  const normalized: CylinderClosingItemDTO[] = payload.items.map((it) => ({
    ...it,
    loadedQty: Math.max(0, Number(it.loadedQty) || 0),
    deliveredQty: Math.max(0, Number(it.deliveredQty) || 0),
    pendingQty: Math.max(0, Number(it.pendingQty) || 0),
    expectedEmptyQty: Math.max(0, Number(it.expectedEmptyQty) || 0),
    filledReturnQty: Math.max(0, Number(it.verifiedFilledQty ?? it.filledReturnQty) || 0),
    emptyReturnQty: Math.max(0, Number(it.verifiedEmptyQty ?? it.emptyReturnQty) || 0),
    damagedQty: Math.max(0, Number(it.verifiedDamagedQty ?? it.damagedQty) || 0),
    verifiedFilledQty: Math.max(0, Number(it.verifiedFilledQty ?? it.filledReturnQty) || 0),
    verifiedEmptyQty: Math.max(0, Number(it.verifiedEmptyQty ?? it.emptyReturnQty) || 0),
    verifiedDamagedQty: Math.max(0, Number(it.verifiedDamagedQty ?? it.damagedQty) || 0),
    isVerifiedByGodown: true,
    finalFilledQty: Math.max(0, Number(it.verifiedFilledQty ?? it.filledReturnQty) || 0),
    finalEmptyQty: Math.max(0, Number(it.verifiedEmptyQty ?? it.emptyReturnQty) || 0),
    finalDamagedQty: Math.max(0, Number(it.verifiedDamagedQty ?? it.damagedQty) || 0),
  }));

  const aggregates = computeClosingAggregates(normalized, "VERIFIED_BY_GODOWN");
  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    const c = await tx.cylinderClosing.create({
      data: {
        date: start,
        dateKey: cleanKey,
        agencyId,
        deliveryBoyId: payload.deliveryBoyId,
        vehicleId: payload.vehicleId || null,
        tripNumber,
        tripLogId,
        tripLogIds: payload.tripLogIds?.length ? payload.tripLogIds : tripLogId ? [tripLogId] : [],
        ...aggregates,
        status: CylinderClosingStatus.VERIFIED_BY_GODOWN,
        submittedAt: now,
        godownKeeperId: session.userId,
        godownNotes: payload.notes?.trim() || null,
        godownVerifiedAt: now,
        lastEditedById: session.userId,
        lastEditedByRole: session.role,
        lastEditedAt: now,
      },
    });

    await tx.cylinderClosingItem.createMany({
      data: normalized.map((it) => ({
        closingId: c.id,
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loadedQty,
        deliveredQty: it.deliveredQty,
        pendingQty: it.pendingQty,
        expectedEmptyQty: it.expectedEmptyQty,
        filledReturnQty: it.filledReturnQty,
        emptyReturnQty: it.emptyReturnQty,
        damagedQty: it.damagedQty,
        flowType: (it.flowType || "NORMAL") as CylinderFlowType,
        itemNotes: it.itemNotes || null,
        verifiedFilledQty: it.verifiedFilledQty,
        verifiedEmptyQty: it.verifiedEmptyQty,
        verifiedDamagedQty: it.verifiedDamagedQty,
        isVerifiedByGodown: true,
        verifiedById: session.userId,
        verifiedAt: now,
        godownItemNotes: it.godownItemNotes || null,
        finalFilledQty: it.finalFilledQty,
        finalEmptyQty: it.finalEmptyQty,
        finalDamagedQty: it.finalDamagedQty,
      })),
    });

    return tx.cylinderClosing.findUnique({
      where: { id: c.id },
      include: {
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, vehicleNo: true, vehicleName: true } },
        godownKeeper: { select: { id: true, name: true } },
        confirmedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });
  });

  if (created && session.role === "GODOWN_KEEPER") {
    await notifyUsersByRoles({
      agencyId,
      roles: ["ADMIN", "MANAGER"],
      type: "DAILY_SUMMARY_REVIEWED",
      title: "Cylinder Closing Verified by Godown",
      body: `${created.deliveryBoy.name}'s cylinder closing (${cleanKey}) was verified by ${session.name || "Godown Keeper"} and awaits confirmation.`,
    });
  }

  revalidateCylinderClosingPaths();
  return { success: true, closing: created ? serializeClosing(created) : null };
}

/** Fetches verified/unsynced CylinderClosing records for real-time Vehicle Return Form pre-fill. */
export async function getPendingReturnClosingsForGodown(
  agencyId: string,
  dateStr: string
): Promise<ReturnHandoffPayload[]> {
  // The agency always comes from the authenticated session; a caller-supplied
  // agencyId that differs is rejected (prevents cross-tenant reads).
  const auth = await authorize({ permission: ["godown", "read"] });
  if (!auth.ok || auth.ctx.agencyId !== agencyId) return [];
  if (typeof dateStr !== "string") return [];
  const cleanKey = dateStr.slice(0, 10);
  const rows = await prisma.cylinderClosing.findMany({
    where: {
      agencyId,
      syncedToTripLogs: false,
      OR: [
        { status: { in: ["VERIFIED_BY_GODOWN", "SUBMITTED_TO_GODOWN"] } },
        { dateKey: cleanKey },
      ],
    },
    include: {
      deliveryBoy: { select: { id: true, name: true } },
      items: { orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ date: "desc" }, { updatedAt: "desc" }],
    take: 50,
  });

  return rows.map((c) => ({
    closingId: c.id,
    dateKey: c.dateKey,
    deliveryBoyId: c.deliveryBoyId,
    deliveryBoyName: c.deliveryBoy.name,
    vehicleId: c.vehicleId ?? null,
    tripNumber: Number(c.tripNumber) || 1,
    tripLogId: c.tripLogId ?? null,
    tripLogIds: Array.isArray(c.tripLogIds) ? (c.tripLogIds as string[]) : [],
    godownNotes: c.godownNotes ?? null,
    items: c.items.map((it) => ({
      productId: it.productId,
      productName: it.productName,
      loadedQty: it.loadedQty,
      deliveredQty: it.deliveredQty,
      pendingQty: it.pendingQty,
      expectedEmptyQty: it.expectedEmptyQty,
      verifiedFilledQty: it.verifiedFilledQty,
      verifiedEmptyQty: it.verifiedEmptyQty,
      verifiedDamagedQty: it.verifiedDamagedQty,
      flowType: (it.flowType || "NORMAL") as CylinderFlowTypeValue,
      godownItemNotes: it.godownItemNotes || it.itemNotes || null,
    })),
  }));
}

