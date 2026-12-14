"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { CylinderItemsSchema, GodownEntrySchema, GodownExitSchema, parseCoord } from "@/lib/validation/godown";

/* ── Types ──────────────────────────────────────────────────────────────────── */

export interface CylinderItem {
  productId: string;
  productName: string;
  qty: number;
}

export interface GodownItemsJson {
  entryItems: CylinderItem[];
  exitDate?: string;
  exitItems?: CylinderItem[];
  exitNotes?: string;
}

/**
 * Parses a client-sent items JSON: rows without a product are dropped (as the
 * UI does), quantities must be whole and non-negative, every product must belong
 * to the agency, and product names come from the catalog (not the client).
 */
async function parseCylinderItems(raw: FormDataEntryValue | null, agencyId: string): Promise<CylinderItem[] | { error: string }> {
  let data: unknown = [];
  if (raw) {
    try { data = JSON.parse(String(raw)); } catch { return { error: "Invalid cylinder items" }; }
  }
  if (!Array.isArray(data)) return { error: "Invalid cylinder items" };
  const rows = data.filter((r) => r && typeof r === "object" && (r as { productId?: unknown }).productId);
  const parsed = CylinderItemsSchema.safeParse(rows);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const ids = [...new Set(parsed.data.map((i) => i.productId))];
  if (ids.length === 0) return [];
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, agencyId },
    select: { id: true, name: true },
  });
  if (products.length !== ids.length) return { error: "One or more products were not found in your agency catalog." };
  const names = new Map(products.map((p) => [p.id, p.name]));
  return parsed.data.map((i) => ({ productId: i.productId, productName: names.get(i.productId)!, qty: i.qty }));
}

/* ── Create Entry Record ─────────────────────────────────────────────────────── */

export async function createGodownEntry(formData: FormData) {
  try {
    // Server-side authorization (fresh DB role/agency + RBAC overrides).
    const auth = await authorize({ permission: ["godown", "create"] });
    if (!auth.ok) return { error: auth.error };
    const session = toSession(auth.ctx);

    if (!formData.get("vehicleNo")) return { error: "Vehicle number is required" };
    if (!formData.get("entryDate")) return { error: "Entry date is required" };
    const parsed = GodownEntrySchema.safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { vehicleNo, entryDate, notes, ervNo, ervDate } = parsed.data;

    const entryItems = await parseCylinderItems(formData.get("entryItems"), session.agencyId);
    if (!Array.isArray(entryItems)) return { error: entryItems.error };

    const filledCylindersReceived = entryItems.reduce((s, i) => s + i.qty, 0);

    const entryLat = parseCoord(formData.get("entryLat"), 90);
    const entryLng = parseCoord(formData.get("entryLng"), 180);
    const entryAccuracy = parseCoord(formData.get("entryAccuracy"), 1_000_000);

    const itemsJson: GodownItemsJson = { entryItems };

    const record = await prisma.godownRecord.create({
      data: {
        vehicleNo,
        entryDate,
        filledCylindersReceived,
        emptyCylindersReturned: 0,
        items: itemsJson as any,
        notes,
        ervNo,
        ervDate,
        submittedById: session.userId,
        agencyId: session.agencyId,
        status: "PENDING",
        entryLat,
        entryLng,
        entryAccuracy,
      },
      include: { submittedBy: { select: { name: true } } },
    });

    revalidateGodownPaths();

    return {
      record: {
        ...record,
        entryDate: record.entryDate.toISOString(),
        ervDate: record.ervDate?.toISOString() ?? null,
        approvedAt: record.approvedAt?.toISOString() ?? null,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
      },
    };
  } catch (e) {
    console.error("[createGodownEntry]", e);
    return { error: "Failed to save entry. Please try again." };
  }
}

function revalidateGodownPaths() {
  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/godown-keeper");
  revalidatePath("/godown-keeper/godown");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/godown-keeper/inventory");
  revalidatePath("/admin/godown");
  revalidatePath("/manager/godown");
  revalidatePath("/admin/inventory");
  revalidatePath("/manager/inventory");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");
  revalidatePath("/staff/stock");
}

/* ── Record Exit ─────────────────────────────────────────────────────────────── */

export async function recordGodownExit(formData: FormData) {
  try {
    // Server-side authorization (fresh DB role/agency + RBAC overrides).
    const auth = await authorize({ permission: ["godown", "create"] });
    if (!auth.ok) return { error: auth.error };
    const session = toSession(auth.ctx);

    if (!formData.get("recordId")) return { error: "Record ID is required" };
    if (!formData.get("exitDate")) return { error: "Exit date is required" };
    const parsed = GodownExitSchema.safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { recordId, ervNo, ervDate } = parsed.data;
    const exitDateStr = parsed.data.exitDate.toISOString();

    const exitItems = await parseCylinderItems(formData.get("exitItems"), session.agencyId);
    if (!Array.isArray(exitItems)) return { error: exitItems.error };

    const emptyCylindersReturned = exitItems.reduce((s, i) => s + i.qty, 0);
    const exitNotes = parsed.data.exitNotes ?? undefined;

    // Fetch existing record
    const existing = await prisma.godownRecord.findUnique({
      where: { id: recordId, agencyId: session.agencyId },
    });
    if (!existing) return { error: "Record not found" };

    // Merge items JSON
    const existingItems = (existing.items as any) || { entryItems: [] };
    const updatedItems: GodownItemsJson = {
      entryItems: existingItems.entryItems || [],
      exitDate: exitDateStr,
      exitItems,
      ...(exitNotes ? { exitNotes } : {}),
    };

    const exitLat = parseCoord(formData.get("exitLat"), 90);
    const exitLng = parseCoord(formData.get("exitLng"), 180);
    const exitAccuracy = parseCoord(formData.get("exitAccuracy"), 1_000_000);

    const updated = await prisma.godownRecord.update({
      where: { id: recordId },
      data: {
        emptyCylindersReturned,
        items: updatedItems as any,
        exitLat,
        exitLng,
        exitAccuracy,
        ervNo,
        ervDate,
      },
      include: { submittedBy: { select: { name: true } } },
    });

    // Only materialize DISPATCHED EMPTY movements once the GodownRecord is APPROVED
    // (Prevents pending exits from altering stock or getting duplicated on approval)
    if (existing.status === "APPROVED") {
      await prisma.godownInventory.deleteMany({
        where: {
          agencyId: session.agencyId,
          moveType: "DISPATCHED",
          OR: [
            { godownRecordId: recordId },
            {
              godownRecordId: null,
              notes: { contains: `Co. Vehicle Exit (${existing.vehicleNo})` },
            },
          ],
        },
      });

      for (const item of exitItems) {
        if (item.productId && item.qty > 0) {
          await prisma.godownInventory.create({
            data: {
              date: new Date(exitDateStr),
              moveType: "DISPATCHED",
              stockType: "EMPTY",
              godownRecordId: recordId,
              productId: item.productId,
              productName: item.productName || null,
              qty: item.qty,
              notes: `Approved: Co. Vehicle Exit (${existing.vehicleNo})`,
              recordedById: existing.submittedById,
              agencyId: existing.agencyId,
            },
          });
        }
      }
    }

    revalidateGodownPaths();

    return {
      record: {
        ...updated,
        entryDate: updated.entryDate.toISOString(),
        ervDate: updated.ervDate?.toISOString() ?? null,
        approvedAt: updated.approvedAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  } catch (e) {
    console.error("[recordGodownExit]", e);
    return { error: "Failed to save exit. Please try again." };
  }
}

/* ── Approve Record ──────────────────────────────────────────────────────────── */

export async function approveGodownRecord(id: string) {
  try {
    const session = await getAuthorizedSession("godown", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { success: false, error: "Unauthorized" };

    const record = await prisma.godownRecord.findUnique({
      where: { id, agencyId: session.agencyId },
    });

    if (!record) return { success: false, error: "Record not found" };
    if (record.status === "APPROVED") return { success: false, error: "Record already approved" };

    // Claim (status ≠ APPROVED → APPROVED) and stock movements in ONE transaction:
    // two concurrent approvals can no longer both post the same stock movements.
    const approved = await prisma.$transaction(async (tx) => {
    const claimed = await tx.godownRecord.updateMany({
      where: { id, agencyId: session.agencyId, status: { not: "APPROVED" } },
      data: { status: "APPROVED", approvedAt: new Date() },
    });
    if (claimed.count !== 1) return false;

    // Clean any pre-existing mirror rows for this record to prevent duplicates
    await tx.godownInventory.deleteMany({
      where: {
        agencyId: session.agencyId,
        godownRecordId: id,
      },
    });

    // Create GodownInventory movements (FILLED on entry, EMPTY on exit).
    // Only positive whole quantities of this agency's products are materialised
    // (older records may hold unvalidated client JSON).
    const items = record.items as any;
    if (items) {
      const all: Partial<CylinderItem>[] = [...(items.entryItems || []), ...(items.exitItems || [])];
      const ownIds = new Set(
        (await tx.product.findMany({
          where: { agencyId: session.agencyId, id: { in: all.map((i) => String(i?.productId ?? "")) } },
          select: { id: true },
        })).map((p) => p.id)
      );
      const valid = (i: Partial<CylinderItem> | null): i is CylinderItem =>
        !!i && ownIds.has(String(i.productId)) && Number.isInteger(i.qty) && (i.qty ?? 0) > 0 && (i.qty ?? 0) <= 100_000;
      const entryItems: CylinderItem[] = (items.entryItems || []).filter(valid);
      const exitItems: CylinderItem[] = (items.exitItems || []).filter(valid);

      // Create RECEIVED (FILLED) movements for entry items
      for (const item of entryItems) {
        if (item.productId && item.qty > 0) {
          await tx.godownInventory.create({
            data: {
              date: record.entryDate,
              moveType: "RECEIVED",
              stockType: "FILLED",
              godownRecordId: id,
              productId: item.productId,
              productName: item.productName || null,
              qty: item.qty,
              notes: `Approved: Co. Vehicle Entry (${record.vehicleNo})`,
              recordedById: record.submittedById,
              agencyId: record.agencyId,
            },
          });
        }
      }

      // Create DISPATCHED (EMPTY) movements for exit items
      const exitDateStr = items.exitDate || record.entryDate.toISOString();
      for (const item of exitItems) {
        if (item.productId && item.qty > 0) {
          await tx.godownInventory.create({
            data: {
              date: new Date(exitDateStr),
              moveType: "DISPATCHED",
              stockType: "EMPTY",
              godownRecordId: id,
              productId: item.productId,
              productName: item.productName || null,
              qty: item.qty,
              notes: `Approved: Co. Vehicle Exit (${record.vehicleNo})`,
              recordedById: record.submittedById,
              agencyId: record.agencyId,
            },
          });
        }
      }
    }
    return true;
    });
    if (!approved) return { success: false, error: "Record already approved" };

    revalidateGodownPaths();

    return { success: true };
  } catch (e) {
    console.error("[approveGodownRecord]", e);
    return { success: false, error: "Failed to approve record." };
  }
}

/* ── Reject Record ──────────────────────────────────────────────────────────── */

export async function rejectGodownRecord(id: string) {
  try {
    const session = await getAuthorizedSession("godown", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { success: false, error: "Unauthorized" };

    const record = await prisma.godownRecord.findUnique({
      where: { id, agencyId: session.agencyId },
    });

    if (!record) return { success: false, error: "Record not found" };
    if (record.status === "APPROVED") return { success: false, error: "Record already approved" };

    // Update status to REJECTED
    await prisma.godownRecord.update({
      where: { id },
      data: { status: "REJECTED" },
    });

    revalidateGodownPaths();

    return { success: true };
  } catch (e) {
    console.error("[rejectGodownRecord]", e);
    return { success: false, error: "Failed to reject record." };
  }
}

/* ── Update Entry Record ─────────────────────────────────────────────────────── */

export async function updateGodownEntry(id: string, formData: FormData) {
  try {
    const session = await getAuthorizedSession("godown", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
      return { error: "Unauthorized" };

    if (!formData.get("vehicleNo")) return { error: "Vehicle number is required" };
    if (!formData.get("entryDate")) return { error: "Entry date is required" };
    const parsed = GodownEntrySchema.safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { vehicleNo, notes, ervNo, ervDate } = parsed.data;
    const entryDateStr = parsed.data.entryDate.toISOString();

    const entryItems = await parseCylinderItems(formData.get("entryItems"), session.agencyId);
    if (!Array.isArray(entryItems)) return { error: entryItems.error };

    const filledCylindersReceived = entryItems.reduce((s, i) => s + i.qty, 0);

    // Fetch existing record to merge items JSON and get previous status
    const existing = await prisma.godownRecord.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!existing) return { error: "Record not found" };

    const existingItems = (existing.items as any) || {};
    const itemsJson: GodownItemsJson = {
      entryItems,
      exitDate: existingItems.exitDate,
      exitItems: existingItems.exitItems,
      exitNotes: existingItems.exitNotes,
    };

    const updated = await prisma.godownRecord.update({
      where: { id, agencyId: session.agencyId },
      data: {
        vehicleNo,
        entryDate: new Date(entryDateStr),
        filledCylindersReceived,
        items: itemsJson as any,
        notes,
        ervNo,
        ervDate,
      },
      include: { submittedBy: { select: { name: true } } },
    });

    // If already approved, sync RECEIVED (FILLED) inventory movements for this exact record
    if (existing.status === "APPROVED") {
      await prisma.godownInventory.deleteMany({
        where: {
          agencyId: session.agencyId,
          moveType: "RECEIVED",
          OR: [
            { godownRecordId: id },
            {
              godownRecordId: null,
              notes: { contains: `Co. Vehicle Entry (${existing.vehicleNo})` },
            },
          ],
        },
      });

      for (const item of entryItems) {
        if (item.productId && item.qty > 0) {
          await prisma.godownInventory.create({
            data: {
              date: new Date(entryDateStr),
              moveType: "RECEIVED",
              stockType: "FILLED",
              godownRecordId: id,
              productId: item.productId,
              productName: item.productName || null,
              qty: item.qty,
              notes: `Approved: Co. Vehicle Entry (${vehicleNo})`,
              recordedById: existing.submittedById,
              agencyId: existing.agencyId,
            },
          });
        }
      }
    }

    revalidateGodownPaths();

    return {
      record: {
        ...updated,
        entryDate: updated.entryDate.toISOString(),
        ervDate: updated.ervDate?.toISOString() ?? null,
        approvedAt: updated.approvedAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  } catch (e) {
    console.error("[updateGodownEntry]", e);
    return { error: "Failed to update entry. Please try again." };
  }
}

/* ── Legacy compat (old form) ────────────────────────────────────────────────── */

export async function createGodownRecord(formData: FormData) {
  return createGodownEntry(formData);
}

/* ── Add Cylinder Type ───────────────────────────────────────────────────────── */

export async function addCylinderType(name: string) {
  try {
    // Server-side authorization (fresh DB role/agency + RBAC overrides).
    const auth = await authorize({ permission: ["godown", "create"] });
    if (!auth.ok) return { error: auth.error };
    const session = toSession(auth.ctx);

    const trimmed = name.trim();
    if (!trimmed) return { error: "Name is required" };

    const product = await prisma.product.create({
      data: {
        name: trimmed,
        isCylinder: true,
        isActive: true,
        agencyId: session.agencyId,
      },
    });

    return { product: { id: product.id, name: product.name } };
  } catch (e) {
    console.error("[addCylinderType]", e);
    return { error: "Failed to add cylinder type." };
  }
}

/* ── Soft Delete Godown Record ────────────────────────────────────────────────── */

export async function softDeleteGodownRecord(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedSession("godown", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
      return { success: false, error: "Unauthorized" };
    }
    if (!id) return { success: false, error: "Record ID is required" };

    const record = await prisma.godownRecord.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!record) return { success: false, error: "Record not found" };

    await prisma.godownRecord.update({
      where: { id },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    // If record was approved, remove associated inventory movements for this exact record
    if (record.status === "APPROVED") {
      await prisma.godownInventory.deleteMany({
        where: {
          agencyId: session.agencyId,
          OR: [
            { godownRecordId: id },
            {
              godownRecordId: null,
              notes: { contains: `(${record.vehicleNo})` },
            },
          ],
        },
      });
    }

    revalidateGodownPaths();
    return { success: true };
  } catch (err: any) {
    console.error("[softDeleteGodownRecord]", err);
    return { success: false, error: err?.message || "Failed to delete record" };
  }
}

/* ── Restore Godown Record ────────────────────────────────────────────────────── */

export async function restoreGodownRecord(id: string): Promise<{ success: boolean; record?: any; error?: string }> {
  try {
    const session = await getAuthorizedSession("godown", "update");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
      return { success: false, error: "Unauthorized" };
    }
    if (!id) return { success: false, error: "Record ID is required" };

    const record = await prisma.godownRecord.findUnique({
      where: { id, agencyId: session.agencyId },
      include: { submittedBy: { select: { name: true } } },
    });
    if (!record) return { success: false, error: "Record not found" };

    const updated = await prisma.godownRecord.update({
      where: { id },
      data: {
        isDeleted: false,
        deletedAt: null,
      },
      include: { submittedBy: { select: { name: true } } },
    });

    // If record was approved, restore GodownInventory movements
    if (record.status === "APPROVED" && record.items) {
      const items = record.items as any;
      const entryItems = items.entryItems || [];
      const exitItems = items.exitItems || [];

      // Clean any existing first to avoid duplicate movements
      await prisma.godownInventory.deleteMany({
        where: {
          agencyId: session.agencyId,
          godownRecordId: id,
        },
      });

      for (const item of entryItems) {
        if (item.productId && item.qty > 0) {
          await prisma.godownInventory.create({
            data: {
              date: record.entryDate,
              moveType: "RECEIVED",
              stockType: "FILLED",
              godownRecordId: id,
              productId: item.productId,
              productName: item.productName || null,
              qty: item.qty,
              notes: `Approved: Co. Vehicle Entry (${record.vehicleNo})`,
              recordedById: record.submittedById,
              agencyId: record.agencyId,
            },
          });
        }
      }

      const exitDateStr = items.exitDate || record.entryDate.toISOString();
      for (const item of exitItems) {
        if (item.productId && item.qty > 0) {
          await prisma.godownInventory.create({
            data: {
              date: new Date(exitDateStr),
              moveType: "DISPATCHED",
              stockType: "EMPTY",
              godownRecordId: id,
              productId: item.productId,
              productName: item.productName || null,
              qty: item.qty,
              notes: `Approved: Co. Vehicle Exit (${record.vehicleNo})`,
              recordedById: record.submittedById,
              agencyId: record.agencyId,
            },
          });
        }
      }
    }

    revalidateGodownPaths();
    return {
      success: true,
      record: {
        ...updated,
        entryDate: updated.entryDate.toISOString(),
        ervDate: updated.ervDate?.toISOString() ?? null,
        approvedAt: updated.approvedAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  } catch (err: any) {
    console.error("[restoreGodownRecord]", err);
    return { success: false, error: err?.message || "Failed to restore record" };
  }
}

/* ── Permanent Delete Godown Record ───────────────────────────────────────────── */

export async function permanentDeleteGodownRecord(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedSession("godown", "update");
    if (!session || session.role !== "ADMIN" || !session.agencyId) {
      return { success: false, error: "Unauthorized: Admin access required for permanent deletion" };
    }
    if (!id) return { success: false, error: "Record ID is required" };

    const record = await prisma.godownRecord.findUnique({
      where: { id, agencyId: session.agencyId },
    });
    if (!record) return { success: false, error: "Record not found" };

    // Clean up inventory movement records linked to this record
    await prisma.godownInventory.deleteMany({
      where: {
        agencyId: session.agencyId,
        OR: [
          { godownRecordId: id },
          {
            godownRecordId: null,
            notes: { contains: `(${record.vehicleNo})` },
          },
        ],
      },
    });

    await prisma.godownRecord.delete({
      where: { id },
    });

    revalidateGodownPaths();
    return { success: true };
  } catch (err: any) {
    console.error("[permanentDeleteGodownRecord]", err);
    return { success: false, error: err?.message || "Failed to permanently delete record" };
  }
}

