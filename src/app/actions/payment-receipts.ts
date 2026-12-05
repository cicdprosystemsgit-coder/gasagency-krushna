"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { firstError } from "@/lib/validation/common";
import { PaymentReceiptSchema } from "@/lib/validation/transactions";

// ── Receipt numbering ────────────────────────────────────────────────────────
// receiptNo is unique across ALL agencies. The old `count + 1` scheme collided
// between agencies (both start at RCP-YYYY-0001), after deletions, and under
// concurrent saves. Next number = highest of this agency's numbers this year + 1;
// on a unique-constraint collision we retry, and after the first collision the
// number gets an agency tag so it cannot clash with another agency's sequence.
async function nextReceiptSeq(agencyId: string, year: number): Promise<number> {
  const rows = await prisma.paymentReceipt.findMany({
    where: { agencyId, receiptNo: { startsWith: `RCP-${year}-` } },
    select: { receiptNo: true },
  });
  let max = 0;
  for (const r of rows) {
    const n = Number(r.receiptNo.split("-").pop());
    if (Number.isInteger(n) && n > max) max = n;
  }
  return max + 1;
}

function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

// ── Create payment receipt ───────────────────────────────────────────────────
export async function createPaymentReceipt(data: {
  customerId: string;
  amount: number;
  paymentMode: string;
  utrNo?: string;
  date: string;
  notes?: string;
}) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["paymentReceipts", "create"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

  const parsed = PaymentReceiptSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  if (!(await assertOwned(auth.ctx, "customer", input.customerId))) {
    return { error: "Customer not found" };
  }

  const year = new Date().getFullYear();
  const agencyTag = session.agencyId.slice(-4).toUpperCase();
  let seq = await nextReceiptSeq(session.agencyId, year);

  for (let attempt = 0; attempt < 6; attempt++) {
    const receiptNo = attempt === 0
      ? `RCP-${year}-${String(seq).padStart(4, "0")}`
      : `RCP-${year}-${agencyTag}-${String(seq).padStart(4, "0")}`;
    try {
      const receipt = await prisma.paymentReceipt.create({
        data: {
          agencyId: session.agencyId,
          customerId: input.customerId,
          amount: input.amount,
          paymentMode: input.paymentMode,
          utrNo: input.utrNo,
          receiptNo,
          collectedById: session.userId,
          date: input.date,
          notes: input.notes,
        },
        include: {
          customer: { select: { name: true, phone: true } },
          collectedBy: { select: { name: true } },
        },
      });
      revalidatePath("/admin/payment-receipts");
      return { receipt };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      if (attempt > 0) seq++; // tagged number taken (concurrent save) → next one
    }
  }
  return { error: "Could not allocate a receipt number. Please try again." };
}

// ── Get all receipts ─────────────────────────────────────────────────────────
export async function getPaymentReceipts(filters?: {
  customerId?: string;
  dateFrom?: string;
  dateTo?: string;
  paymentMode?: string;
  limit?: number;
}) {
  const session = await getAuthorizedSession("paymentReceipts", "read");
  if (!session || !session.agencyId) return { receipts: [] };

  const where: Record<string, unknown> = { agencyId: session.agencyId };
  if (filters?.customerId) where.customerId = filters.customerId;
  if (filters?.paymentMode) where.paymentMode = filters.paymentMode;
  if (filters?.dateFrom || filters?.dateTo) {
    where.date = {
      ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
      ...(filters.dateTo ? { lte: new Date(filters.dateTo + "T23:59:59") } : {}),
    };
  }

  const receipts = await prisma.paymentReceipt.findMany({
    where,
    include: {
      customer: { select: { name: true, phone: true } },
      collectedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(Number(filters?.limit) || 100, 1), 1000),
  });

  return { receipts };
}

// ── Get daily cash reconciliation ────────────────────────────────────────────
export async function getDailyCashReconciliation(date?: string) {
  const session = await getAuthorizedSession("paymentReceipts", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized", data: null };
  }

  const targetDate = date ? new Date(date) : new Date();
  const start = new Date(targetDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(targetDate);
  end.setHours(23, 59, 59, 999);

  const [receipts, deliveries] = await Promise.all([
    prisma.paymentReceipt.findMany({
      where: { agencyId: session.agencyId, date: { gte: start, lte: end } },
      include: { customer: { select: { name: true } } },
    }),
    prisma.deliveryRecord.findMany({
      where: { agencyId: session.agencyId, date: { gte: start, lte: end } },
      select: { cashCollected: true },
    }),
  ]);

  const expectedFromDeliveries = deliveries.reduce((s, d) => s + d.cashCollected, 0);
  const actualReceiptsTotal = receipts.reduce((s, r) => s + r.amount, 0);
  const byMode = receipts.reduce((acc, r) => {
    acc[r.paymentMode] = (acc[r.paymentMode] ?? 0) + r.amount;
    return acc;
  }, {} as Record<string, number>);

  return {
    data: {
      date: start.toISOString().split("T")[0],
      expectedFromDeliveries: Math.round(expectedFromDeliveries),
      actualReceipted: Math.round(actualReceiptsTotal),
      variance: Math.round(actualReceiptsTotal - expectedFromDeliveries),
      receiptCount: receipts.length,
      byMode,
      receipts,
    },
  };
}

// ── Delete a receipt ─────────────────────────────────────────────────────────
export async function deletePaymentReceipt(id: string) {
  const session = await getAuthorizedSession("paymentReceipts", "delete");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };

  await prisma.paymentReceipt.delete({
    where: { id, agencyId: session.agencyId },
  });

  revalidatePath("/admin/payment-receipts");
  return { success: true };
}
