"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import {
  getAgencyLiveStockSummary,
  getLocalDayBounds,
  resolveProductId,
  sortCatalogProducts,
} from "@/lib/stock-accounting";
import { notifyRolesWithLink, notifyUserWithRoleLink } from "@/lib/server/notifications";
import { payloadBoundsError } from "@/lib/validation/common";
import {
  computeLocationSubtotals,
  type GodownDayEndChecklist,
  type GodownDayEndContextData,
  type GodownDayEndEntryItem,
  type GodownDayEndLocationType,
  type GodownDayEndReportDTO,
  type GodownDayEndStatus,
  type GodownDayEndSystemSnapshotItem,
  type GodownDayEndVehicleOption,
} from "@/lib/godown-day-end-types";

function parseJsonArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseChecklist(raw: unknown): GodownDayEndChecklist {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    valvesChecked: Boolean(obj.valvesChecked),
    countVerified: Boolean(obj.countVerified),
    shuttersLocked: Boolean(obj.shuttersLocked),
    openTripsCount: typeof obj.openTripsCount === "number" ? obj.openTripsCount : undefined,
    unverifiedClosingsCount:
      typeof obj.unverifiedClosingsCount === "number" ? obj.unverifiedClosingsCount : undefined,
    pendingSupplyApprovalsCount:
      typeof obj.pendingSupplyApprovalsCount === "number" ? obj.pendingSupplyApprovalsCount : undefined,
  };
}

function serializeReport(r: any): GodownDayEndReportDTO {
  return {
    id: r.id,
    date: r.date instanceof Date ? r.date.toISOString() : String(r.date),
    dateKey: r.dateKey,
    entries: parseJsonArray<GodownDayEndEntryItem>(r.entries),
    systemSnapshot: parseJsonArray<GodownDayEndSystemSnapshotItem>(r.systemSnapshot),
    totalDeclaredFilled: r.totalDeclaredFilled ?? 0,
    totalDeclaredEmpty: r.totalDeclaredEmpty ?? 0,
    totalDeclaredDamaged: r.totalDeclaredDamaged ?? 0,
    godownFilledTotal: r.godownFilledTotal ?? 0,
    godownEmptyTotal: r.godownEmptyTotal ?? 0,
    vehicleFilledTotal: r.vehicleFilledTotal ?? 0,
    vehicleEmptyTotal: r.vehicleEmptyTotal ?? 0,
    otherFilledTotal: r.otherFilledTotal ?? 0,
    otherEmptyTotal: r.otherEmptyTotal ?? 0,
    systemFilledTotal: r.systemFilledTotal ?? 0,
    systemEmptyTotal: r.systemEmptyTotal ?? 0,
    filledVariance: r.filledVariance ?? 0,
    emptyVariance: r.emptyVariance ?? 0,
    checklist: parseChecklist(r.checklist),
    keeperNotes: r.keeperNotes ?? null,
    proofPhotoUrl: r.proofPhotoUrl ?? null,
    status: (r.status || "PENDING") as GodownDayEndStatus,
    submittedBy: r.submittedBy || { id: r.submittedById, name: "Godown Keeper", role: "GODOWN_KEEPER" },
    submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toISOString() : String(r.submittedAt),
    managerVerifiedBy: r.managerVerifiedBy || null,
    managerNote: r.managerNote ?? null,
    managerVerifiedAt: r.managerVerifiedAt instanceof Date ? r.managerVerifiedAt.toISOString() : null,
    adminConfirmedBy: r.adminConfirmedBy || null,
    adminNote: r.adminNote ?? null,
    adminConfirmedAt: r.adminConfirmedAt instanceof Date ? r.adminConfirmedAt.toISOString() : null,
  };
}

/**
 * Computes read-only live cylinder stock & vehicle allocations WITHOUT touching DB inventory tables.
 */
async function buildLiveInformationalState(agencyId: string, dateStr: string) {
  const { dayStart, dayEnd, dateStr: dateKey } = getLocalDayBounds(dateStr);

  const [
    liveSummary,
    rawProducts,
    vehicles,
    todayTrips,
    todayDeliveries,
    unverifiedClosingsCount,
    pendingSupplyApprovalsCount,
  ] = await Promise.all([
    getAgencyLiveStockSummary(agencyId, dayEnd),
    prisma.product.findMany({
      where: { agencyId, isCylinder: true, isActive: true, isDeleted: false },
      select: { id: true, name: true, sortOrder: true },
    }),
    prisma.deliveryVehicle.findMany({
      where: { agencyId },
      include: { assignedTo: { select: { id: true, name: true } } },
      orderBy: [{ status: "asc" }, { vehicleNo: "asc" }],
    }),
    prisma.vehicleTripLog.findMany({
      where: { agencyId, isDeleted: false, date: { gte: dayStart, lte: dayEnd } },
      select: {
        id: true,
        vehicleId: true,
        tripStatus: true,
        cylindersLoaded: true,
        cylindersReturned: true,
        cylindersDelivered: true,
        items: true,
      },
      orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
    }),
    prisma.deliveryRecord.findMany({
      where: { agencyId, date: { gte: dayStart, lte: dayEnd } },
      select: {
        deliveredById: true,
        productId: true,
        productName: true,
        deliveredQty: true,
        returnedQty: true,
        tripLogId: true,
      },
    }),
    prisma.cylinderClosing.count({
      where: {
        agencyId,
        dateKey,
        status: "SUBMITTED_TO_GODOWN",
      },
    }),
    prisma.godownRecord.count({
      where: {
        agencyId,
        isDeleted: false,
        status: "PENDING",
        entryDate: { gte: dayStart, lte: dayEnd },
      },
    }),
  ]);

  const cylinderProducts = sortCatalogProducts(rawProducts).map((p) => ({
    id: p.id,
    name: p.name,
  }));
  const productIdSet = new Set(cylinderProducts.map((p) => p.id));
  const nameToIdMap = new Map(cylinderProducts.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const productNameById = new Map(cylinderProducts.map((p) => [p.id, p.name]));
  const singleCylinderFallback = cylinderProducts.length === 1 ? cylinderProducts[0] : null;

  // Map delivered qty by tripLogId + productId (or by driverId + productId)
  const deliveredByTripProd = new Map<string, { delivered: number; returned: number }>();
  for (const d of todayDeliveries) {
    const pid = resolveProductId(
      { productId: d.productId, productName: d.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid) continue;
    if (d.tripLogId) {
      const k = `${d.tripLogId}_${pid}`;
      const prev = deliveredByTripProd.get(k) || { delivered: 0, returned: 0 };
      prev.delivered += d.deliveredQty || 0;
      prev.returned += d.returnedQty || 0;
      deliveredByTripProd.set(k, prev);
    }
  }

  // Aggregate per-vehicle & agency-wide live cylinders still on unreturned trips
  const vehicleFilledByProd = new Map<string, number>();
  const vehicleEmptyByProd = new Map<string, number>();
  const openTripVehicleIds = new Set<string>();

  const vehicleOptions: GodownDayEndVehicleOption[] = vehicles.map((v) => {
    const vTrips = todayTrips.filter((t) => t.vehicleId === v.id);
    const openTrips = vTrips.filter((t) => t.tripStatus !== "RETURNED");
    const hasOpenTrip = openTrips.length > 0;
    if (hasOpenTrip) openTripVehicleIds.add(v.id);

    const prodMap = new Map<string, { productId: string; productName: string; filled: number; empty: number }>();

    for (const trip of openTrips) {
      let parsedItems = parseJsonArray<{
        productId?: string;
        productName?: string;
        loaded?: number;
        unsoldReturned?: number;
        emptyReturned?: number;
      }>(trip.items);

      if (parsedItems.length === 0 && (trip.cylindersLoaded || 0) > 0 && singleCylinderFallback) {
        parsedItems = [
          {
            productId: singleCylinderFallback.id,
            productName: singleCylinderFallback.name,
            loaded: trip.cylindersLoaded,
            unsoldReturned: trip.cylindersReturned,
            emptyReturned: trip.cylindersDelivered,
          },
        ];
      }

      for (const it of parsedItems) {
        const pid = resolveProductId(
          { productId: it.productId, productName: it.productName },
          productIdSet,
          nameToIdMap
        );
        if (!pid) continue;
        const pName = productNameById.get(pid) || it.productName || "Cylinder";
        const tripStats = deliveredByTripProd.get(`${trip.id}_${pid}`) || { delivered: 0, returned: 0 };

        const loaded = Number(it.loaded) || 0;
        const unsoldRet = Number(it.unsoldReturned) || 0;
        const emptyRet = Number(it.emptyReturned) || 0;

        // Remaining full cylinders physically sitting on this unreturned vehicle
        const remFull = Math.max(0, loaded - unsoldRet - tripStats.delivered);
        // Empties collected from customers not yet unloaded back into godown
        const remEmpty = Math.max(0, tripStats.returned - emptyRet);

        const prev = prodMap.get(pid) || { productId: pid, productName: pName, filled: 0, empty: 0 };
        prev.filled += remFull;
        prev.empty += remEmpty;
        prodMap.set(pid, prev);

        vehicleFilledByProd.set(pid, (vehicleFilledByProd.get(pid) || 0) + remFull);
        vehicleEmptyByProd.set(pid, (vehicleEmptyByProd.get(pid) || 0) + remEmpty);
      }
    }

    const perProduct = Array.from(prodMap.values()).map((r) => ({
      productId: r.productId,
      productName: r.productName,
      filledOnVehicle: r.filled,
      emptyOnVehicle: r.empty,
    }));

    return {
      id: v.id,
      vehicleNo: v.vehicleNo,
      vehicleName: v.vehicleName,
      vehicleType: v.vehicleType,
      status: v.status,
      driverName: v.assignedTo?.name ?? null,
      liveFilledOnVehicle: perProduct.reduce((s, x) => s + x.filledOnVehicle, 0),
      liveEmptyOnVehicle: perProduct.reduce((s, x) => s + x.emptyOnVehicle, 0),
      hasOpenTrip,
      openTripStatus: openTrips[openTrips.length - 1]?.tripStatus ?? null,
      perProductOnVehicle: perProduct,
    };
  });

  const systemSnapshot: GodownDayEndSystemSnapshotItem[] = cylinderProducts.map((p) => {
    const liveRow = liveSummary.byProductId[p.id];
    const godownFilled = liveRow?.godownFilled ?? 0;
    const godownEmpty = liveRow?.godownEmpty ?? 0;
    const officeStock = liveRow?.officeStock ?? 0;
    const vFilled = vehicleFilledByProd.get(p.id) || 0;
    const vEmpty = vehicleEmptyByProd.get(p.id) || 0;

    return {
      productId: p.id,
      productName: p.name,
      godownFilled,
      godownEmpty,
      vehicleFilled: vFilled,
      vehicleEmpty: vEmpty,
      officeStock,
      availableFilled: godownFilled + vFilled,
      availableEmpty: godownEmpty + vEmpty,
      totalFilled: liveRow?.totalFilled ?? godownFilled + vFilled + officeStock,
      totalEmpty: liveRow?.totalEmpty ?? godownEmpty + vEmpty,
    };
  });

  const openTripVehicles = vehicleOptions
    .filter((v) => v.hasOpenTrip)
    .map((v) => `${v.vehicleNo}${v.driverName ? ` (${v.driverName})` : ""}`);

  return {
    dateKey,
    cylinderProducts,
    vehicles: vehicleOptions,
    systemSnapshot,
    readiness: {
      openTripsCount: openTripVehicleIds.size,
      unverifiedClosingsCount,
      pendingSupplyApprovalsCount,
      openTripVehicles,
    },
  };
}

export async function getGodownDayEndContext(
  dateStr?: string
): Promise<{ data?: GodownDayEndContextData; error?: string }> {
  const session = await getAuthorizedSession("godownDayEnd", "read");
  if (!session ||
    !["GODOWN_KEEPER", "MANAGER", "ADMIN"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized" };
  }

  const targetDate = dateStr || getLocalDayBounds(new Date()).dateStr;
  const liveState = await buildLiveInformationalState(session.agencyId, targetDate);

  const [existing, recent] = await Promise.all([
    prisma.godownDayEndReport.findUnique({
      where: {
        agencyId_dateKey: {
          agencyId: session.agencyId,
          dateKey: liveState.dateKey,
        },
      },
      include: {
        submittedBy: { select: { id: true, name: true, role: true } },
        managerVerifiedBy: { select: { id: true, name: true } },
        adminConfirmedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.godownDayEndReport.findMany({
      where: { agencyId: session.agencyId },
      include: {
        submittedBy: { select: { id: true, name: true, role: true } },
        managerVerifiedBy: { select: { id: true, name: true } },
        adminConfirmedBy: { select: { id: true, name: true } },
      },
      orderBy: { dateKey: "desc" },
      take: 20,
    }),
  ]);

  return {
    data: {
      ...liveState,
      existingReport: existing ? serializeReport(existing) : null,
      recentReports: recent.map(serializeReport),
    },
  };
}

export async function submitGodownDayEndReport(payload: {
  dateKey: string;
  entries: GodownDayEndEntryItem[];
  checklist: GodownDayEndChecklist;
  keeperNotes?: string;
  proofPhotoUrl?: string | null;
}): Promise<{ report?: GodownDayEndReportDTO; error?: string }> {
  const session = await getAuthorizedSession("godownDayEnd", "create", { tab: ["godown", "day-end"] });
  if (!session ||
    !["GODOWN_KEEPER", "MANAGER", "ADMIN"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized" };
  }

  const cleanDateKey = (payload.dateKey || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDateKey)) {
    return { error: "Valid date (YYYY-MM-DD) is required" };
  }

  if (!Array.isArray(payload.entries) || payload.entries.length === 0) {
    return { error: "Please add at least one physical stock location entry before submitting." };
  }
  const boundsError = payloadBoundsError(payload, { maxArray: 200, maxNumber: 100_000 });
  if (boundsError) return { error: boundsError };
  if (payload.keeperNotes != null && (typeof payload.keeperNotes !== "string" || payload.keeperNotes.length > 2000)) {
    return { error: "Notes must be at most 2000 characters" };
  }
  if (payload.proofPhotoUrl && !/^https:\/\/res\.cloudinary\.com\//.test(String(payload.proofPhotoUrl))) {
    return { error: "Proof photo must be an uploaded image." };
  }

  const existing = await prisma.godownDayEndReport.findUnique({
    where: {
      agencyId_dateKey: {
        agencyId: session.agencyId,
        dateKey: cleanDateKey,
      },
    },
    select: { id: true, status: true },
  });

  // Approved reports are locked for everyone but the ADMIN (was keeper-only,
  // so a manager could silently rewrite an approved day-end).
  if (existing?.status === "APPROVED" && session.role !== "ADMIN") {
    return { error: "This Day End report has already been approved by Admin and is locked." };
  }

  // Fetch live informational baseline (NO writes to inventory tables!)
  const liveState = await buildLiveInformationalState(session.agencyId, cleanDateKey);
  const validProducts = new Map(liveState.cylinderProducts.map((p) => [p.id, p.name]));
  const validVehicles = new Map(liveState.vehicles.map((v) => [v.id, v]));

  const sanitizedEntries: GodownDayEndEntryItem[] = [];
  for (let i = 0; i < payload.entries.length; i++) {
    const raw = payload.entries[i];
    const locType: GodownDayEndLocationType =
      raw.locationType === "VEHICLE"
        ? "VEHICLE"
        : raw.locationType === "OTHER"
        ? "OTHER"
        : "GODOWN";

    const productId = (raw.productId || "").trim();
    const productName = validProducts.get(productId);
    if (!productName) {
      return { error: `Row #${i + 1}: Invalid or inactive cylinder product selected.` };
    }

    let vehicleId: string | null = null;
    let locationLabel = (raw.locationLabel || "").trim();

    if (locType === "GODOWN") {
      locationLabel = "Main Godown";
    } else if (locType === "VEHICLE") {
      const vId = (raw.vehicleId || "").trim();
      const matchedVehicle = validVehicles.get(vId);
      if (!matchedVehicle) {
        return { error: `Row #${i + 1}: Please select a valid delivery vehicle.` };
      }
      vehicleId = matchedVehicle.id;
      locationLabel = matchedVehicle.driverName
        ? `${matchedVehicle.vehicleNo} (${matchedVehicle.driverName})`
        : matchedVehicle.vehicleNo;
    } else {
      if (!locationLabel) {
        return { error: `Row #${i + 1}: Please enter a location name for the "Other" option.` };
      }
    }

    const filledQty = Math.max(0, Math.round(Number(raw.filledQty) || 0));
    const emptyQty = Math.max(0, Math.round(Number(raw.emptyQty) || 0));
    const damagedQty = Math.max(0, Math.round(Number(raw.damagedQty) || 0));

    sanitizedEntries.push({
      id: raw.id || `row_${i + 1}`,
      locationType: locType,
      vehicleId,
      locationLabel,
      productId,
      productName,
      filledQty,
      emptyQty,
      damagedQty,
      notes: raw.notes ? String(raw.notes).trim() : undefined,
    });
  }

  const subtotals = computeLocationSubtotals(sanitizedEntries);
  const systemFilledTotal = liveState.systemSnapshot.reduce((s, i) => s + i.availableFilled, 0);
  const systemEmptyTotal = liveState.systemSnapshot.reduce((s, i) => s + i.availableEmpty, 0);
  const filledVariance = subtotals.totalDeclaredFilled - systemFilledTotal;
  const emptyVariance = subtotals.totalDeclaredEmpty - systemEmptyTotal;

  const mergedChecklist: GodownDayEndChecklist = {
    valvesChecked: Boolean(payload.checklist?.valvesChecked),
    countVerified: Boolean(payload.checklist?.countVerified),
    shuttersLocked: Boolean(payload.checklist?.shuttersLocked),
    openTripsCount: liveState.readiness.openTripsCount,
    unverifiedClosingsCount: liveState.readiness.unverifiedClosingsCount,
    pendingSupplyApprovalsCount: liveState.readiness.pendingSupplyApprovalsCount,
  };

  const { dayStart } = getLocalDayBounds(cleanDateKey);
  const nextStatus: GodownDayEndStatus =
    session.role === "ADMIN" ? "APPROVED" : "PENDING";

  const saved = await prisma.godownDayEndReport.upsert({
    where: {
      agencyId_dateKey: {
        agencyId: session.agencyId,
        dateKey: cleanDateKey,
      },
    },
    create: {
      agencyId: session.agencyId,
      date: dayStart,
      dateKey: cleanDateKey,
      entries: sanitizedEntries as any,
      systemSnapshot: liveState.systemSnapshot as any,
      ...subtotals,
      systemFilledTotal,
      systemEmptyTotal,
      filledVariance,
      emptyVariance,
      checklist: mergedChecklist as any,
      keeperNotes: payload.keeperNotes?.trim() || null,
      proofPhotoUrl: payload.proofPhotoUrl || null,
      status: nextStatus,
      submittedById: session.userId,
      submittedAt: new Date(),
      ...(session.role === "ADMIN"
        ? { adminConfirmedById: session.userId, adminConfirmedAt: new Date() }
        : {}),
    },
    update: {
      entries: sanitizedEntries as any,
      systemSnapshot: liveState.systemSnapshot as any,
      ...subtotals,
      systemFilledTotal,
      systemEmptyTotal,
      filledVariance,
      emptyVariance,
      checklist: mergedChecklist as any,
      keeperNotes: payload.keeperNotes?.trim() || null,
      proofPhotoUrl: payload.proofPhotoUrl !== undefined ? payload.proofPhotoUrl : undefined,
      status: nextStatus,
      submittedById: session.userId,
      submittedAt: new Date(),
      ...(session.role === "ADMIN"
        ? { adminConfirmedById: session.userId, adminConfirmedAt: new Date() }
        : {
            managerVerifiedById: null,
            managerVerifiedAt: null,
            managerNote: null,
            adminConfirmedById: null,
            adminConfirmedAt: null,
            adminNote: null,
          }),
    },
    include: {
      submittedBy: { select: { id: true, name: true, role: true } },
      managerVerifiedBy: { select: { id: true, name: true } },
      adminConfirmedBy: { select: { id: true, name: true } },
    },
  });

  if (session.role !== "ADMIN") {
    const varianceSummary =
      filledVariance === 0 && emptyVariance === 0
        ? "Matched system stock"
        : `Variance Full ${filledVariance >= 0 ? `+${filledVariance}` : filledVariance}, Empty ${emptyVariance >= 0 ? `+${emptyVariance}` : emptyVariance}`;

    await notifyRolesWithLink({
      agencyId: session.agencyId,
      roles: ["ADMIN", "MANAGER"],
      type: "GODOWN_DAY_END",
      title: "Godown Day End Submitted",
      body: `${session.name || "Godown Keeper"} submitted Godown Day End for ${cleanDateKey}: ${subtotals.totalDeclaredFilled} Full / ${subtotals.totalDeclaredEmpty} Empty (${varianceSummary}).`,
      subPath: "/approvals?tab=godown-day-end",
      excludeUserId: session.userId,
    });
  }

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/godown-keeper/day-end");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/manager/godown");
  revalidatePath("/admin/godown");
  revalidatePath("/manager/approvals");
  revalidatePath("/admin/approvals");

  return { report: serializeReport(saved) };
}

export async function reviewGodownDayEndReport(payload: {
  reportId: string;
  action: "MANAGER_VERIFY" | "ADMIN_APPROVE" | "CORRECTION_NEEDED";
  note?: string;
}): Promise<{ report?: GodownDayEndReportDTO; error?: string }> {
  const session = await getAuthorizedSession("godownDayEnd", "update", { tab: ["godown", "day-end"] });
  if (!session ||
    !["ADMIN", "MANAGER"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized" };
  }

  const existing = await prisma.godownDayEndReport.findFirst({
    where: { id: payload.reportId, agencyId: session.agencyId },
  });
  if (!existing) return { error: "Day End report not found" };

  if (!["MANAGER_VERIFY", "ADMIN_APPROVE", "CORRECTION_NEEDED"].includes(payload.action)) {
    return { error: "Invalid review action" };
  }
  if (payload.action === "ADMIN_APPROVE" && session.role !== "ADMIN") {
    return { error: "Only Admin can perform final approval" };
  }
  if (existing.status === "APPROVED" && session.role !== "ADMIN") {
    return { error: "This Day End report is already approved and locked." };
  }
  if (payload.note != null && (typeof payload.note !== "string" || payload.note.length > 1000)) {
    return { error: "Note must be at most 1000 characters" };
  }

  const cleanNote = payload.note?.trim() || null;
  let updateData: Record<string, unknown> = {};

  if (payload.action === "MANAGER_VERIFY") {
    updateData = {
      status: "MANAGER_VERIFIED",
      managerVerifiedById: session.userId,
      managerVerifiedAt: new Date(),
      managerNote: cleanNote,
    };
  } else if (payload.action === "ADMIN_APPROVE") {
    updateData = {
      status: "APPROVED",
      adminConfirmedById: session.userId,
      adminConfirmedAt: new Date(),
      adminNote: cleanNote,
    };
  } else {
    updateData = {
      status: "CORRECTION_NEEDED",
      ...(session.role === "ADMIN"
        ? { adminNote: cleanNote }
        : { managerNote: cleanNote }),
    };
  }

  const updated = await prisma.godownDayEndReport.update({
    where: { id: existing.id },
    data: updateData,
    include: {
      submittedBy: { select: { id: true, name: true, role: true } },
      managerVerifiedBy: { select: { id: true, name: true } },
      adminConfirmedBy: { select: { id: true, name: true } },
    },
  });

  const actionLabel =
    payload.action === "CORRECTION_NEEDED"
      ? "marked for correction"
      : payload.action === "ADMIN_APPROVE"
      ? "approved"
      : "verified";

  await notifyUserWithRoleLink({
    agencyId: session.agencyId,
    userId: updated.submittedBy.id,
    userRole: updated.submittedBy.role,
    type: "GODOWN_DAY_END_REVIEWED",
    title: `Godown Day End ${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)}`,
    body: `Your Godown Day End for ${updated.dateKey} was ${actionLabel} by ${session.name || session.role}.${cleanNote ? ` Note: ${cleanNote}` : ""}`,
    subPath:
      updated.submittedBy.role === "GODOWN_KEEPER"
        ? `/day-end?date=${updated.dateKey}`
        : `/godown?tab=day-end&date=${updated.dateKey}`,
  });

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/godown-keeper/day-end");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/manager/godown");
  revalidatePath("/admin/godown");
  revalidatePath("/manager/approvals");
  revalidatePath("/admin/approvals");

  return { report: serializeReport(updated) };
}

export async function getGodownDayEndReports(limit = 30): Promise<GodownDayEndReportDTO[]> {
  const session = await getAuthorizedSession("godownDayEnd", "read");
  if (!session ||
    !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) ||
    !session.agencyId
  ) {
    return [];
  }

  const rows = await prisma.godownDayEndReport.findMany({
    where: { agencyId: session.agencyId },
    include: {
      submittedBy: { select: { id: true, name: true, role: true } },
      managerVerifiedBy: { select: { id: true, name: true } },
      adminConfirmedBy: { select: { id: true, name: true } },
    },
    orderBy: { dateKey: "desc" },
    take: limit,
  });

  return rows.map(serializeReport);
}
