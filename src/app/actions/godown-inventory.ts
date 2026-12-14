"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { type GodownInventory } from "@/generated/prisma";
import { lockStock } from "@/lib/server/stock-lock";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { GodownMovementSchema, parseCoord } from "@/lib/validation/godown";

type GodownInventoryWithProduct = GodownInventory & {
  product: { id: string; name: string };
  recordedBy: { name: string };
};

// ── Record stock received at godown from company ─────────────────────────────
export async function receiveGodownStock(
  formData: FormData
): Promise<{ record?: GodownInventoryWithProduct; error?: string }> {
  const session = await getAuthorizedSession("godown", "update");
  if (!session || !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const productId = formData.get("productId") as string;
  const stockTypeRaw = (formData.get("stockType") as string) || "FILLED";
  const stockType = stockTypeRaw === "EMPTY" ? "EMPTY" : "FILLED";

  if (!productId) return { error: "Product is required" };
  const parsed = GodownMovementSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { qty, date, batchNo, invoiceNo, invoiceDate, notes } = parsed.data;

  const product = await prisma.product.findFirst({
    where: { id: productId, agencyId: session.agencyId },
    select: { id: true, name: true, isCylinder: true },
  });
  if (!product) return { error: "Product not found" };
  if (stockType === "EMPTY" && !product.isCylinder) {
    return { error: "Empty stock is only applicable to gas cylinder products" };
  }

  const recordLat = parseCoord(formData.get("recordLat"), 90);
  const recordLng = parseCoord(formData.get("recordLng"), 180);
  const recordAccuracy = parseCoord(formData.get("recordAccuracy"), 1_000_000);

  const record = await prisma.godownInventory.create({
    data: {
      date,
      moveType: "RECEIVED",
      stockType,
      productId,
      productName: product.name,
      qty,
      batchNo,
      invoiceNo,
      invoiceDate,
      notes,
      recordedById: session.userId,
      agencyId: session.agencyId,
      recordLat,
      recordLng,
      recordAccuracy,
    },
    include: {
      product: { select: { id: true, name: true } },
      recordedBy: { select: { name: true } },
    },
  });

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper/inventory");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/admin/godown");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/godown");
  revalidatePath("/manager/inventory");
  revalidatePath("/manager/stock");
  return { record: record as GodownInventoryWithProduct };
}

// ── Dispatch products from godown to agency office ───────────────────────────
export async function dispatchToOffice(
  formData: FormData
): Promise<{ record?: GodownInventoryWithProduct; error?: string }> {
  const session = await getAuthorizedSession("godown", "update");
  if (!session || !["GODOWN_KEEPER", "ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const productId = formData.get("productId") as string;

  if (!productId) return { error: "Product is required" };
  const parsed = GodownMovementSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { qty, date, batchNo, invoiceNo, invoiceDate, notes } = parsed.data;

  const product = await prisma.product.findFirst({
    where: { id: productId, agencyId: session.agencyId },
    select: { id: true, name: true },
  });
  if (!product) return { error: "Product not found" };

  const recordLat = parseCoord(formData.get("recordLat"), 90);
  const recordLng = parseCoord(formData.get("recordLng"), 180);
  const recordAccuracy = parseCoord(formData.get("recordAccuracy"), 1_000_000);

  // Availability check + movement under a per-product lock: concurrent dispatches
  // are serialised, so they cannot both pass the check and overdraw the godown.
  const result = await prisma.$transaction(async (tx) => {
    await lockStock(tx, session.agencyId, productId);

    // Validate: can't dispatch more FILLED units than currently available in godown
    const agg = await tx.godownInventory.groupBy({
      by: ["moveType"],
      where: { agencyId: session.agencyId, productId, stockType: "FILLED" },
      _sum: { qty: true },
    });
    const received   = agg.find(a => a.moveType === "RECEIVED")?._sum.qty ?? 0;
    const dispatched = agg.find(a => a.moveType === "DISPATCHED")?._sum.qty ?? 0;
    const available  = received - dispatched;

    if (qty > available)
      return { error: `Only ${available} filled units available in godown (received: ${received}, dispatched: ${dispatched})` };

    const created = await tx.godownInventory.create({
      data: {
        date,
        moveType: "DISPATCHED",
        stockType: "FILLED",
        productId,
        productName: product.name,
        qty,
        batchNo,
        invoiceNo,
        invoiceDate,
        notes,
        recordedById: session.userId,
        agencyId: session.agencyId,
        recordLat,
        recordLng,
        recordAccuracy,
      },
      include: {
        product: { select: { id: true, name: true } },
        recordedBy: { select: { name: true } },
      },
    });
    return { created };
  });
  if ("error" in result) return { error: result.error };
  const record = result.created;

  // Also update StockRecord loadingIn AND closingStock for the office side
  const today = new Date();
  const dayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const existing = await prisma.stockRecord.findFirst({
    where: { agencyId: session.agencyId, productId, date: { gte: dayStart } },
  });
  if (existing) {
    await prisma.stockRecord.update({
      where: { id: existing.id },
      data: {
        loadingIn: { increment: qty },
        closingStock: { increment: qty },
      },
    });
  } else {
    const prev = await prisma.stockRecord.findFirst({
      where: { agencyId: session.agencyId, productId, date: { lt: dayStart } },
      orderBy: { date: "desc" },
    });
    const opening = prev?.closingStock ?? 0;
    await prisma.stockRecord.create({
      data: {
        date: dayStart,
        productId,
        productName: product.name,
        agencyId: session.agencyId,
        openingStock: opening,
        loadingIn: qty,
        salesQty: 0,
        returned: 0,
        closingStock: opening + qty,
      },
    });
  }

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper/inventory");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/admin/inventory");
  revalidatePath("/manager/inventory");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");
  revalidatePath("/staff/office-transactions");
  return { record: record as GodownInventoryWithProduct };
}

// ── Fetch all godown inventory movements for a given agency (for admin/manager/staff) ──
export async function getGodownInventoryMovements(agencyId?: string) {
  const session = await getAuthorizedSession("godown", "read");
  if (!session || !session.agencyId) return [];

  // Enforce session agencyId unless caller is SYSTEM_ADMIN
  const targetAgencyId = session.role === "SYSTEM_ADMIN" && agencyId ? agencyId : session.agencyId;

  return prisma.godownInventory.findMany({
    where: { agencyId: targetAgencyId },
    orderBy: { date: "desc" },
    take: 200,
    include: {
      product: { select: { id: true, name: true } },
      recordedBy: { select: { name: true } },
    },
  });
}

// ── Compute current godown stock levels per product ──────────────────────────
export async function getGodownStockLevels(agencyId?: string) {
  const session = await getAuthorizedSession("godown", "read");
  if (!session || !session.agencyId) return {};

  // Enforce session agencyId unless caller is SYSTEM_ADMIN
  const targetAgencyId = session.role === "SYSTEM_ADMIN" && agencyId ? agencyId : session.agencyId;

  const movements = await prisma.godownInventory.groupBy({
    by: ["productId", "moveType"],
    where: { agencyId: targetAgencyId, stockType: "FILLED" },
    _sum: { qty: true },
  });

  const byProduct: Record<string, { received: number; dispatched: number }> = {};
  movements.forEach(m => {
    if (!byProduct[m.productId]) byProduct[m.productId] = { received: 0, dispatched: 0 };
    if (m.moveType === "RECEIVED")   byProduct[m.productId].received   += m._sum.qty ?? 0;
    if (m.moveType === "DISPATCHED") byProduct[m.productId].dispatched += m._sum.qty ?? 0;
  });

  return byProduct;
}

// ── Edit an existing movement ────────────────────────────────────────────────
export async function updateGodownMovement(
  id: string,
  formData: FormData
): Promise<{ record?: GodownInventoryWithProduct; error?: string }> {
  const session = await getAuthorizedSession("godown", "update");
  if (!session || session.role !== "GODOWN_KEEPER" || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = GodownMovementSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { qty, date, batchNo, invoiceNo, invoiceDate, notes } = parsed.data;

  // Fetch existing to validate stock balance after edit
  const existing = await prisma.godownInventory.findUnique({
    where: { id, agencyId: session.agencyId },
  });
  if (!existing) return { error: "Record not found" };

  const result = await prisma.$transaction(async (tx) => {
    await lockStock(tx, session.agencyId, existing.productId);

    // Stock after the edit must stay ≥ 0: a DISPATCHED qty may not exceed what is
    // available, and a RECEIVED qty may not drop below what was already dispatched.
    const agg = await tx.godownInventory.groupBy({
      by: ["moveType"],
      where: {
        agencyId: session.agencyId,
        productId: existing.productId,
        stockType: existing.stockType,
        id: { not: id },
      },
      _sum: { qty: true },
    });
    const received   = agg.find(a => a.moveType === "RECEIVED")?._sum.qty ?? 0;
    const dispatched = agg.find(a => a.moveType === "DISPATCHED")?._sum.qty ?? 0;
    if (existing.moveType === "DISPATCHED" && qty > received - dispatched)
      return { error: `Only ${received - dispatched} units available for dispatch` };
    if (existing.moveType === "RECEIVED" && qty < existing.qty && received + qty < dispatched)
      return { error: `Cannot reduce below already dispatched quantity (${dispatched - received} needed)` };

    const updated = await tx.godownInventory.update({
      where: { id, agencyId: session.agencyId },
      data: { qty, date, batchNo, invoiceNo, invoiceDate, notes },
      include: {
        product: { select: { id: true, name: true } },
        recordedBy: { select: { name: true } },
      },
    });
    return { updated };
  });
  if ("error" in result) return { error: result.error };
  const record = result.updated;

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper/inventory");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/stock");
  return { record: record as GodownInventoryWithProduct };
}

// ── Delete a movement ────────────────────────────────────────────────────────
export async function deleteGodownMovement(
  id: string
): Promise<{ success?: boolean; error?: string }> {
  const session = await getAuthorizedSession("godown", "delete");
  if (!session || session.role !== "GODOWN_KEEPER" || !session.agencyId)
    return { error: "Unauthorized" };

  const existing = await prisma.godownInventory.findUnique({
    where: { id, agencyId: session.agencyId },
  });
  if (!existing) return { error: "Record not found" };

  const agencyId = session.agencyId;
  // Check + delete under the product's stock lock so a concurrent dispatch
  // cannot slip in between and leave stock negative.
  const blocked = await prisma.$transaction(async (tx) => {
    await lockStock(tx, agencyId, existing.productId);
    // If deleting a RECEIVED record, ensure remaining stock of the same stockType stays non-negative
    if (existing.moveType === "RECEIVED") {
      const agg = await tx.godownInventory.groupBy({
        by: ["moveType"],
        where: {
          agencyId,
          productId: existing.productId,
          stockType: existing.stockType,
          id: { not: id },
        },
        _sum: { qty: true },
      });
      const received   = agg.find(a => a.moveType === "RECEIVED")?._sum.qty ?? 0;
      const dispatched = agg.find(a => a.moveType === "DISPATCHED")?._sum.qty ?? 0;
      if (dispatched > received) return true;
    }
    await tx.godownInventory.delete({ where: { id, agencyId } });
    return false;
  });
  if (blocked) return { error: "Cannot delete: would result in negative stock (dispatched > received)" };

  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper/inventory");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/stock");
  return { success: true };
}
