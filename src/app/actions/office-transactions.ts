"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { OfficeTransactionSchema, officeTransactionAmount } from "@/lib/validation/transactions";
import { getUnifiedProductStockMap } from "@/lib/stock-accounting";
import { lockStock, STOCK_TX_OPTIONS } from "@/lib/server/stock-lock";

export async function verifyRegulatorNumber(regulatorNo: string) {
  const session = await getAuthorizedSession("transactions", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const record = await prisma.regulatorRecord.findFirst({
    where: {
      regulatorNo: regulatorNo.trim(),
      agencyId: session.agencyId,
      status: "ISSUED",
    },
    include: {
      customer: { select: { id: true, name: true, phone: true, customerCode: true } },
    },
  });

  if (!record) {
    return { error: "Regulator serial number not found or not currently active." };
  }

  return { record };
}

export async function createOfficeTransaction(formData: FormData) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["transactions", "create"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

  // Shared schema: enums, positive whole qty, positive rate, lengths, date window,
  // regulator rules. Amount is recomputed below — the client-sent value is ignored.
  const parsed = OfficeTransactionSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  const { type, customerId, inventoryId, unitRate, regulatorNo, oldRegulatorNo, newRegulatorNo } = input;
  const requestedQty = input.qty;
  const amount = officeTransactionAmount(requestedQty, unitRate);
  const paymentMode = input.paymentMode.toUpperCase() === "CREDIT" ? "CREDIT"
    : input.paymentMode.toUpperCase() === "CASH" ? "CASH" : input.paymentMode;

  // ── Referenced records must belong to this agency ────────────────────────
  if (customerId) {
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, agencyId: session.agencyId },
      select: { type: true },
    });
    if (!customer) return { error: "Customer not found" };
    // Mirrors the form: credit (udhaari) is only offered to commercial customers.
    if (paymentMode === "CREDIT" && customer.type !== "COMMERCIAL") {
      return { error: "Credit (udhaari) is only allowed for commercial customers." };
    }
  }
  if (inventoryId && !(await assertOwned(auth.ctx, "product", inventoryId))) {
    return { error: "Product not found" };
  }

  let autoDescription = input.description;
  if (type === "REGULATOR" && regulatorNo) {
    autoDescription = `Regulator Issued (S/N: ${regulatorNo})${autoDescription ? ` - ${autoDescription}` : ""}`;
  } else if (type === "REGULATOR_REPLACE" && oldRegulatorNo && newRegulatorNo) {
    autoDescription = `Regulator Replacement (Old: ${oldRegulatorNo} ➔ New: ${newRegulatorNo})${autoDescription ? ` - ${autoDescription}` : ""}`;
  }

  // Checks + writes run in one transaction under per-product stock locks (and
  // per-regulator-number locks), so concurrent sales cannot oversell and two
  // issues of the same regulator serial cannot both pass the duplicate check.
  // A failure part-way no longer leaves a sale without its credit/regulator rows.
  const result = await prisma.$transaction(async (tx) => {
    const regulatorNos = [regulatorNo, oldRegulatorNo, newRegulatorNo].filter((n): n is string => !!n).sort();
    for (const no of new Set(regulatorNos)) {
      const key = `regulator:${session.agencyId}:${no}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    }

    if (type === "REGULATOR" && regulatorNo) {
      const existing = await tx.regulatorRecord.findFirst({
        where: { regulatorNo, agencyId: session.agencyId, status: "ISSUED" },
        select: { id: true },
      });
      if (existing) {
        return { error: `Regulator #${regulatorNo} is already registered as active/issued in the system.` };
      }
    }

    let oldRecordId: string | null = null;
    if (type === "REGULATOR_REPLACE" && oldRegulatorNo && newRegulatorNo) {
      const oldRecord = await tx.regulatorRecord.findFirst({
        where: { regulatorNo: oldRegulatorNo, agencyId: session.agencyId, status: "ISSUED" },
        select: { id: true },
      });
      if (!oldRecord) {
        return { error: `Returned Regulator #${oldRegulatorNo} was not found in active system records.` };
      }
      oldRecordId = oldRecord.id;

      const existingNew = await tx.regulatorRecord.findFirst({
        where: { regulatorNo: newRegulatorNo, agencyId: session.agencyId, status: "ISSUED" },
        select: { id: true },
      });
      if (existingNew) {
        return { error: `New Regulator #${newRegulatorNo} is already active/issued in the system.` };
      }
    }

    // ── Office stock check when a product is linked ─────────────────────────
    if (inventoryId) {
      await lockStock(tx, session.agencyId, inventoryId);
      const stockMap = await getUnifiedProductStockMap(session.agencyId, tx);
      const officeStock = stockMap[inventoryId]?.officeStock ?? 0;

      if (requestedQty > officeStock) {
        const product = await tx.product.findUnique({
          where: { id: inventoryId },
          select: { name: true },
        });
        return {
          error: `Insufficient office stock for "${product?.name ?? "selected product"}". Requested: ${requestedQty}, Available in office: ${officeStock}.`,
        };
      }
    }

  const transaction = await tx.officeTransaction.create({
    data: {
      type,
      inventoryId: inventoryId || null,
      description: autoDescription,
      qty: requestedQty,
      unitRate,
      amount,
      paymentMode,
      remarks: input.remarks,
      date: input.date,
      addedById: session.userId,
      agencyId: session.agencyId,
      customerId,
    },
    include: {
      product: { select: { name: true } },
      addedBy: { select: { name: true } },
      customer: { select: { name: true, phone: true } },
    },
  });

  // ── Create Regulator Records ─────────────────────────────────────────────
  if (type === "REGULATOR" && regulatorNo && customerId) {
    await tx.regulatorRecord.create({
      data: {
        regulatorNo,
        status: "ISSUED",
        issuedAt: transaction.date,
        customerId,
        officeTransactionId: transaction.id,
        agencyId: session.agencyId,
        notes: `New regulator issuance via Office Transaction`,
      },
    });
  }

  if (type === "REGULATOR_REPLACE" && oldRegulatorNo && newRegulatorNo && customerId && oldRecordId) {
    {
      const newRecord = await tx.regulatorRecord.create({
        data: {
          regulatorNo: newRegulatorNo,
          status: "ISSUED",
          issuedAt: transaction.date,
          customerId,
          officeTransactionId: transaction.id,
          replacesId: oldRecordId,
          agencyId: session.agencyId,
          notes: `Replacement regulator issued (Replaces #${oldRegulatorNo})`,
        },
      });

      await tx.regulatorRecord.update({
        where: { id: oldRecordId },
        data: {
          status: "REPLACED",
          replacedById: newRecord.id,
        },
      });
    }
  }

  // ── Create Credit Entry if Payment Mode is CREDIT ─────────────────────────
  if (transaction.paymentMode === "CREDIT" && transaction.customerId) {
    await tx.creditLedgerEntry.create({
      data: {
        date: transaction.date,
        customerId: transaction.customerId,
        type: "CREDIT",
        amount: transaction.amount,
        description: `Office Transaction: ${transaction.product?.name ?? transaction.description ?? "Other Sale"}${transaction.remarks ? ` - ${transaction.remarks}` : ""}`,
        addedById: session.userId,
        agencyId: session.agencyId,
        officeTransactionId: transaction.id,
      },
    });
  }

    return { transaction };
  }, STOCK_TX_OPTIONS);
  if ("error" in result) return { error: result.error };
  const { transaction } = result;

  revalidatePath("/admin/credit-ledger");
  revalidatePath("/manager/credit-ledger");
  revalidatePath("/staff/credit-ledger");
  revalidatePath("/admin/regulators");
  revalidatePath("/manager/regulators");
  revalidatePath("/staff/regulators");

  return { transaction };
}

export async function deleteOfficeTransaction(formData: FormData) {
  const session = await getAuthorizedSession("transactions", "delete");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) return { success: false };

  await prisma.officeTransaction.delete({
    where: { id: formData.get("id") as string, agencyId: session.agencyId },
  });

  revalidatePath("/admin/credit-ledger");
  revalidatePath("/manager/credit-ledger");
  revalidatePath("/staff/credit-ledger");
  revalidatePath("/admin/regulators");
  revalidatePath("/manager/regulators");
  revalidatePath("/staff/regulators");

  return { success: true };
}
