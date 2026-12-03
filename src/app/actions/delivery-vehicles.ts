"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { DeliveryRequestStatus, CylinderClosingStatus, CylinderFlowType } from "@/generated/prisma";
import { getLocalDayBounds, getUnifiedProductStockMap } from "@/lib/stock-accounting";
import { notifyRolesWithLink, notifyUserWithRoleLink } from "@/app/actions/notifications";
import {
  computeClosingAggregates,
  type CylinderClosingItemDTO,
  type CylinderFlowTypeValue,
} from "@/lib/cylinder-closing-helpers";

async function syncVehicleDeliveryBoyTx(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  agencyId: string,
  vehicleId: string,
  deliveryBoyId: string | null
) {
  if (deliveryBoyId) {
    const boy = await tx.user.findFirst({
      where: { id: deliveryBoyId, agencyId, role: "DELIVERY_BOY", isActive: true },
      select: { id: true },
    });
    if (!boy) {
      throw new Error("Selected delivery boy was not found or is inactive.");
    }
    // Unassign any other vehicle currently assigned to this delivery boy (unique constraint)
    await tx.deliveryVehicle.updateMany({
      where: { assignedToId: deliveryBoyId, agencyId, id: { not: vehicleId } },
      data: { assignedToId: null },
    });
  }

  await tx.deliveryVehicle.updateMany({
    where: { id: vehicleId, agencyId },
    data: { assignedToId: deliveryBoyId },
  });

  return tx.deliveryVehicle.findMany({
    where: { agencyId },
    orderBy: { createdAt: "desc" },
    include: { assignedTo: { select: { id: true, name: true } } },
  });
}

// ─── Delivery Vehicles ─────────────────────────────────────────────────────

export async function createDeliveryVehicle(formData: FormData) {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const vehicleNo = (formData.get("vehicleNo") as string)?.trim().toUpperCase();
    const vehicleName = (formData.get("vehicleName") as string)?.trim();
    const vehicleType = (formData.get("vehicleType") as string) || "Two-Wheeler";
    const assignedToId = (formData.get("assignedToId") as string) || null;
    const notes = (formData.get("notes") as string) || null;

    if (!vehicleNo) return { error: "Vehicle number is required" };
    if (!vehicleName) return { error: "Vehicle name is required" };

    // If assigning, unassign previous vehicle of that delivery boy first
    if (assignedToId) {
      await prisma.deliveryVehicle.updateMany({
        where: { assignedToId, agencyId: session.agencyId },
        data: { assignedToId: null },
      });
    }

    const vehicle = await prisma.deliveryVehicle.create({
      data: {
        vehicleNo,
        vehicleName,
        vehicleType,
        assignedToId,
        notes,
        agencyId: session.agencyId,
      },
      include: { assignedTo: { select: { id: true, name: true } } },
    });

    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/admin/vehicle-management");
    revalidatePath("/manager/vehicle-management");
    return { vehicle };
  } catch (e) {
    console.error("[createDeliveryVehicle]", e);
    return { error: "Failed to create vehicle. Please try again." };
  }
}

export async function updateDeliveryVehicle(id: string, formData: FormData) {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const vehicleNo = (formData.get("vehicleNo") as string)?.trim().toUpperCase();
    const vehicleName = (formData.get("vehicleName") as string)?.trim();
    const vehicleType = (formData.get("vehicleType") as string) || "Two-Wheeler";
    const assignedToId = (formData.get("assignedToId") as string) || null;
    const notes = (formData.get("notes") as string) || null;
    const status = (formData.get("status") as string) || "ACTIVE";

    if (!vehicleNo) return { error: "Vehicle number is required" };

    // If assigning to a new delivery boy, first clear any existing assignment for that boy
    if (assignedToId) {
      await prisma.deliveryVehicle.updateMany({
        where: { assignedToId, agencyId: session.agencyId, id: { not: id } },
        data: { assignedToId: null },
      });
    }

    const vehicle = await prisma.deliveryVehicle.update({
      where: { id },
      data: { vehicleNo, vehicleName, vehicleType, assignedToId, notes, status: status as "ACTIVE" | "INACTIVE" | "MAINTENANCE" },
      include: { assignedTo: { select: { id: true, name: true } } },
    });

    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/admin/vehicle-management");
    revalidatePath("/manager/vehicle-management");
    return { vehicle };
  } catch (e) {
    console.error("[updateDeliveryVehicle]", e);
    return { error: "Failed to update vehicle." };
  }
}

export async function deleteDeliveryVehicle(id: string) {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN" || !session.agencyId)
      return { error: "Unauthorized" };

    await prisma.deliveryVehicle.delete({ where: { id } });
    revalidatePath("/admin/godown");
    revalidatePath("/admin/vehicle-management");
    return { success: true };
  } catch (e) {
    console.error("[deleteDeliveryVehicle]", e);
    return { error: "Failed to delete vehicle." };
  }
}

// ─── Vehicle Trip Logs ─────────────────────────────────────────────────────

export async function createVehicleTripLog(formData: FormData) {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const vehicleId = formData.get("vehicleId") as string;
    if (!vehicleId) return { error: "Vehicle is required" };

    const dateStr = formData.get("date") as string;
    const departureStr = formData.get("departureTime") as string;

    const itemsStr = formData.get("items") as string;
    let items: any[] | null = null;
    let cylindersLoaded = Number(formData.get("cylindersLoaded")) || 0;

    if (itemsStr) {
      try {
        items = JSON.parse(itemsStr);
        if (Array.isArray(items)) {
          cylindersLoaded = items.reduce((sum, item) => sum + (Number(item.loaded) || 0), 0);
        }
      } catch (parseErr) {
        console.error("[createVehicleTripLog] JSON parse error on items:", parseErr);
      }
    }

    // ── Godown stock availability check per product (FILLED stock only) ───────
    if (Array.isArray(items) && items.length > 0) {
      const stockMap = await getUnifiedProductStockMap(session.agencyId);

      for (const item of items) {
        const requestedQty = Number(item.loaded) || 0;
        if (!item.productId || requestedQty <= 0) continue;
        const available = Math.max(0, stockMap[item.productId]?.godownStock ?? 0);
        if (requestedQty > available) {
          const product = await prisma.product.findUnique({
            where: { id: item.productId },
            select: { name: true },
          });
          const productName = product?.name ?? item.productName ?? "Unknown product";
          return {
            error: available === 0
              ? `Cannot assign cylinders: "${productName}" has 0 filled stock in godown. You cannot dispatch cylinders when stock is zero.`
              : `Insufficient filled stock for "${productName}". Requested: ${requestedQty}, Available in godown: ${available}. Cannot assign more than available stock.`,
          };
        }
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    const departureLat = formData.get("departureLat") ? Number(formData.get("departureLat")) : null;
    const departureLng = formData.get("departureLng") ? Number(formData.get("departureLng")) : null;
    const departureAccuracy = formData.get("departureAccuracy") ? Number(formData.get("departureAccuracy")) : null;
    const deliveryBoyIdRaw = (formData.get("deliveryBoyId") as string | null)?.trim() || "";
    const syncDeliveryBoy = formData.get("syncDeliveryBoy") === "1";
    const deliveryRequestId = (formData.get("deliveryRequestId") as string | null)?.trim() || "";
    const fuelLitresRaw = formData.get("fuelLitres") as string | null;
    const fuelAmountRaw = formData.get("fuelAmount") as string | null;
    const fuelTypeRaw = (formData.get("fuelType") as string | null)?.trim() || null;
    const fuelLitres = fuelLitresRaw ? Number(fuelLitresRaw) : null;
    const fuelAmount = fuelAmountRaw ? Number(fuelAmountRaw) : null;
    const notesStr = (formData.get("notes") as string) || null;
    const agencyId = session.agencyId!;

    const txResult = await prisma.$transaction(async (tx) => {
      let updatedVehicles = null;
      if (syncDeliveryBoy || deliveryBoyIdRaw) {
        updatedVehicles = await syncVehicleDeliveryBoyTx(
          tx,
          agencyId,
          vehicleId,
          deliveryBoyIdRaw || null
        );
      }

      const tripDate = dateStr ? new Date(dateStr) : new Date();
      const { dayStart, dayEnd } = getLocalDayBounds(tripDate);
      const [vehicleMeta, existingTripsToday] = await Promise.all([
        tx.deliveryVehicle.findFirst({
          where: { id: vehicleId, agencyId },
          select: { id: true, assignedToId: true },
        }),
        tx.vehicleTripLog.findMany({
          where: {
            agencyId,
            vehicleId,
            isDeleted: false,
            date: { gte: dayStart, lte: dayEnd },
          },
          select: { tripNumber: true },
        }),
      ]);

      const nextTripNumber =
        existingTripsToday.reduce((max, t) => Math.max(max, t.tripNumber || 1), 0) + 1;

      let tripLog = await tx.vehicleTripLog.create({
        data: {
          vehicleId,
          date: tripDate,
          tripNumber: nextTripNumber,
          deliveryRequestId: deliveryRequestId || null,
          cylindersLoaded,
          cylindersReturned: 0,
          cylindersDelivered: 0,
          items: items || undefined,
          departureTime: departureStr ? new Date(departureStr) : null,
          returnTime: null,
          tripStatus: "OUT_FOR_DELIVERY",
          notes: notesStr,
          recordedById: session.userId,
          agencyId,
          departureLat,
          departureLng,
          departureAccuracy,
        },
        include: {
          vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { id: true, name: true, role: true } } } },
          recordedBy: { select: { name: true } },
        },
      });

      let fulfilledReq: { id: string; requestedById: string; requestedByRole: string; tripNumber: number; isDirectPendingApproval: boolean } | null = null;
      const fulfilledItems = Array.isArray(items)
        ? items
            .filter((it) => Number(it.loaded) > 0)
            .map((it) => ({
              productId: it.productId,
              productName: it.productName || "Product",
              loadedQty: Number(it.loaded) || 0,
            }))
        : [];

      if (deliveryRequestId) {
        const existingReq = await tx.deliveryCountRequest.findFirst({
          where: {
            id: deliveryRequestId,
            agencyId,
            status: { in: [DeliveryRequestStatus.PENDING, DeliveryRequestStatus.APPROVED] },
          },
          include: {
            requestedBy: { select: { id: true, role: true, name: true } },
          },
        });

        if (existingReq) {
          await tx.deliveryCountRequest.update({
            where: { id: existingReq.id },
            data: {
              status: DeliveryRequestStatus.FULFILLED,
              fulfilledById: session.userId,
              reviewedById: existingReq.reviewedById || session.userId,
              reviewedAt: existingReq.reviewedAt || new Date(),
              reviewNote:
                existingReq.reviewNote ||
                (existingReq.status === DeliveryRequestStatus.PENDING
                  ? "Accepted & dispatched via Record Vehicle Departure"
                  : null),
              fulfilledItems: fulfilledItems as any,
              totalLoaded: cylindersLoaded,
              tripNumber: nextTripNumber,
              tripLogId: tripLog.id,
              fuelLitres: fuelLitres != null && !isNaN(fuelLitres) ? fuelLitres : null,
              fuelAmount: fuelAmount != null && !isNaN(fuelAmount) ? fuelAmount : null,
              fuelType: fuelLitres || fuelAmount ? fuelTypeRaw : null,
              godownNotes: notesStr,
              fulfilledAt: new Date(),
            },
          });

          fulfilledReq = {
            id: existingReq.id,
            requestedById: existingReq.requestedBy.id,
            requestedByRole: existingReq.requestedBy.role,
            tripNumber: nextTripNumber,
            isDirectPendingApproval: false,
          };
        }
      } else {
        // Direct Vehicle Fill without a Delivery Boy request: auto-create synced DeliveryCountRequest
        const resolvedBoyId = deliveryBoyIdRaw || vehicleMeta?.assignedToId || null;
        if (resolvedBoyId && cylindersLoaded > 0) {
          const boyUser = await tx.user.findFirst({
            where: { id: resolvedBoyId, agencyId, isActive: true },
            select: { id: true, role: true },
          });
          if (boyUser) {
            const isAdminOrManager = ["ADMIN", "MANAGER"].includes(session.role);
            const now = new Date();
            const requestedItems = fulfilledItems.map((it) => ({
              productId: it.productId,
              productName: it.productName,
              requestedQty: it.loadedQty,
            }));

            const directReq = await tx.deliveryCountRequest.create({
              data: {
                date: tripDate,
                requestedById: boyUser.id,
                items: requestedItems as any,
                totalRequested: cylindersLoaded,
                notes: notesStr || `Direct vehicle load (Trip #${nextTripNumber}) by ${session.name || session.role}`,
                status: isAdminOrManager ? DeliveryRequestStatus.FULFILLED : DeliveryRequestStatus.PENDING,
                reviewedById: isAdminOrManager ? session.userId : null,
                reviewedAt: isAdminOrManager ? now : null,
                reviewNote: isAdminOrManager
                  ? `Direct vehicle load recorded by ${session.name || session.role}`
                  : null,
                fulfilledById: session.userId,
                fulfilledItems: fulfilledItems as any,
                totalLoaded: cylindersLoaded,
                tripNumber: nextTripNumber,
                isDirectFill: true,
                tripLogId: tripLog.id,
                fuelLitres: fuelLitres != null && !isNaN(fuelLitres) ? fuelLitres : null,
                fuelAmount: fuelAmount != null && !isNaN(fuelAmount) ? fuelAmount : null,
                fuelType: fuelLitres || fuelAmount ? fuelTypeRaw : null,
                godownNotes: notesStr,
                fulfilledAt: now,
                agencyId,
              },
            });

            tripLog = await tx.vehicleTripLog.update({
              where: { id: tripLog.id },
              data: { deliveryRequestId: directReq.id },
              include: {
                vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { id: true, name: true, role: true } } } },
                recordedBy: { select: { name: true } },
              },
            });

            fulfilledReq = {
              id: directReq.id,
              requestedById: boyUser.id,
              requestedByRole: boyUser.role,
              tripNumber: nextTripNumber,
              isDirectPendingApproval: !isAdminOrManager,
            };
          }
        }
      }

      if (fuelAmount && !isNaN(fuelAmount) && fuelAmount > 0) {
        const fuelCategory = await tx.expenseCategory.findFirst({
          where: { agencyId, name: { equals: "Fuel", mode: "insensitive" } },
        });
        const driverSuffix = tripLog.vehicle.assignedTo?.name
          ? ` [${tripLog.vehicle.assignedTo.name}]`
          : "";
        await tx.expense.create({
          data: {
            date: dateStr ? new Date(dateStr) : new Date(),
            amount: fuelAmount,
            category: fuelCategory?.name || "Fuel",
            categoryId: fuelCategory?.id || null,
            description: `Vehicle Fuel (${fuelTypeRaw || "Petrol"} ${fuelLitres || 0}L) - ${tripLog.vehicle.vehicleNo} (${tripLog.vehicle.vehicleName})${driverSuffix}`,
            addedById: session.userId,
            agencyId,
          },
        });
      }

      return { tripLog, updatedVehicles, fulfilledReq };
    });

    if (txResult.fulfilledReq) {
      await notifyUserWithRoleLink({
        agencyId,
        userId: txResult.fulfilledReq.requestedById,
        userRole: txResult.fulfilledReq.requestedByRole,
        type: "DELIVERY_FULFILLED",
        title: `Vehicle Loaded & Dispatched (Trip #${txResult.fulfilledReq.tripNumber})`,
        body: `${cylindersLoaded} cylinder(s) loaded into your vehicle for Trip #${txResult.fulfilledReq.tripNumber} by ${session.name || "Godown Keeper"}.`,
        subPath: "/delivery-count",
      });
      if (txResult.fulfilledReq.isDirectPendingApproval) {
        await notifyRolesWithLink({
          agencyId,
          roles: ["ADMIN", "MANAGER"],
          type: "DELIVERY_REQUEST",
          title: "Direct Vehicle Fill — Daily Count Approval",
          body: `${session.name || "Godown Keeper"} directly loaded ${cylindersLoaded} cylinder(s) (Trip #${txResult.fulfilledReq.tripNumber}). Please verify & approve in Daily Count Requests.`,
          subPath: "/approvals?tab=delivery",
          excludeUserId: session.userId,
        });
      }
    }

    revalidateTripPaths();
    return {
      tripLog: {
        ...txResult.tripLog,
        date:          (txResult.tripLog.date as Date).toISOString(),
        departureTime: txResult.tripLog.departureTime ? (txResult.tripLog.departureTime as Date).toISOString() : null,
        returnTime:    txResult.tripLog.returnTime    ? (txResult.tripLog.returnTime    as Date).toISOString() : null,
        createdAt:     (txResult.tripLog.createdAt    as Date).toISOString(),
        updatedAt:     (txResult.tripLog.updatedAt    as Date).toISOString(),
      },
      updatedVehicles: txResult.updatedVehicles,
      fulfilledRequestId: txResult.fulfilledReq?.id ?? null,
    };
  } catch (e) {
    console.error("[createVehicleTripLog]", e);
    return { error: e instanceof Error ? e.message : "Failed to record trip. Please try again." };
  }
}

function revalidateTripPaths() {
  revalidatePath("/godown-keeper");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/godown-keeper/inventory");
  revalidatePath("/godown-keeper/delivery-requests");
  revalidatePath("/admin/godown");
  revalidatePath("/manager/godown");
  revalidatePath("/admin/approvals");
  revalidatePath("/manager/approvals");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/admin/delivery-requests");
  revalidatePath("/manager/delivery-requests");
  revalidatePath("/admin/vehicle-management");
  revalidatePath("/manager/vehicle-management");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/staff/stock");
  revalidatePath("/admin/daily-sheet");
  revalidatePath("/manager/daily-sheet");
  revalidatePath("/godown-keeper/daily-sheet");
  revalidatePath("/admin/expenses");
  revalidatePath("/manager/expenses");
  revalidatePath("/delivery-boy");
  revalidatePath("/delivery-boy/my-deliveries");
  revalidatePath("/delivery-boy/delivery-count");
  revalidatePath("/delivery-boy/monthly-report");
  revalidatePath("/delivery-boy/cylinder-closing");
  revalidatePath("/godown-keeper/cylinder-closing");
  revalidatePath("/manager/cylinder-closing");
  revalidatePath("/admin/cylinder-closing");
}

async function syncTripReturnToCylinderClosingTx(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  params: {
    agencyId: string;
    userId: string;
    userRole: string;
    tripLogId: string;
    vehicleId: string;
    tripDate: Date;
    closingId?: string | null;
    tripItems: Array<{
      productId: string;
      productName: string;
      loaded: number;
      unsoldReturned: number;
      emptyReturned: number;
    }>;
    notesStr?: string | null;
  }
) {
  const dateKey = getLocalDayBounds(params.tripDate).dateStr;
  const tripMeta = await tx.vehicleTripLog.findUnique({
    where: { id: params.tripLogId },
    select: { tripNumber: true },
  });
  const targetTripNumber = tripMeta?.tripNumber ?? 1;

  const closing = params.closingId
    ? await tx.cylinderClosing.findFirst({
        where: { id: params.closingId, agencyId: params.agencyId },
        include: { items: { orderBy: { createdAt: "asc" } } },
      })
    : (await tx.cylinderClosing.findFirst({
        where: {
          agencyId: params.agencyId,
          OR: [
            { tripLogId: params.tripLogId },
            { vehicleId: params.vehicleId, dateKey, tripNumber: targetTripNumber },
          ],
        },
        include: { items: { orderBy: { createdAt: "asc" } } },
      })) ??
      (await tx.cylinderClosing.findFirst({
        where: {
          agencyId: params.agencyId,
          vehicleId: params.vehicleId,
          dateKey,
          tripNumber: 1,
        },
        include: { items: { orderBy: { createdAt: "asc" } } },
      }));

  if (!closing) return null;

  const returnByProduct = new Map<
    string,
    { productName: string; loaded: number; filledRet: number; emptyRet: number }
  >();
  for (const row of params.tripItems) {
    if (!row?.productId) continue;
    const prev = returnByProduct.get(row.productId);
    returnByProduct.set(row.productId, {
      productName: row.productName || prev?.productName || "Cylinder",
      loaded: (prev?.loaded || 0) + (Number(row.loaded) || 0),
      filledRet: (prev?.filledRet || 0) + (Number(row.unsoldReturned) || 0),
      emptyRet: (prev?.emptyRet || 0) + (Number(row.emptyReturned) || 0),
    });
  }

  const existingIds = new Set<string>();
  const mergedItems: CylinderClosingItemDTO[] = closing.items.map((it) => {
    existingIds.add(it.productId);
    const matched = returnByProduct.get(it.productId);
    const filled = matched ? matched.filledRet : it.verifiedFilledQty;
    const empty = matched ? matched.emptyRet : it.verifiedEmptyQty;
    return {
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
      verifiedFilledQty: filled,
      verifiedEmptyQty: empty,
      verifiedDamagedQty: it.verifiedDamagedQty,
      isVerifiedByGodown: true,
      verifiedAt: (it.verifiedAt || new Date()).toISOString(),
      godownItemNotes: it.godownItemNotes,
      finalFilledQty: filled,
      finalEmptyQty: empty,
      finalDamagedQty: it.finalDamagedQty,
    };
  });

  // Add any extra/swapped product rows added on the Return Entry form
  for (const [productId, row] of returnByProduct.entries()) {
    if (existingIds.has(productId)) continue;
    mergedItems.push({
      productId,
      productName: row.productName,
      loadedQty: row.loaded,
      deliveredQty: 0,
      pendingQty: 0,
      expectedEmptyQty: 0,
      filledReturnQty: row.filledRet,
      emptyReturnQty: row.emptyRet,
      damagedQty: 0,
      flowType: "SWAPPED_PRODUCT",
      itemNotes: "Added via Vehicle Return Entry",
      verifiedFilledQty: row.filledRet,
      verifiedEmptyQty: row.emptyRet,
      verifiedDamagedQty: 0,
      isVerifiedByGodown: true,
      verifiedAt: new Date().toISOString(),
      godownItemNotes: "Added via Vehicle Return Entry",
      finalFilledQty: row.filledRet,
      finalEmptyQty: row.emptyRet,
      finalDamagedQty: 0,
    });
  }

  const nextStatus =
    closing.status === CylinderClosingStatus.CONFIRMED
      ? CylinderClosingStatus.CONFIRMED
      : CylinderClosingStatus.VERIFIED_BY_GODOWN;
  const aggregates = computeClosingAggregates(mergedItems, nextStatus);
  const prevTripIds = Array.isArray(closing.tripLogIds)
    ? (closing.tripLogIds as string[])
    : [];
  const mergedTripIds = Array.from(new Set([...prevTripIds, params.tripLogId]));
  const now = new Date();

  await tx.cylinderClosingItem.deleteMany({ where: { closingId: closing.id } });
  await tx.cylinderClosingItem.createMany({
    data: mergedItems.map((it) => ({
      closingId: closing.id,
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
      verifiedById: closing.godownKeeperId || params.userId,
      verifiedAt: it.verifiedAt ? new Date(it.verifiedAt) : now,
      godownItemNotes: it.godownItemNotes || null,
      finalFilledQty: it.finalFilledQty,
      finalEmptyQty: it.finalEmptyQty,
      finalDamagedQty: it.finalDamagedQty,
    })),
  });

  await tx.cylinderClosing.update({
    where: { id: closing.id },
    data: {
      ...aggregates,
      tripNumber: closing.tripNumber || targetTripNumber,
      tripLogId: closing.tripLogId || params.tripLogId,
      tripLogIds: mergedTripIds,
      syncedToTripLogs: true,
      status: nextStatus,
      godownKeeperId: closing.godownKeeperId || params.userId,
      godownVerifiedAt: closing.godownVerifiedAt || now,
      ...(params.notesStr && !closing.godownNotes ? { godownNotes: params.notesStr.trim() } : {}),
      lastEditedById: params.userId,
      lastEditedByRole: params.userRole,
      lastEditedAt: now,
    },
  });

  await tx.auditLog.create({
    data: {
      agencyId: params.agencyId,
      userId: params.userId,
      action: "SYNC_RETURN",
      entityType: "CylinderClosing",
      entityId: closing.id,
      details: {
        tripLogId: params.tripLogId,
        dateKey,
        role: params.userRole,
        ...aggregates,
      },
    },
  });

  return closing.id;
}

export async function updateTripStatus(id: string, formData: FormData) {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const tripStatus = formData.get("tripStatus") as string;
    const returnTimeStr = formData.get("returnTime") as string;
    const itemsStr = formData.get("items") as string;
    const notesStr = formData.get("notes") as string;
    const closingIdRaw = (formData.get("closingId") as string | null)?.trim() || null;

    let cylindersReturned = Number(formData.get("cylindersReturned")) || 0;
    let cylindersDelivered = Number(formData.get("cylindersDelivered")) || 0;
    let items: any[] | null = null;

    if (itemsStr) {
      try {
        items = JSON.parse(itemsStr);
        if (Array.isArray(items)) {
          cylindersReturned = items.reduce((sum, item) => sum + (Number(item.unsoldReturned) || 0), 0);
          cylindersDelivered = items.reduce((sum, item) => sum + (Number(item.emptyReturned) || 0), 0);
        }
      } catch (parseErr) {
        console.error("[updateTripStatus] JSON parse error on items:", parseErr);
      }
    }

    const returnLat = formData.get("returnLat") ? Number(formData.get("returnLat")) : null;
    const returnLng = formData.get("returnLng") ? Number(formData.get("returnLng")) : null;
    const returnAccuracy = formData.get("returnAccuracy") ? Number(formData.get("returnAccuracy")) : null;
    const agencyId = session.agencyId;

    const txResult = await prisma.$transaction(async (tx) => {
      const updated = await tx.vehicleTripLog.update({
        where: { id },
        data: {
          tripStatus: tripStatus as "LOADED" | "OUT_FOR_DELIVERY" | "RETURNED" | "PARTIAL_RETURN",
          returnTime: returnTimeStr ? new Date(returnTimeStr) : undefined,
          cylindersReturned,
          cylindersDelivered,
          items: items || undefined,
          notes: notesStr !== null ? notesStr : undefined,
          returnLat,
          returnLng,
          returnAccuracy,
        },
        include: {
          vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
          recordedBy: { select: { name: true } },
        },
      });

      const syncedClosingId = await syncTripReturnToCylinderClosingTx(tx, {
        agencyId,
        userId: session.userId,
        userRole: session.role,
        tripLogId: updated.id,
        vehicleId: updated.vehicleId,
        tripDate: updated.date,
        closingId: closingIdRaw,
        tripItems: Array.isArray(items) ? items : [],
        notesStr,
      });

      return { updated, syncedClosingId };
    });

    revalidateTripPaths();
    return {
      syncedClosingId: txResult.syncedClosingId,
      tripLog: {
        ...txResult.updated,
        date:          (txResult.updated.date          as Date).toISOString(),
        departureTime: txResult.updated.departureTime ? (txResult.updated.departureTime as Date).toISOString() : null,
        returnTime:    txResult.updated.returnTime    ? (txResult.updated.returnTime    as Date).toISOString() : null,
        createdAt:     (txResult.updated.createdAt    as Date).toISOString(),
        updatedAt:     (txResult.updated.updatedAt    as Date).toISOString(),
      },
    };
  } catch (e) {
    console.error("[updateTripStatus]", e);
    return { error: "Failed to update trip status." };
  }
}

/** Creates a single VehicleTripLog return entry when a CylinderClosing had no prior departure log, preventing duplicate records. */
export async function createVehicleReturnFromClosing(formData: FormData) {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const closingId = (formData.get("closingId") as string | null)?.trim();
    const vehicleId = (formData.get("vehicleId") as string | null)?.trim();
    const tripStatus = (formData.get("tripStatus") as string) || "RETURNED";
    const returnTimeStr = formData.get("returnTime") as string;
    const itemsStr = formData.get("items") as string;
    const notesStr = (formData.get("notes") as string) || null;

    if (!closingId || !vehicleId) {
      return { error: "Vehicle and Cylinder Closing reference are required." };
    }

    let items: any[] = [];
    try {
      const parsed = JSON.parse(itemsStr || "[]");
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }

    const cylindersLoaded = items.reduce((sum, item) => sum + (Number(item.loaded) || 0), 0);
    const cylindersReturned = items.reduce((sum, item) => sum + (Number(item.unsoldReturned) || 0), 0);
    const cylindersDelivered = items.reduce((sum, item) => sum + (Number(item.emptyReturned) || 0), 0);

    const returnLat = formData.get("returnLat") ? Number(formData.get("returnLat")) : null;
    const returnLng = formData.get("returnLng") ? Number(formData.get("returnLng")) : null;
    const returnAccuracy = formData.get("returnAccuracy") ? Number(formData.get("returnAccuracy")) : null;
    const agencyId = session.agencyId;

    const txResult = await prisma.$transaction(async (tx) => {
      const closing = await tx.cylinderClosing.findFirst({
        where: { id: closingId, agencyId },
        select: { id: true, date: true, dateKey: true, syncedToTripLogs: true, tripLogIds: true },
      });
      if (!closing) throw new Error("Linked Cylinder Closing not found.");

      const existingIds = Array.isArray(closing.tripLogIds)
        ? (closing.tripLogIds as string[]).filter(Boolean)
        : [];
      const existingTrip = existingIds.length > 0
        ? await tx.vehicleTripLog.findFirst({
            where: { id: existingIds[0], agencyId, isDeleted: false },
            select: { id: true },
          })
        : null;

      // Guard against creating duplicate trip logs
      const tripLog = existingTrip
        ? await tx.vehicleTripLog.update({
            where: { id: existingTrip.id },
            data: {
              tripStatus: tripStatus as "LOADED" | "OUT_FOR_DELIVERY" | "RETURNED" | "PARTIAL_RETURN",
              returnTime: returnTimeStr ? new Date(returnTimeStr) : new Date(),
              cylindersReturned,
              cylindersDelivered,
              items: items as any,
              notes: notesStr,
              returnLat,
              returnLng,
              returnAccuracy,
            },
            include: {
              vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
              recordedBy: { select: { name: true } },
            },
          })
        : await tx.vehicleTripLog.create({
            data: {
              vehicleId,
              date: closing.date,
              cylindersLoaded,
              cylindersReturned,
              cylindersDelivered,
              items: items as any,
              departureTime: null,
              returnTime: returnTimeStr ? new Date(returnTimeStr) : new Date(),
              tripStatus: tripStatus as "LOADED" | "OUT_FOR_DELIVERY" | "RETURNED" | "PARTIAL_RETURN",
              notes: notesStr,
              recordedById: session.userId,
              agencyId,
              returnLat,
              returnLng,
              returnAccuracy,
            },
            include: {
              vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
              recordedBy: { select: { name: true } },
            },
          });

      await syncTripReturnToCylinderClosingTx(tx, {
        agencyId,
        userId: session.userId,
        userRole: session.role,
        tripLogId: tripLog.id,
        vehicleId: tripLog.vehicleId,
        tripDate: tripLog.date,
        closingId: closing.id,
        tripItems: items,
        notesStr,
      });

      return tripLog;
    });

    revalidateTripPaths();
    return {
      syncedClosingId: closingId,
      tripLog: {
        ...txResult,
        date:          (txResult.date          as Date).toISOString(),
        departureTime: txResult.departureTime ? (txResult.departureTime as Date).toISOString() : null,
        returnTime:    txResult.returnTime    ? (txResult.returnTime    as Date).toISOString() : null,
        createdAt:     (txResult.createdAt    as Date).toISOString(),
        updatedAt:     (txResult.updatedAt    as Date).toISOString(),
      },
    };
  } catch (e) {
    console.error("[createVehicleReturnFromClosing]", e);
    return { error: e instanceof Error ? e.message : "Failed to save vehicle return." };
  }
}

export async function updateTripLog(id: string, formData: FormData) {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const vehicleId = formData.get("vehicleId") as string;
    const dateStr = formData.get("date") as string;
    const departureStr = formData.get("departureTime") as string;
    const returnStr = formData.get("returnTime") as string;
    const notesStr = formData.get("notes") as string;
    const tripStatus = formData.get("tripStatus") as string;
    const itemsStr = formData.get("items") as string;

    let cylindersLoaded: number | undefined = undefined;
    let cylindersReturned: number | undefined = undefined;
    let cylindersDelivered: number | undefined = undefined;
    let items: any[] | undefined = undefined;

    if (itemsStr) {
      try {
        items = JSON.parse(itemsStr);
        if (Array.isArray(items)) {
          cylindersLoaded = items.reduce((sum, item) => sum + (Number(item.loaded) || 0), 0);
          cylindersReturned = items.reduce((sum, item) => sum + (Number(item.unsoldReturned) || 0), 0);
          cylindersDelivered = items.reduce((sum, item) => sum + (Number(item.emptyReturned) || 0), 0);
        }
      } catch (parseErr) {
        console.error("[updateTripLog] JSON parse error on items:", parseErr);
      }
    }

    // ── Godown stock availability check for loaded quantities (on edit) ───────
    if (Array.isArray(items) && items.length > 0 && cylindersLoaded !== undefined) {
      const [stockMap, existingTrip] = await Promise.all([
        getUnifiedProductStockMap(session.agencyId),
        prisma.vehicleTripLog.findUnique({
          where: { id },
          select: { items: true },
        }),
      ]);

      // Add back this trip's previously loaded quantities before validating new totals
      const prevLoadedByProduct: Record<string, number> = {};
      const rawPrev = existingTrip?.items;
      const prevArr = Array.isArray(rawPrev) ? rawPrev : [];
      for (const pit of prevArr as any[]) {
        if (pit?.productId) {
          prevLoadedByProduct[pit.productId] =
            (prevLoadedByProduct[pit.productId] ?? 0) + (Number(pit.loaded) || 0);
        }
      }

      for (const item of items) {
        const requestedQty = Number(item.loaded) || 0;
        if (!item.productId || requestedQty <= 0) continue;
        const currentStock = Math.max(
          0,
          (stockMap[item.productId]?.godownStock ?? 0) + (prevLoadedByProduct[item.productId] ?? 0)
        );
        if (requestedQty > currentStock) {
          const product = await prisma.product.findUnique({
            where: { id: item.productId },
            select: { name: true },
          });
          const productName = product?.name ?? item.productName ?? "Unknown product";
          return {
            error: currentStock === 0
              ? `Cannot assign cylinders: "${productName}" has 0 filled stock in godown. You cannot dispatch cylinders when stock is zero.`
              : `Insufficient filled stock for "${productName}". Requested: ${requestedQty}, Available in godown: ${currentStock}. Cannot assign more than available stock.`,
          };
        }
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    const updateData: any = {
      vehicleId: vehicleId || undefined,
      date: dateStr ? new Date(dateStr) : undefined,
      notes: notesStr !== null ? notesStr : undefined,
      tripStatus: tripStatus || undefined,
    };

    if (departureStr !== undefined) {
      updateData.departureTime = departureStr ? new Date(departureStr) : null;
    }
    if (returnStr !== undefined) {
      updateData.returnTime = returnStr ? new Date(returnStr) : null;
    }
    if (items !== undefined) {
      updateData.items = items;
    }
    if (cylindersLoaded !== undefined) {
      updateData.cylindersLoaded = cylindersLoaded;
    }
    if (cylindersReturned !== undefined) {
      updateData.cylindersReturned = cylindersReturned;
    }
    if (cylindersDelivered !== undefined) {
      updateData.cylindersDelivered = cylindersDelivered;
    }

    const deliveryBoyIdRaw = (formData.get("deliveryBoyId") as string | null)?.trim() || "";
    const syncDeliveryBoy = formData.get("syncDeliveryBoy") === "1";

    const txResult = await prisma.$transaction(async (tx) => {
      let updatedVehicles = null;
      if ((syncDeliveryBoy || deliveryBoyIdRaw) && vehicleId) {
        updatedVehicles = await syncVehicleDeliveryBoyTx(
          tx,
          session.agencyId!,
          vehicleId,
          deliveryBoyIdRaw || null
        );
      }

      const updated = await tx.vehicleTripLog.update({
        where: { id },
        data: updateData,
        include: {
          vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
          recordedBy: { select: { name: true } },
        },
      });

      // Keep linked DeliveryCountRequest in sync when departure items/quantities are edited
      if (items !== undefined && cylindersLoaded !== undefined) {
        const linkedReq = await tx.deliveryCountRequest.findFirst({
          where: { tripLogId: id, agencyId: session.agencyId! },
          select: { id: true, isDirectFill: true },
        });
        if (linkedReq) {
          const syncedFulfilled = items
            .filter((it) => Number(it.loaded) > 0)
            .map((it) => ({
              productId: it.productId,
              productName: it.productName || "Product",
              loadedQty: Number(it.loaded) || 0,
            }));
          await tx.deliveryCountRequest.update({
            where: { id: linkedReq.id },
            data: {
              fulfilledItems: syncedFulfilled as any,
              totalLoaded: cylindersLoaded,
              godownNotes: notesStr !== null ? notesStr : undefined,
              ...(linkedReq.isDirectFill
                ? {
                    items: syncedFulfilled.map((it) => ({
                      productId: it.productId,
                      productName: it.productName,
                      requestedQty: it.loadedQty,
                    })) as any,
                    totalRequested: cylindersLoaded,
                  }
                : {}),
            },
          });
        }
      }

      return { updated, updatedVehicles };
    });

    revalidateTripPaths();

    return {
      tripLog: {
        ...txResult.updated,
        date:          (txResult.updated.date          as Date).toISOString(),
        departureTime: txResult.updated.departureTime ? (txResult.updated.departureTime as Date).toISOString() : null,
        returnTime:    txResult.updated.returnTime    ? (txResult.updated.returnTime    as Date).toISOString() : null,
        createdAt:     (txResult.updated.createdAt    as Date).toISOString(),
        updatedAt:     (txResult.updated.updatedAt    as Date).toISOString(),
      },
      updatedVehicles: txResult.updatedVehicles,
    };
  } catch (e) {
    console.error("[updateTripLog]", e);
    return { error: e instanceof Error ? e.message : "Failed to update trip log." };
  }
}

/* ── Soft Delete Trip Log ─────────────────────────────────────────────────────── */

export async function softDeleteTripLog(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
      return { success: false, error: "Unauthorized" };
    }
    if (!id) return { success: false, error: "Trip log ID is required" };

    const trip = await prisma.vehicleTripLog.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!trip) return { success: false, error: "Trip log not found" };

    await prisma.$transaction(async (tx) => {
      await tx.vehicleTripLog.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
        },
      });

      const linkedReq = await tx.deliveryCountRequest.findFirst({
        where: { tripLogId: id, agencyId: session.agencyId! },
        select: { id: true, isDirectFill: true },
      });
      if (linkedReq) {
        await tx.deliveryCountRequest.update({
          where: { id: linkedReq.id },
          data: {
            tripLogId: null,
            status: linkedReq.isDirectFill
              ? DeliveryRequestStatus.REJECTED
              : DeliveryRequestStatus.APPROVED,
            reviewNote: linkedReq.isDirectFill
              ? "Linked vehicle trip deleted"
              : "Vehicle trip deleted — ready for re-loading",
          },
        });
      }
    });

    revalidateTripPaths();
    return { success: true };
  } catch (err: any) {
    console.error("[softDeleteTripLog]", err);
    return { success: false, error: err?.message || "Failed to delete trip log" };
  }
}

/* ── Restore Trip Log ─────────────────────────────────────────────────────────── */

export async function restoreTripLog(id: string): Promise<{ success: boolean; tripLog?: any; error?: string }> {
  try {
    const session = await getSession();
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
      return { success: false, error: "Unauthorized" };
    }
    if (!id) return { success: false, error: "Trip log ID is required" };

    const trip = await prisma.vehicleTripLog.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!trip) return { success: false, error: "Trip log not found" };

    const updated = await prisma.vehicleTripLog.update({
      where: { id },
      data: {
        isDeleted: false,
        deletedAt: null,
      },
      include: {
        vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
        recordedBy: { select: { name: true } },
      },
    });

    revalidateTripPaths();
    return {
      success: true,
      tripLog: {
        ...updated,
        date: (updated.date as Date).toISOString(),
        departureTime: updated.departureTime ? (updated.departureTime as Date).toISOString() : null,
        returnTime: updated.returnTime ? (updated.returnTime as Date).toISOString() : null,
        createdAt: (updated.createdAt as Date).toISOString(),
        updatedAt: (updated.updatedAt as Date).toISOString(),
      },
    };
  } catch (err: any) {
    console.error("[restoreTripLog]", err);
    return { success: false, error: err?.message || "Failed to restore trip log" };
  }
}

/* ── Permanent Delete Trip Log ────────────────────────────────────────────────── */

export async function permanentDeleteTripLog(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN" || !session.agencyId) {
      return { success: false, error: "Unauthorized: Admin access required for permanent deletion" };
    }
    if (!id) return { success: false, error: "Trip log ID is required" };

    const trip = await prisma.vehicleTripLog.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!trip) return { success: false, error: "Trip log not found" };

    await prisma.vehicleTripLog.delete({
      where: { id },
    });

    revalidateTripPaths();
    return { success: true };
  } catch (err: any) {
    console.error("[permanentDeleteTripLog]", err);
    return { success: false, error: err?.message || "Failed to permanently delete trip log" };
  }
}


