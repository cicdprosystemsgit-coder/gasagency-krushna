"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { DeliveryRequestStatus, CylinderClosingStatus, CylinderFlowType, type Prisma } from "@/generated/prisma";
import { getLocalDayBounds, getUnifiedProductStockMap } from "@/lib/stock-accounting";
import { notifyRolesWithLink, notifyUserWithRoleLink } from "@/lib/server/notifications";
import {
  computeClosingAggregates,
  type CylinderClosingItemDTO,
  type CylinderFlowTypeValue,
} from "@/lib/cylinder-closing-helpers";
import { lockStock, STOCK_TX_OPTIONS } from "@/lib/server/stock-lock";
import { businessDate, firstError, formDataToObject, id as idSchema, optionalId, optionalText } from "@/lib/validation/common";
import { parseCoord } from "@/lib/validation/godown";
import {
  FuelSchema,
  TripItemsSchema,
  VehicleSchema,
  optionalDateTime,
  tripStatus as tripStatusSchema,
  tripTotals,
  type TripItem,
} from "@/lib/validation/vehicles";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Validation / business-rule failure whose message is safe to show the user. */
class VehicleInputError extends Error {}

/** Legacy scalar count field (used only when no `items` rows were sent). */
function formCount(v: FormDataEntryValue | null): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : 0;
}

/** Only messages we wrote ourselves reach the client; anything else is generic. */
function safeError(e: unknown, fallback: string) {
  if (e instanceof VehicleInputError) return e.message;
  // DB unique (agencyId, vehicleNo)
  const err = e as { code?: string; meta?: { target?: unknown } } | null;
  if (err?.code === "P2002" && String(err.meta?.target ?? "").includes("vehicleNo")) {
    return "A vehicle with this number already exists";
  }
  return fallback;
}

/**
 * Parse the trip `items` JSON: shape/bounds via schema, products must belong to
 * the agency, product names come from the catalog. `null` raw → `undefined`
 * (field not sent).
 */
async function parseTripItems(
  raw: FormDataEntryValue | null,
  agencyId: string
): Promise<{ items?: Array<TripItem & { productName: string }>; error?: string }> {
  if (raw == null || raw === "") return {};
  let json: unknown;
  try {
    json = JSON.parse(String(raw));
  } catch {
    return { error: "Invalid trip items" };
  }
  const parsed = TripItemsSchema.safeParse(json);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const ids = [...new Set(parsed.data.map((i) => i.productId))];
  const products = ids.length
    ? await prisma.product.findMany({ where: { id: { in: ids }, agencyId }, select: { id: true, name: true } })
    : [];
  if (products.length !== ids.length) return { error: "One or more products were not found in your agency catalog." };
  const names = new Map(products.map((p) => [p.id, p.name]));
  return { items: parsed.data.map((i) => ({ ...i, productName: names.get(i.productId)! })) };
}

/**
 * Godown FILLED-stock check for loaded quantities, under per-product locks.
 * `prevLoaded` adds back what this trip already loaded (edits).
 */
async function assertGodownStockTx(
  tx: Tx,
  agencyId: string,
  items: TripItem[],
  prevLoaded: Record<string, number> = {}
) {
  const requested = new Map<string, { qty: number; name: string }>();
  for (const it of items) {
    if (it.loaded <= 0) continue;
    const prev = requested.get(it.productId);
    requested.set(it.productId, { qty: (prev?.qty ?? 0) + it.loaded, name: it.productName ?? "Unknown product" });
  }
  if (requested.size === 0) return;

  await lockStock(tx, agencyId, [...requested.keys()]);
  const stockMap = await getUnifiedProductStockMap(agencyId, tx);
  for (const [productId, { qty, name }] of requested) {
    const available = Math.max(0, (stockMap[productId]?.godownStock ?? 0) + (prevLoaded[productId] ?? 0));
    if (qty > available) {
      throw new VehicleInputError(
        available === 0
          ? `Cannot assign cylinders: "${name}" has 0 filled stock in godown. You cannot dispatch cylinders when stock is zero.`
          : `Insufficient filled stock for "${name}". Requested: ${qty}, Available in godown: ${available}. Cannot assign more than available stock.`
      );
    }
  }
}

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
      throw new VehicleInputError("Selected delivery boy was not found or is inactive.");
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
    const session = await getAuthorizedSession("vehicles", "create");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const parsed = VehicleSchema.safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { vehicleNo, vehicleName, vehicleType, assignedToId, notes } = parsed.data;
    if (!vehicleName) return { error: "Vehicle name is required" };
    if (assignedToId && !(await assertOwned({ agencyId: session.agencyId }, "user", assignedToId))) {
      return { error: "Selected delivery boy was not found." };
    }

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
    return { error: safeError(e, "Failed to create vehicle. Please try again.") };
  }
}

export async function updateDeliveryVehicle(id: string, formData: FormData) {
  try {
    const session = await getAuthorizedSession("vehicles", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const idParsed = idSchema.safeParse(id);
    if (!idParsed.success) return { error: "Vehicle not found." };
    const parsed = VehicleSchema.safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { vehicleNo, vehicleType, assignedToId, notes, status } = parsed.data;
    // Blank name keeps the current one (the edit form may omit it).
    const vehicleName = parsed.data.vehicleName || undefined;
    if (!(await assertOwned({ agencyId: session.agencyId }, "deliveryVehicle", id))) {
      return { error: "Vehicle not found." };
    }
    if (assignedToId && !(await assertOwned({ agencyId: session.agencyId }, "user", assignedToId))) {
      return { error: "Selected delivery boy was not found." };
    }

    // If assigning to a new delivery boy, first clear any existing assignment for that boy
    if (assignedToId) {
      await prisma.deliveryVehicle.updateMany({
        where: { assignedToId, agencyId: session.agencyId, id: { not: id } },
        data: { assignedToId: null },
      });
    }

    const vehicle = await prisma.deliveryVehicle.update({
      where: { id, agencyId: session.agencyId },
      data: { vehicleNo, vehicleName, vehicleType, assignedToId, notes, status },
      include: { assignedTo: { select: { id: true, name: true } } },
    });

    revalidatePath("/admin/godown");
    revalidatePath("/manager/godown");
    revalidatePath("/admin/vehicle-management");
    revalidatePath("/manager/vehicle-management");
    return { vehicle };
  } catch (e) {
    console.error("[updateDeliveryVehicle]", e);
    return { error: safeError(e, "Failed to update vehicle.") };
  }
}

export async function deleteDeliveryVehicle(id: string) {
  try {
    const session = await getAuthorizedSession("vehicles", "delete");
    if (!session || session.role !== "ADMIN" || !session.agencyId)
      return { error: "Unauthorized" };

    // Tenant-scoped delete: an admin can only delete vehicles of their own agency.
    const deleted = await prisma.deliveryVehicle.deleteMany({
      where: { id, agencyId: session.agencyId },
    });
    if (deleted.count === 0) return { error: "Vehicle not found." };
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
    const session = await getAuthorizedSession("vehicles", "create");
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const vehicleParsed = idSchema.safeParse(formData.get("vehicleId") ?? "");
    if (!vehicleParsed.success) return { error: "Vehicle is required" };
    const vehicleId = vehicleParsed.data;
    if (!(await assertOwned({ agencyId: session.agencyId }, "deliveryVehicle", vehicleId))) {
      return { error: "Vehicle not found." };
    }

    const dateParsed = businessDate.safeParse(formData.get("date") ?? "");
    if (!dateParsed.success) return { error: firstError(dateParsed.error) };
    const departureParsed = optionalDateTime.safeParse(formData.get("departureTime"));
    if (!departureParsed.success) return { error: firstError(departureParsed.error) };

    const itemsResult = await parseTripItems(formData.get("items"), session.agencyId);
    if (itemsResult.error) return { error: itemsResult.error };
    const items = itemsResult.items ?? null;
    // Totals are always recomputed from the rows; client-sent totals are ignored.
    const cylindersLoaded = items ? tripTotals(items).loaded : 0;

    const fuelParsed = FuelSchema.safeParse(formDataToObject(formData));
    if (!fuelParsed.success) return { error: firstError(fuelParsed.error) };
    const fuelLitres = fuelParsed.data.fuelLitres ?? null;
    const fuelAmount = fuelParsed.data.fuelAmount ?? null;
    const fuelTypeRaw = fuelParsed.data.fuelType;

    const idsParsed = optionalId.safeParse(formData.get("deliveryBoyId"));
    const reqParsed = optionalId.safeParse(formData.get("deliveryRequestId"));
    const notesParsed = optionalText(500, "Notes").safeParse(formData.get("notes"));
    if (!idsParsed.success || !reqParsed.success) return { error: "Invalid request" };
    if (!notesParsed.success) return { error: firstError(notesParsed.error) };

    const departureLat = parseCoord(formData.get("departureLat"), 90);
    const departureLng = parseCoord(formData.get("departureLng"), 180);
    const departureAccuracy = parseCoord(formData.get("departureAccuracy"), 100_000);
    const deliveryBoyIdRaw = idsParsed.data ?? "";
    const syncDeliveryBoy = formData.get("syncDeliveryBoy") === "1";
    const deliveryRequestId = reqParsed.data ?? "";
    const notesStr = notesParsed.data;
    const agencyId = session.agencyId!;
    const tripDate = dateParsed.data;
    const departureTime = departureParsed.data ?? null;

    const txResult = await prisma.$transaction(async (tx) => {
      // Godown FILLED stock check under per-product locks (no overselling races).
      if (items) await assertGodownStockTx(tx, agencyId, items);

      let updatedVehicles = null;
      if (syncDeliveryBoy || deliveryBoyIdRaw) {
        updatedVehicles = await syncVehicleDeliveryBoyTx(
          tx,
          agencyId,
          vehicleId,
          deliveryBoyIdRaw || null
        );
      }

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
          departureTime,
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
            date: tripDate,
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
    }, STOCK_TX_OPTIONS);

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
    return { error: safeError(e, "Failed to record trip. Please try again.") };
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
    const session = await getAuthorizedSession("vehicles", "update");
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const idParsed = idSchema.safeParse(id);
    if (!idParsed.success) return { error: "Trip log not found." };
    const statusParsed = tripStatusSchema.safeParse(formData.get("tripStatus"));
    if (!statusParsed.success) return { error: "Invalid trip status." };
    const tripStatus = statusParsed.data;
    const returnParsed = optionalDateTime.safeParse(formData.get("returnTime"));
    if (!returnParsed.success) return { error: firstError(returnParsed.error) };
    const closingParsed = optionalId.safeParse(formData.get("closingId"));
    if (!closingParsed.success) return { error: "Invalid cylinder closing reference." };
    const closingIdRaw = closingParsed.data;
    const notesRaw = formData.get("notes");
    const notesParsed = optionalText(500, "Notes").safeParse(notesRaw);
    if (!notesParsed.success) return { error: firstError(notesParsed.error) };
    // `null` (field not sent) leaves existing notes untouched.
    const notesStr = notesRaw === null ? null : notesParsed.data ?? "";

    const itemsResult = await parseTripItems(formData.get("items"), session.agencyId);
    if (itemsResult.error) return { error: itemsResult.error };
    const items = itemsResult.items ?? null;
    const totals = items ? tripTotals(items) : null;

    const returnLat = parseCoord(formData.get("returnLat"), 90);
    const returnLng = parseCoord(formData.get("returnLng"), 180);
    const returnAccuracy = parseCoord(formData.get("returnAccuracy"), 100_000);
    const agencyId = session.agencyId;

    const txResult = await prisma.$transaction(async (tx) => {
      const updated = await tx.vehicleTripLog.update({
        where: { id, agencyId },
        data: {
          tripStatus,
          returnTime: returnParsed.data,
          cylindersReturned: totals ? totals.returned : formCount(formData.get("cylindersReturned")),
          cylindersDelivered: totals ? totals.delivered : formCount(formData.get("cylindersDelivered")),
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
    const session = await getAuthorizedSession("vehicles", "create");
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const closingParsed = idSchema.safeParse(formData.get("closingId") ?? "");
    const vehicleParsed = idSchema.safeParse(formData.get("vehicleId") ?? "");
    if (!closingParsed.success || !vehicleParsed.success) {
      return { error: "Vehicle and Cylinder Closing reference are required." };
    }
    const closingId = closingParsed.data;
    const vehicleId = vehicleParsed.data;
    if (!(await assertOwned({ agencyId: session.agencyId }, "deliveryVehicle", vehicleId))) {
      return { error: "Vehicle not found." };
    }

    const statusParsed = tripStatusSchema.safeParse(formData.get("tripStatus") || "RETURNED");
    if (!statusParsed.success) return { error: "Invalid trip status." };
    const tripStatus = statusParsed.data;
    const returnParsed = optionalDateTime.safeParse(formData.get("returnTime"));
    if (!returnParsed.success) return { error: firstError(returnParsed.error) };
    const returnTime = returnParsed.data ?? new Date();
    const notesParsed = optionalText(500, "Notes").safeParse(formData.get("notes"));
    if (!notesParsed.success) return { error: firstError(notesParsed.error) };
    const notesStr = notesParsed.data;

    const itemsResult = await parseTripItems(formData.get("items"), session.agencyId);
    if (itemsResult.error) return { error: itemsResult.error };
    const items = itemsResult.items ?? [];
    const totals = tripTotals(items);
    const cylindersLoaded = totals.loaded;
    const cylindersReturned = totals.returned;
    const cylindersDelivered = totals.delivered;

    const returnLat = parseCoord(formData.get("returnLat"), 90);
    const returnLng = parseCoord(formData.get("returnLng"), 180);
    const returnAccuracy = parseCoord(formData.get("returnAccuracy"), 100_000);
    const agencyId = session.agencyId;

    const txResult = await prisma.$transaction(async (tx) => {
      const closing = await tx.cylinderClosing.findFirst({
        where: { id: closingId, agencyId },
        select: { id: true, date: true, dateKey: true, syncedToTripLogs: true, tripLogIds: true },
      });
      if (!closing) throw new VehicleInputError("Linked Cylinder Closing not found.");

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
              tripStatus,
              returnTime: returnTime,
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
              returnTime: returnTime,
              tripStatus,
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
    return { error: safeError(e, "Failed to save vehicle return.") };
  }
}

export async function updateTripLog(id: string, formData: FormData) {
  try {
    const session = await getAuthorizedSession("vehicles", "update");
    if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    const idParsed = idSchema.safeParse(id);
    if (!idParsed.success) return { error: "Trip log not found." };
    const agencyId = session.agencyId;
    const existingTrip = await prisma.vehicleTripLog.findFirst({
      where: { id, agencyId },
      select: { items: true },
    });
    if (!existingTrip) return { error: "Trip log not found." };

    const vehicleParsed = optionalId.safeParse(formData.get("vehicleId"));
    if (!vehicleParsed.success) return { error: "Vehicle not found." };
    const vehicleId = vehicleParsed.data;
    if (vehicleId && !(await assertOwned({ agencyId }, "deliveryVehicle", vehicleId))) {
      return { error: "Vehicle not found." };
    }

    const rawDate = formData.get("date");
    const dateParsed = businessDate.safeParse(rawDate ?? "");
    if (rawDate && !dateParsed.success) return { error: firstError(dateParsed.error) };

    const rawStatus = formData.get("tripStatus");
    const statusParsed = tripStatusSchema.safeParse(rawStatus);
    if (rawStatus && !statusParsed.success) return { error: "Invalid trip status." };

    // null (not sent) → unchanged; "" → cleared; otherwise a valid date.
    const timeField = (raw: FormDataEntryValue | null) => {
      if (raw === null) return { value: undefined as Date | null | undefined };
      if (raw === "") return { value: null };
      const r = optionalDateTime.safeParse(raw);
      return r.success ? { value: r.data ?? null } : { error: firstError(r.error) };
    };
    const departure = timeField(formData.get("departureTime"));
    const ret = timeField(formData.get("returnTime"));
    if (departure.error || ret.error) return { error: departure.error ?? ret.error };

    const notesRaw = formData.get("notes");
    const notesParsed = optionalText(500, "Notes").safeParse(notesRaw);
    if (!notesParsed.success) return { error: firstError(notesParsed.error) };
    const notesStr = notesRaw === null ? null : notesParsed.data ?? "";

    const itemsResult = await parseTripItems(formData.get("items"), agencyId);
    if (itemsResult.error) return { error: itemsResult.error };
    const items = itemsResult.items;
    const totals = items ? tripTotals(items) : undefined;
    const cylindersLoaded = totals?.loaded;

    // Add back this trip's previously loaded quantities before validating new totals.
    const prevLoadedByProduct: Record<string, number> = {};
    const prevArr = Array.isArray(existingTrip.items) ? existingTrip.items : [];
    for (const pit of prevArr as Array<{ productId?: unknown; loaded?: unknown }>) {
      if (typeof pit?.productId === "string") {
        prevLoadedByProduct[pit.productId] = (prevLoadedByProduct[pit.productId] ?? 0) + (Number(pit.loaded) || 0);
      }
    }

    const updateData: Prisma.VehicleTripLogUncheckedUpdateInput = {
      vehicleId: vehicleId || undefined,
      date: rawDate && dateParsed.success ? dateParsed.data : undefined,
      notes: notesStr !== null ? notesStr : undefined,
      tripStatus: rawStatus && statusParsed.success ? statusParsed.data : undefined,
      departureTime: departure.value,
      returnTime: ret.value,
    };
    if (items && totals) {
      updateData.items = items as unknown as Prisma.InputJsonValue;
      updateData.cylindersLoaded = totals.loaded;
      updateData.cylindersReturned = totals.returned;
      updateData.cylindersDelivered = totals.delivered;
    }

    const delivParsed = optionalId.safeParse(formData.get("deliveryBoyId"));
    if (!delivParsed.success) return { error: "Selected delivery boy was not found." };
    const deliveryBoyIdRaw = delivParsed.data ?? "";
    const syncDeliveryBoy = formData.get("syncDeliveryBoy") === "1";

    const txResult = await prisma.$transaction(async (tx) => {
      // Godown FILLED stock check for edited loaded quantities, under locks.
      if (items && items.length > 0) await assertGodownStockTx(tx, agencyId, items, prevLoadedByProduct);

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
        where: { id, agencyId },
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
    }, STOCK_TX_OPTIONS);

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
    return { error: safeError(e, "Failed to update trip log.") };
  }
}

/* ── Soft Delete Trip Log ─────────────────────────────────────────────────────── */

export async function softDeleteTripLog(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedSession("vehicles", "update");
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
    return { success: false, error: "Failed to delete trip log" };
  }
}

/* ── Restore Trip Log ─────────────────────────────────────────────────────────── */

export async function restoreTripLog(id: string): Promise<{ success: boolean; tripLog?: any; error?: string }> {
  try {
    const session = await getAuthorizedSession("vehicles", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
      return { success: false, error: "Unauthorized" };
    }
    if (!id) return { success: false, error: "Trip log ID is required" };

    const trip = await prisma.vehicleTripLog.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!trip) return { success: false, error: "Trip log not found" };

    // Restoring re-applies this trip's loaded cylinders to godown stock: check
    // availability under the stock lock, exactly like a new departure.
    const agencyId = session.agencyId;
    const restoredItems = TripItemsSchema.safeParse(trip.items);
    const updated = await prisma.$transaction(async (tx) => {
      if (trip.isDeleted && restoredItems.success && restoredItems.data.length > 0) {
        await assertGodownStockTx(tx, agencyId, restoredItems.data);
      }
      return tx.vehicleTripLog.update({
        where: { id, agencyId },
        data: {
          isDeleted: false,
          deletedAt: null,
        },
        include: {
          vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
          recordedBy: { select: { name: true } },
        },
      });
    }, STOCK_TX_OPTIONS);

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
    return { success: false, error: safeError(err, "Failed to restore trip log") };
  }
}

/* ── Permanent Delete Trip Log ────────────────────────────────────────────────── */

export async function permanentDeleteTripLog(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedSession("vehicles", "update");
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
    return { success: false, error: "Failed to permanently delete trip log" };
  }
}


