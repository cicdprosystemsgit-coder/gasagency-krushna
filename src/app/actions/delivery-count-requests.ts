"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { DeliveryRequestStatus } from "@/generated/prisma";
import { notifyRolesWithLink, notifyUserWithRoleLink } from "@/lib/server/notifications";
import { getLocalDayBounds, getUnifiedProductStockMap } from "@/lib/stock-accounting";
import { lockStock, STOCK_TX_OPTIONS } from "@/lib/server/stock-lock";
import { firstError, id as idSchema } from "@/lib/validation/common";
import {
  DeliveryCountRequestSchema,
  DeliveryIdsSchema,
  DeliveryReviewSchema,
  FulfillDeliveryCountSchema,
} from "@/lib/validation/delivery-count";

/** Business-rule failure inside a transaction whose message is safe to show. */
class DeliveryCountError extends Error {}

/**
 * Replace client-sent product names with catalog names; `null` when any
 * product does not belong to the agency.
 */
async function withCatalogNames<T extends { productId: string }>(
  agencyId: string,
  items: T[]
): Promise<Array<T & { productName: string }> | null> {
  const ids = [...new Set(items.map((i) => i.productId))];
  if (ids.length === 0) return [];
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, agencyId },
    select: { id: true, name: true },
  });
  if (products.length !== ids.length) return null;
  const names = new Map(products.map((p) => [p.id, p.name]));
  return items.map((i) => ({ ...i, productName: names.get(i.productId)! }));
}

export interface DeliveryCountItemInput {
  productId: string;
  productName: string;
  requestedQty: number;
}

export interface FulfillItemInput {
  productId: string;
  productName: string;
  loadedQty: number;
}

export async function submitDeliveryCountRequest(data: {
  date: string;
  items: DeliveryCountItemInput[];
  notes?: string;
}) {
  const session = await getAuthorizedSession("deliveryCount", "create");
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  if (!["DELIVERY_BOY", "ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role)) {
    return { error: "Only delivery boys, godown keepers, or managers can submit delivery count requests" };
  }

  const parsed = DeliveryCountRequestSchema.safeParse(data);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const positive = parsed.data.items.filter((item) => item.requestedQty > 0);
  if (positive.length === 0) {
    return { error: "Total requested quantity must be greater than 0" };
  }

  const parsedDate = parsed.data.date;
  const { dayStart, dayEnd } = getLocalDayBounds(parsedDate);

  try {
    // Products must belong to this agency; names come from the catalog.
    const named = await withCatalogNames(session.agencyId, positive);
    if (!named) return { error: "One or more products were not found in your agency catalog." };
    const validItems = named.map((it) => ({
      productId: it.productId,
      productName: it.productName,
      requestedQty: it.requestedQty,
    }));
    const totalRequested = validItems.reduce((sum, item) => sum + item.requestedQty, 0);

    const existingForDay = await prisma.deliveryCountRequest.findMany({
      where: {
        agencyId: session.agencyId,
        requestedById: session.userId,
        date: { gte: dayStart, lte: dayEnd },
        status: { not: DeliveryRequestStatus.REJECTED },
      },
      select: { tripNumber: true },
    });
    const nextTripNumber =
      existingForDay.reduce((max, r) => Math.max(max, r.tripNumber || 1), 0) + 1;

    const request = await prisma.deliveryCountRequest.create({
      data: {
        date: parsedDate,
        requestedById: session.userId,
        items: validItems,
        totalRequested,
        tripNumber: nextTripNumber,
        notes: parsed.data.notes,
        status: DeliveryRequestStatus.PENDING,
        agencyId: session.agencyId,
      },
      include: {
        requestedBy: { select: { id: true, name: true, phone: true } },
      },
    });

    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/admin/approvals");
    revalidatePath("/manager/approvals");
    revalidatePath("/admin/delivery-requests");
    revalidatePath("/manager/delivery-requests");
    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/godown-keeper/godown");

    const requesterName = request.requestedBy?.name || session.name || "Delivery Boy";
    await Promise.all([
      notifyRolesWithLink({
        agencyId: session.agencyId,
        roles: ["ADMIN", "MANAGER"],
        type: "DELIVERY_REQUEST",
        title: "New Delivery Load Request",
        body: `${requesterName} requested ${totalRequested} cylinder(s) for delivery.`,
        subPath: "/approvals?tab=delivery",
        excludeUserId: session.userId,
      }),
      notifyRolesWithLink({
        agencyId: session.agencyId,
        roles: ["GODOWN_KEEPER"],
        type: "DELIVERY_REQUEST",
        title: "New Delivery Load Request",
        body: `${requesterName} requested ${totalRequested} cylinder(s) for delivery.`,
        subPath: "/delivery-requests",
        excludeUserId: session.userId,
      }),
    ]);

    return { success: true, request };
  } catch (error) {
    console.error("[submitDeliveryCountRequest]", error);
    return { error: "Failed to submit delivery count request" };
  }
}

export async function cancelDeliveryCountRequest(id: string) {
  const session = await getAuthorizedSession("deliveryCount", "create");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  try {
    const existing = await prisma.deliveryCountRequest.findFirst({
      where: {
        id,
        agencyId: session.agencyId,
        requestedById: session.role === "DELIVERY_BOY" ? session.userId : undefined,
        status: DeliveryRequestStatus.PENDING,
      },
    });

    if (!existing) {
      return { error: "Request not found or cannot be cancelled" };
    }

    // Conditional delete: a request reviewed/fulfilled meanwhile is kept.
    const removed = await prisma.deliveryCountRequest.deleteMany({
      where: { id: existing.id, agencyId: session.agencyId, status: DeliveryRequestStatus.PENDING },
    });
    if (removed.count !== 1) return { error: "Request not found or cannot be cancelled" };

    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/admin/approvals");
    revalidatePath("/manager/approvals");

    return { success: true };
  } catch (error) {
    console.error("[cancelDeliveryCountRequest]", error);
    return { error: "Failed to cancel request" };
  }
}

export async function reviewDeliveryCountRequest(
  id: string,
  action: "APPROVED" | "REJECTED",
  reviewNote?: string
) {
  const session = await getAuthorizedSession("deliveryCount", "update");
  if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const review = DeliveryReviewSchema.safeParse({ action, reviewNote });
  if (!review.success) return { error: firstError(review.error) };
  action = review.data.action;
  reviewNote = review.data.reviewNote || undefined;
  if (action === "REJECTED" && !reviewNote) {
    return { error: "Rejection note is required" };
  }
  if (!idSchema.safeParse(id).success) return { error: "Delivery count request not found" };

  try {
    const existingReq = await prisma.deliveryCountRequest.findFirst({
      where: { id, agencyId: session.agencyId },
      select: {
        id: true,
        status: true,
        requestedById: true,
        tripLogId: true,
        isDirectFill: true,
        totalLoaded: true,
        fulfilledAt: true,
      },
    });
    if (!existingReq) {
      return { error: "Delivery count request not found" };
    }
    if (existingReq.requestedById === session.userId && session.role !== "ADMIN") {
      return { error: "You cannot review your own request." };
    }

    const alreadyLoadedOnVehicle =
      !!existingReq.tripLogId || !!existingReq.isDirectFill || (existingReq.totalLoaded ?? 0) > 0;
    const nextStatus: DeliveryRequestStatus =
      action === "APPROVED" && alreadyLoadedOnVehicle
        ? DeliveryRequestStatus.FULFILLED
        : (action as DeliveryRequestStatus);

    // Workflow: approve only from PENDING; reject from PENDING or APPROVED
    // (never undo a fulfilled/loaded request). Conditional = no double review.
    const from: DeliveryRequestStatus[] = action === "APPROVED"
      ? [DeliveryRequestStatus.PENDING]
      : [DeliveryRequestStatus.PENDING, DeliveryRequestStatus.APPROVED];
    const claimed = await prisma.deliveryCountRequest.updateMany({
      where: { id, agencyId: session.agencyId, status: { in: from } },
      data: {
        status: nextStatus,
        reviewedById: session.userId,
        reviewNote: reviewNote || null,
        reviewedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      return { error: "This request was already reviewed or fulfilled." };
    }

    const updated = await prisma.deliveryCountRequest.findUniqueOrThrow({
      where: { id },
      include: {
        requestedBy: { select: { id: true, name: true, phone: true, role: true } },
        reviewedBy: { select: { id: true, name: true } },
      },
    });

    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/admin/approvals");
    revalidatePath("/manager/approvals");
    revalidatePath("/admin/delivery-requests");
    revalidatePath("/manager/delivery-requests");
    revalidatePath("/admin/daily-closing");
    revalidatePath("/manager/daily-closing");
    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/godown-keeper/delivery-requests");
    revalidatePath("/godown-keeper/godown");
    revalidatePath("/godown-keeper");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");

    const isApproved = action === "APPROVED";
    await notifyUserWithRoleLink({
      agencyId: session.agencyId,
      userId: updated.requestedBy.id,
      userRole: updated.requestedBy.role,
      type: isApproved ? "DELIVERY_APPROVED" : "DELIVERY_REJECTED",
      title: isApproved ? "Delivery Request Approved" : "Delivery Request Rejected",
      body: `Your request for ${updated.totalRequested} cylinder(s) was ${action.toLowerCase()} by ${session.name || "Manager"}.${!isApproved && reviewNote ? ` Reason: ${reviewNote.trim()}` : ""}`,
      subPath: "/delivery-count",
    });

    return { success: true, request: updated };
  } catch (error) {
    console.error("[reviewDeliveryCountRequest]", error);
    return { error: "Failed to review delivery count request" };
  }
}

export async function bulkReviewDeliveryCountRequests(
  ids: string[],
  action: "APPROVED" | "REJECTED",
  reviewNote?: string
) {
  const session = await getAuthorizedSession("deliveryCount", "update");
  if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const review = DeliveryReviewSchema.safeParse({ action, reviewNote });
  if (!review.success) return { error: firstError(review.error) };
  const idsParsed = DeliveryIdsSchema.safeParse(ids);
  if (!idsParsed.success) return { error: firstError(idsParsed.error) };
  action = review.data.action;
  reviewNote = review.data.reviewNote || undefined;
  ids = idsParsed.data;

  try {
    const targets = await prisma.deliveryCountRequest.findMany({
      where: {
        id: { in: ids },
        agencyId: session.agencyId,
        status: DeliveryRequestStatus.PENDING,
        // Nobody bulk-approves their own request (ADMIN excepted).
        ...(session.role === "ADMIN" ? {} : { requestedById: { not: session.userId } }),
      },
      select: {
        id: true,
        tripLogId: true,
        isDirectFill: true,
        totalLoaded: true,
        totalRequested: true,
        requestedBy: { select: { id: true, role: true } },
      },
    });

    const now = new Date();
    if (action === "APPROVED") {
      const directIds = targets
        .filter((t) => !!t.tripLogId || !!t.isDirectFill || (t.totalLoaded ?? 0) > 0)
        .map((t) => t.id);
      const normalIds = targets
        .filter((t) => !directIds.includes(t.id))
        .map((t) => t.id);

      await prisma.$transaction([
        ...(directIds.length > 0
          ? [
              prisma.deliveryCountRequest.updateMany({
                where: { id: { in: directIds }, agencyId: session.agencyId, status: DeliveryRequestStatus.PENDING },
                data: {
                  status: DeliveryRequestStatus.FULFILLED,
                  reviewedById: session.userId,
                  reviewNote: reviewNote?.trim() || null,
                  reviewedAt: now,
                },
              }),
            ]
          : []),
        ...(normalIds.length > 0
          ? [
              prisma.deliveryCountRequest.updateMany({
                where: { id: { in: normalIds }, agencyId: session.agencyId, status: DeliveryRequestStatus.PENDING },
                data: {
                  status: DeliveryRequestStatus.APPROVED,
                  reviewedById: session.userId,
                  reviewNote: reviewNote?.trim() || null,
                  reviewedAt: now,
                },
              }),
            ]
          : []),
      ]);
    } else {
      await prisma.deliveryCountRequest.updateMany({
        where: {
          id: { in: targets.map((t) => t.id) },
          agencyId: session.agencyId,
          status: DeliveryRequestStatus.PENDING,
        },
        data: {
          status: DeliveryRequestStatus.REJECTED,
          reviewedById: session.userId,
          reviewNote: reviewNote?.trim() || null,
          reviewedAt: now,
        },
      });
    }

    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/admin/approvals");
    revalidatePath("/manager/approvals");
    revalidatePath("/admin/delivery-requests");
    revalidatePath("/manager/delivery-requests");
    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/godown-keeper/delivery-requests");
    revalidatePath("/godown-keeper/godown");
    revalidatePath("/godown-keeper");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");

    const isApproved = action === "APPROVED";
    await Promise.all(
      targets.map((t) =>
        notifyUserWithRoleLink({
          agencyId: session.agencyId!,
          userId: t.requestedBy.id,
          userRole: t.requestedBy.role,
          type: isApproved ? "DELIVERY_APPROVED" : "DELIVERY_REJECTED",
          title: isApproved ? "Delivery Request Approved" : "Delivery Request Rejected",
          body: `Your request for ${t.totalRequested} cylinder(s) was ${action.toLowerCase()} by ${session.name || "Manager"}.${!isApproved && reviewNote ? ` Reason: ${reviewNote.trim()}` : ""}`,
          subPath: "/delivery-count",
        })
      )
    );

    return { success: true, count: targets.length };
  } catch (error) {
    console.error("[bulkReviewDeliveryCountRequests]", error);
    return { error: "Failed to perform bulk review" };
  }
}

export async function fulfillDeliveryCountRequest(
  id: string,
  data: {
    fulfilledItems: FulfillItemInput[];
    fuelLitres?: number;
    fuelAmount?: number;
    fuelType?: string;
    godownNotes?: string;
  }
) {
  const session = await getAuthorizedSession("deliveryCount", "update");
  if (!session ||
    !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized. Godown keeper access required." };
  }

  const parsed = FulfillDeliveryCountSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  if (!idSchema.safeParse(id).success) return { error: "Request not found" };
  const fuelLitres = parsed.data.fuelLitres ?? null;
  const fuelAmount = parsed.data.fuelAmount ?? null;
  const fuelType = parsed.data.fuelType;
  const godownNotes = parsed.data.godownNotes;

  try {
    const existing = await prisma.deliveryCountRequest.findFirst({
      where: { id, agencyId: session.agencyId },
    });

    if (!existing) return { error: "Request not found" };
    if (
      existing.status !== DeliveryRequestStatus.APPROVED &&
      existing.status !== DeliveryRequestStatus.PENDING
    ) {
      return { error: `Request must be PENDING or APPROVED before vehicle loading (Current status: ${existing.status})` };
    }

    const fulfilledItems = await withCatalogNames(session.agencyId, parsed.data.fulfilledItems);
    if (!fulfilledItems) return { error: "One or more products were not found in your agency catalog." };
    const totalLoaded = fulfilledItems.reduce((sum, item) => sum + item.loadedQty, 0);

    const tripItems = fulfilledItems.map((it) => ({
      productId: it.productId,
      productName: it.productName,
      loaded: it.loadedQty,
      unsoldReturned: 0,
      emptyReturned: 0,
    }));

    const agencyId = session.agencyId;
    const result = await prisma.$transaction(async (tx) => {
      // 0. Claim the request first: a second (double-click / concurrent) fulfil
      //    finds it already FULFILLED and loads nothing.
      const claimed = await tx.deliveryCountRequest.updateMany({
        where: {
          id,
          agencyId,
          status: { in: [DeliveryRequestStatus.PENDING, DeliveryRequestStatus.APPROVED] },
        },
        data: { status: DeliveryRequestStatus.FULFILLED },
      });
      if (claimed.count !== 1) throw new DeliveryCountError("This request was already fulfilled or reviewed.");

      // Godown FILLED stock check (summed per product) under per-product locks.
      const requested = new Map<string, { qty: number; name: string }>();
      for (const it of fulfilledItems) {
        if (it.loadedQty <= 0) continue;
        const prev = requested.get(it.productId);
        requested.set(it.productId, { qty: (prev?.qty ?? 0) + it.loadedQty, name: it.productName });
      }
      if (requested.size > 0) {
        await lockStock(tx, agencyId, [...requested.keys()]);
        const stockMap = await getUnifiedProductStockMap(agencyId, tx);
        for (const [productId, { qty, name }] of requested) {
          const available = Math.max(0, stockMap[productId]?.godownStock ?? 0);
          if (qty > available) {
            throw new DeliveryCountError(
              `Insufficient filled godown stock for "${name}". Requested: ${qty}, Available in godown: ${available}. Please ensure godown stock is received from the company before dispatching to delivery vehicles.`
            );
          }
        }
      }

      // 1. Find delivery boy's assigned vehicle
      const vehicle = await tx.deliveryVehicle.findUnique({
        where: { assignedToId: existing.requestedById },
      });

      let linkedTripId = existing.tripLogId || null;
      let resolvedTripNumber = existing.tripNumber || 1;

      if (vehicle) {
        const { dayStart, dayEnd } = getLocalDayBounds(existing.date);

        if (linkedTripId) {
          // Only update the exact linked trip if one was already tied to this request
          const existingLinkedTrip = await tx.vehicleTripLog.findFirst({
            where: { id: linkedTripId, agencyId: session.agencyId!, isDeleted: false },
            select: { id: true, tripNumber: true, departureTime: true, notes: true },
          });
          if (existingLinkedTrip) {
            resolvedTripNumber = existingLinkedTrip.tripNumber || 1;
            await tx.vehicleTripLog.update({
              where: { id: existingLinkedTrip.id },
              data: {
                cylindersLoaded: totalLoaded,
                items: tripItems,
                departureTime: existingLinkedTrip.departureTime || new Date(),
                tripStatus: "OUT_FOR_DELIVERY",
                notes: godownNotes || existingLinkedTrip.notes,
              },
            });
          } else {
            linkedTripId = null;
          }
        }

        if (!linkedTripId) {
          // Multi-trip safe: ALWAYS create a new VehicleTripLog (Trip #1, #2, #3...) instead of overwriting earlier trips
          const dayTrips = await tx.vehicleTripLog.findMany({
            where: {
              agencyId: session.agencyId!,
              vehicleId: vehicle.id,
              isDeleted: false,
              date: { gte: dayStart, lte: dayEnd },
            },
            select: { tripNumber: true },
          });
          resolvedTripNumber =
            dayTrips.reduce((max, t) => Math.max(max, t.tripNumber || 1), 0) + 1;

          const createdTrip = await tx.vehicleTripLog.create({
            data: {
              vehicleId: vehicle.id,
              date: existing.date,
              tripNumber: resolvedTripNumber,
              deliveryRequestId: existing.id,
              cylindersLoaded: totalLoaded,
              cylindersReturned: 0,
              cylindersDelivered: 0,
              items: tripItems,
              departureTime: new Date(),
              tripStatus: "OUT_FOR_DELIVERY",
              notes: godownNotes || `Loaded via daily delivery count request (Trip #${resolvedTripNumber})`,
              recordedById: session.userId,
              agencyId: session.agencyId!,
            },
          });
          linkedTripId = createdTrip.id;
        }
      }

      // 2. Update the delivery count request to FULFILLED & link to the exact VehicleTripLog
      const updated = await tx.deliveryCountRequest.update({
        where: { id },
        data: {
          status: DeliveryRequestStatus.FULFILLED,
          fulfilledById: session.userId,
          reviewedById: existing.reviewedById || session.userId,
          reviewedAt: existing.reviewedAt || new Date(),
          reviewNote: existing.reviewNote || (existing.status === DeliveryRequestStatus.PENDING ? "Accepted & dispatched directly at godown" : null),
          fulfilledItems,
          totalLoaded,
          tripNumber: resolvedTripNumber,
          tripLogId: linkedTripId,
          fuelLitres,
          fuelAmount,
          fuelType,
          godownNotes,
          fulfilledAt: new Date(),
        },
        include: {
          requestedBy: { select: { id: true, name: true, phone: true, role: true } },
          fulfilledBy: { select: { id: true, name: true } },
        },
      });

      // 3. Synchronize with Old Flow: Automatically record Fuel Expense if fuelAmount > 0
      if (fuelAmount && fuelAmount > 0) {
        const fuelCategory = await tx.expenseCategory.findFirst({
          where: { agencyId: session.agencyId!, name: { equals: "Fuel", mode: "insensitive" } },
        });

        await tx.expense.create({
          data: {
            date: existing.date,
            amount: fuelAmount,
            category: fuelCategory?.name || "Fuel",
            categoryId: fuelCategory?.id || null,
            description: `Vehicle Fuel (${fuelType || "Petrol"} ${fuelLitres || 0}L) - ${
              vehicle ? `${vehicle.vehicleNo} (${vehicle.vehicleName})` : "Delivery Vehicle"
            } [${updated.requestedBy.name}]`,
            addedById: session.userId,
            agencyId: session.agencyId!,
          },
        });
      }

      return updated;
    }, STOCK_TX_OPTIONS);

    // Revalidate all pages across BOTH old and new flows
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/godown-keeper/delivery-requests");
    revalidatePath("/godown-keeper/godown");
    revalidatePath("/godown-keeper/stock");
    revalidatePath("/godown-keeper/inventory");
    revalidatePath("/godown-keeper");
    revalidatePath("/admin/delivery-requests");
    revalidatePath("/manager/delivery-requests");
    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/admin/vehicle-management");
    revalidatePath("/manager/vehicle-management");
    revalidatePath("/admin/expenses");
    revalidatePath("/manager/expenses");
    revalidatePath("/admin");
    revalidatePath("/manager");
    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");
    revalidatePath("/delivery-boy/my-deliveries");

    await notifyUserWithRoleLink({
      agencyId: session.agencyId,
      userId: result.requestedBy.id,
      userRole: result.requestedBy.role,
      type: "DELIVERY_FULFILLED",
      title: "Vehicle Loaded & Dispatched",
      body: `${totalLoaded} cylinder(s) have been loaded into your vehicle by ${session.name || "Godown Keeper"}.`,
      subPath: "/delivery-count",
    });

    return { success: true, request: result };
  } catch (error) {
    console.error("[fulfillDeliveryCountRequest]", error);
    if (error instanceof DeliveryCountError) return { error: error.message };
    return { error: "Failed to fulfill vehicle loading request" };
  }
}

