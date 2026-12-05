"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { authorize, assertOwned, getAuthorizedSession } from "@/lib/server/guard";
import { generatePortalToken } from "@/lib/server/crypto-utils";
import { CreditEntrySchema } from "@/lib/validation/sales";
import { formDataToObject, firstError } from "@/lib/validation/common";

export async function createCreditEntry(formData: FormData) {
  // Server-side permission check (UI hides the form via canEdit, but that is not enforcement).
  const auth = await authorize({ permission: ["creditLedger", "create"] });
  if (!auth.ok) return { error: auth.error };
  const { ctx } = auth;

  const parsed = CreditEntrySchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  if (!(await assertOwned(ctx, "customer", input.customerId))) {
    return { error: "Customer not found" };
  }

  const entry = await prisma.creditLedgerEntry.create({
    data: {
      customerId: input.customerId,
      type: input.type,
      amount: input.amount,
      description: input.description,
      date: input.date,
      addedById: ctx.userId,
      agencyId: ctx.agencyId,
    },
    include: {
      customer: { select: { name: true, phone: true } },
      addedBy: { select: { name: true } },
    },
  });

  revalidatePath("/admin/credit-ledger");
  revalidatePath("/manager/credit-ledger");
  revalidatePath("/staff/credit-ledger");

  return { entry };
}

export async function addCustomer(formData: FormData) {
  const session = await getAuthorizedSession("creditLedger", "create");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) return { error: "Unauthorized" };

  const name = (formData.get("name") as string)?.trim();
  const phone = (formData.get("phone") as string)?.trim();
  const customerCode = (formData.get("customerCode") as string)?.trim() || null;

  if (!name) return { error: "Name is required" };
  if (!/^[a-zA-Z\s]+$/.test(name)) return { error: "Name: only alphabetic characters allowed" };
  if (!phone) return { error: "Phone is required" };
  if (!/^\d{10}$/.test(phone)) return { error: "Phone: must be exactly 10 digits" };

  const customer = await prisma.customer.create({
    data: {
      name,
      phone,
      address: (formData.get("address") as string) || null,
      type: (formData.get("type") as "COMMERCIAL" | "DOMESTIC") || "COMMERCIAL",
      customerCode: customerCode ? customerCode.toUpperCase() : null,
      portalToken: generatePortalToken(),
      agencyId: session.agencyId,
    },
  });

  revalidatePath("/admin/credit-ledger");
  revalidatePath("/manager/credit-ledger");
  revalidatePath("/staff/credit-ledger");

  return { customer };
}

export async function updateCreditEntry(id: string, formData: FormData) {
  const session = await getAuthorizedSession("creditLedger", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const amount = Number(formData.get("amount"));
  const type = formData.get("type") as string;
  const description = (formData.get("description") as string) || null;
  const dateStr = formData.get("date") as string;

  if (!amount || amount <= 0) return { error: "Invalid amount" };
  if (!type || !["CREDIT", "PAYMENT"].includes(type)) return { error: "Invalid type" };

  try {
    const entry = await prisma.creditLedgerEntry.update({
      where: {
        id,
        agencyId: session.agencyId,
      },
      data: {
        amount,
        type,
        description,
        date: dateStr ? new Date(dateStr) : new Date(),
      },
      include: {
        customer: { select: { name: true, phone: true } },
        addedBy: { select: { name: true } },
      },
    });

    revalidatePath("/admin/credit-ledger");
    revalidatePath("/manager/credit-ledger");
    revalidatePath("/staff/credit-ledger");

    return { entry };
  } catch (error: unknown) {
    console.error("[updateCreditEntry]", error);
    return { error: "Failed to update entry" };
  }
}
