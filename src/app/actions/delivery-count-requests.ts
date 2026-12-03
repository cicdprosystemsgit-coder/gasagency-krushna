"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { DeliveryRequestStatus } from "@/generated/prisma";
import { notifyRolesWithLink, notifyUserWithRoleLink } from "@/app/actions/notifications";
import { getLocalDayBounds, getUnifiedProductStockMap } from "@/lib/stock-accounting";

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
  const session = await getSession();
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  if (!["DELIVERY_BOY", "ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role)) {
    return { error: "Only delivery boys, godown keepers, or managers can submit delivery count requests" };
  }

  if (!data.items || data.items.length === 0) {
    return { error: "Please specify at least one product quantity" };
  }

  const validItems = data.items.filter((item) => Number(item.requestedQty) > 0);
  if (validItems.length === 0) {
    return { error: "Total requested quantity must be greater than 0" };
  }

  const totalRequested = validItems.reduce((sum, item) => sum + Number(item.requestedQty), 0);

  const parsedDate = new Date(data.date || new Date().toISOString());
  const { dayStart, dayEnd } = getLocalDayBounds(parsedDate);

  try {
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
        items: validItems as any,
        totalRequested,
        tripNumber: nextTripNumber,
        notes: data.notes?.trim() || null,
        status: DeliveryRequestStatus.PENDING,
        agencyId: session.agencyId,
      },
      include: {
        requestedBy: { select: { id: true, name: true, phone: true } },
      },
    });

    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");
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
  const session = await getSession();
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

    await prisma.deliveryCountRequest.delete({
      where: { id },
    });

    revalidatePath("/delivery-boy/delivery-count");
    revalidatePath("/delivery-boy/monthly-report");
    revalidatePath("/delivery-boy");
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
  const session = await getSession();
  if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  if (action === "REJECTED" && !reviewNote?.trim()) {
    return { error: "Rejection note is required" };
  }

  try {
    const existingReq = await prisma.deliveryCountRequest.findFirst({
      where: { id, agencyId: session.agencyId },
      select: {
        id: true,
        tripLogId: true,
        isDirectFill: true,
        totalLoaded: true,
        fulfilledAt: true,
      },
    });
    if (!existingReq) {
      return { error: "Delivery count request not found" };
    }

    const alreadyLoadedOnVehicle =
      !!existingReq.tripLogId || !!existingReq.isDirectFill || (existingReq.totalLoaded ?? 0) > 0;
    const nextStatus: DeliveryRequestStatus =
      action === "APPROVED" && alreadyLoadedOnVehicle
        ? DeliveryRequestStatus.FULFILLED
        : (action as DeliveryRequestStatus);

    const updated = await prisma.deliveryCountRequest.update({
      where: { id },
      data: {
        status: nextStatus,
        reviewedById: session.userId,
        reviewNote: reviewNote?.trim() || null,
        reviewedAt: new Date(),
      },
      include: {
        requestedBy: { select: { id: true, name: true, phone: true, role: true } },
        reviewedBy: { select: { id: true, name: true } },
      },
    });

    revalidatePath("/admin/approvals");
    revalidatePath("/manager/approvals");
    revalidatePath("/admin/delivery-requests");
    revalidatePath("/manager/delivery-requests");
    revalidatePath("/admin/daily-closing");
    revalidatePath("/manager/daily-closing");
    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/godown-keeper/delivery-requests");
    revalidatePath("/godown-keeper/godown");
    revalidatePath("/godown-keeper");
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
  const session = await getSession();
  if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  try {
    const targets = await prisma.deliveryCountRequest.findMany({
      where: {
        id: { in: ids },
        agencyId: session.agencyId,
        status: DeliveryRequestStatus.PENDING,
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
          id: { in: ids },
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

    revalidatePath("/admin/approvals");
    revalidatePath("/manager/approvals");
    revalidatePath("/admin/delivery-requests");
    revalidatePath("/manager/delivery-requests");
    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/godown-keeper/delivery-requests");
    revalidatePath("/godown-keeper/godown");
    revalidatePath("/godown-keeper");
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

    return { success: true, count: ids.length };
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
  const session = await getSession();
  if (
    !session ||
    !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) ||
    !session.agencyId
  ) {
    return { error: "Unauthorized. Godown keeper access required." };
  }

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

    const totalLoaded = (data.fulfilledItems || []).reduce(
      (sum, item) => sum + (Number(item.loadedQty) || 0),
      0
    );

    // ── Godown filled stock availability check per product ────────────────────
    const validFulfillItems = (data.fulfilledItems || []).filter((it) => Number(it.loadedQty) > 0);
    if (validFulfillItems.length > 0) {
      const stockMap = await getUnifiedProductStockMap(session.agencyId!);

      for (const item of validFulfillItems) {
        const requestedQty = Number(item.loadedQty);
        const available = Math.max(0, stockMap[item.productId]?.godownStock ?? 0);
        if (requestedQty > available) {
          return {
            error: `Insufficient filled godown stock for "${item.productName}". Requested: ${requestedQty}, Available in godown: ${available}. Please ensure godown stock is received from the company before dispatching to delivery vehicles.`,
          };
        }
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    const tripItems = (data.fulfilledItems || []).map((it) => ({
      productId: it.productId,
      productName: it.productName,
      loaded: Number(it.loadedQty) || 0,
      unsoldReturned: 0,
      emptyReturned: 0,
    }));

    const result = await prisma.$transaction(async (tx) => {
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
                items: tripItems as any,
                departureTime: existingLinkedTrip.departureTime || new Date(),
                tripStatus: "OUT_FOR_DELIVERY",
                notes: data.godownNotes || existingLinkedTrip.notes,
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
              items: tripItems as any,
              departureTime: new Date(),
              tripStatus: "OUT_FOR_DELIVERY",
              notes: data.godownNotes || `Loaded via daily delivery count request (Trip #${resolvedTripNumber})`,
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
          fulfilledItems: (data.fulfilledItems as any) || [],
          totalLoaded,
          tripNumber: resolvedTripNumber,
          tripLogId: linkedTripId,
          fuelLitres: data.fuelLitres != null && !isNaN(Number(data.fuelLitres)) ? Number(data.fuelLitres) : null,
          fuelAmount: data.fuelAmount != null && !isNaN(Number(data.fuelAmount)) ? Number(data.fuelAmount) : null,
          fuelType: data.fuelType?.trim() || null,
          godownNotes: data.godownNotes?.trim() || null,
          fulfilledAt: new Date(),
        },
        include: {
          requestedBy: { select: { id: true, name: true, phone: true, role: true } },
          fulfilledBy: { select: { id: true, name: true } },
        },
      });

      // 3. Synchronize with Old Flow: Automatically record Fuel Expense if fuelAmount > 0
      if (data.fuelAmount && Number(data.fuelAmount) > 0) {
        const fuelCategory = await tx.expenseCategory.findFirst({
          where: { agencyId: session.agencyId!, name: { equals: "Fuel", mode: "insensitive" } },
        });

        await tx.expense.create({
          data: {
            date: existing.date,
            amount: Number(data.fuelAmount),
            category: fuelCategory?.name || "Fuel",
            categoryId: fuelCategory?.id || null,
            description: `Vehicle Fuel (${data.fuelType || "Petrol"} ${data.fuelLitres || 0}L) - ${
              vehicle ? `${vehicle.vehicleNo} (${vehicle.vehicleName})` : "Delivery Vehicle"
            } [${updated.requestedBy.name}]`,
            addedById: session.userId,
            agencyId: session.agencyId!,
          },
        });
      }

      return updated;
    });

    // Revalidate all pages across BOTH old and new flows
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
    return { error: "Failed to fulfill vehicle loading request" };
  }
}

