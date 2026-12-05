"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { authorize, assertOwned, getAuthorizedSession } from "@/lib/server/guard";
import { CommercialSaleSchema, computeCommercialSaleTotals } from "@/lib/validation/sales";
import { formDataToObject, firstError } from "@/lib/validation/common";

export async function createCommercialSale(formData: FormData) {
  const auth = await authorize({ permission: ["commercialSales", "create"] });
  if (!auth.ok) return { error: auth.error };
  const { ctx } = auth;

  const parsed = CommercialSaleSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  // Every client-supplied foreign id must belong to the caller's agency.
  const [customerOk, productOk, deliveredByOk] = await Promise.all([
    assertOwned(ctx, "customer", input.customerId),
    assertOwned(ctx, "product", input.productId),
    input.deliveredById ? assertOwned(ctx, "user", input.deliveredById) : Promise.resolve(true),
  ]);
  if (!customerOk) return { error: "Customer not found" };
  if (!productOk) return { error: "Product not found" };
  if (!deliveredByOk) return { error: "Delivery person not found" };

  // Never trust client-computed totals — recompute on the server.
  const totals = computeCommercialSaleTotals(input);

  const sale = await prisma.commercialSale.create({
    data: {
      customerId: input.customerId,
      productId: input.productId,
      qty: input.qty,
      rate: input.rate,
      amount: totals.amount,
      cashCollected: input.cashCollected,
      udhariNew: totals.udhariNew,
      udhariPrev: input.udhariPrev,
      balance: totals.balance,
      date: input.date,
      addedById: ctx.userId,
      deliveredById: input.deliveredById,
      agencyId: ctx.agencyId,
    },
    include: {
      customer: { select: { name: true, type: true } },
      product: { select: { name: true } },
      addedBy: { select: { name: true } },
      deliveredBy: { select: { name: true } },
    },
  });

  revalidatePath("/admin/commercial-sales");
  revalidatePath("/manager/commercial-sales");
  revalidatePath("/staff/commercial-sales");

  return { sale };
}

export async function deleteCommercialSale(formData: FormData) {
  const session = await getAuthorizedSession("commercialSales", "delete");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) return { success: false };

  await prisma.commercialSale.delete({ where: { id: formData.get("id") as string, agencyId: session.agencyId } });

  revalidatePath("/admin/commercial-sales");
  revalidatePath("/manager/commercial-sales");
  revalidatePath("/staff/commercial-sales");

  return { success: true };
}
