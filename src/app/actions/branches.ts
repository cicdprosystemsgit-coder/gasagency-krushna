"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { lockStock, STOCK_TX_OPTIONS } from "@/lib/server/stock-lock";
import { id as idSchema, MAX_QTY, optionalText } from "@/lib/validation/common";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const BranchSchema = z.object({
  name: z.string().min(1, "Branch name is required").max(100),
  address: z.string().min(1, "Address is required"),
  city: z.string().min(1, "City is required"),
  phone: z.string().optional(),
  managerId: z.string().optional(),
});

// ── Get all branches ──────────────────────────────────────────────────────────
export async function getBranches() {
  const session = await getAuthorizedSession("branches", "read");
  if (!session || !session.agencyId) return { branches: [] };

  const branches = await prisma.branch.findMany({
    where: { agencyId: session.agencyId, isActive: true },
    orderBy: { name: "asc" },
  });

  return { branches };
}

// ── Create branch ─────────────────────────────────────────────────────────────
export async function createBranch(data: unknown) {
  const session = await getAuthorizedSession("branches", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const parsed = BranchSchema.safeParse(data);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Validation error" };

  const branch = await prisma.branch.create({
    data: {
      agencyId: session.agencyId,
      name: parsed.data.name,
      address: parsed.data.address,
      city: parsed.data.city,
      phone: parsed.data.phone ?? null,
      managerId: parsed.data.managerId ?? null,
    },
  });

  revalidatePath("/admin/branches");
  return { branch };
}

// ── Update branch ─────────────────────────────────────────────────────────────
export async function updateBranch(id: string, data: unknown) {
  const session = await getAuthorizedSession("branches", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const parsed = BranchSchema.safeParse(data);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Validation error" };

  const branch = await prisma.branch.update({
    where: { id, agencyId: session.agencyId },
    data: parsed.data,
  });

  revalidatePath("/admin/branches");
  return { branch };
}

// ── Deactivate branch ─────────────────────────────────────────────────────────
export async function deactivateBranch(id: string) {
  const session = await getAuthorizedSession("branches", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  await prisma.branch.update({
    where: { id, agencyId: session.agencyId },
    data: { isActive: false },
  });

  revalidatePath("/admin/branches");
  return { success: true };
}

// ── Cross-branch inventory transfer ──────────────────────────────────────────
const TransferSchema = z.object({
  fromBranchId: idSchema,
  toBranchId: idSchema,
  productId: idSchema,
  qty: z.number().int("Quantity must be a whole number").positive("Quantity must be a positive integer").max(MAX_QTY),
  notes: optionalText(500, "Notes"),
});

export async function transferBranchStock(data: unknown) {
  const session = await getAuthorizedSession("branches", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const parsed = TransferSchema.safeParse(data);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Validation error" };

  const { fromBranchId, toBranchId, productId, qty, notes } = parsed.data;

  if (fromBranchId === toBranchId) return { error: "Source and destination branch must differ" };

  // Verify both branches and product belong to this agency
  const [from, to, productOk] = await Promise.all([
    prisma.branch.findFirst({ where: { id: fromBranchId, agencyId: session.agencyId, isActive: true } }),
    prisma.branch.findFirst({ where: { id: toBranchId, agencyId: session.agencyId, isActive: true } }),
    assertOwned(session, "product", productId),
  ]);
  if (!from) return { error: "Source branch not found" };
  if (!to) return { error: "Destination branch not found" };
  if (!productOk) return { error: "Product not found" };

  const agencyId = session.agencyId;
  const now = new Date();
  const insufficient = await prisma.$transaction(async (tx) => {
    await lockStock(tx, agencyId, productId);
    const agg = await tx.godownInventory.groupBy({
      by: ["moveType"],
      where: { agencyId, productId, stockType: "FILLED" },
      _sum: { qty: true },
    });
    const received = agg.find((a) => a.moveType === "RECEIVED")?._sum.qty ?? 0;
    const dispatched = agg.find((a) => a.moveType === "DISPATCHED")?._sum.qty ?? 0;
    if (received - dispatched < qty) {
      return Math.max(0, received - dispatched);
    }

    await tx.godownInventory.create({
      data: {
        date: now, moveType: "DISPATCHED", productId, qty,
        notes: notes ?? `Transfer to ${to.name}`,
        recordedById: session.userId,
        agencyId,
        batchNo: `XFER-${fromBranchId.slice(-4)}-${toBranchId.slice(-4)}`,
      },
    });
    await tx.godownInventory.create({
      data: {
        date: now, moveType: "RECEIVED", productId, qty,
        notes: notes ?? `Transfer from ${from.name}`,
        recordedById: session.userId,
        agencyId,
        batchNo: `XFER-${fromBranchId.slice(-4)}-${toBranchId.slice(-4)}`,
      },
    });
    return null;
  }, STOCK_TX_OPTIONS);

  if (insufficient !== null) {
    return { error: `Insufficient godown stock (${insufficient} available)` };
  }

  revalidatePath("/admin/branches");
  return { success: true, from: from.name, to: to.name, qty };
}

// ── Get branch managers (users with MANAGER role) ─────────────────────────────
export async function getBranchManagers() {
  const session = await getAuthorizedSession("branches", "read");
  if (!session || !session.agencyId) return { managers: [] };

  const managers = await prisma.user.findMany({
    where: { agencyId: session.agencyId, role: "MANAGER", isActive: true },
    select: { id: true, name: true, phone: true },
    orderBy: { name: "asc" },
  });

  return { managers };
}
