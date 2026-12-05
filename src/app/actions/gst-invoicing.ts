"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession } from "@/lib/server/guard";
import { generateInvoiceNo } from "@/lib/utils";
import { getUnifiedProductStockMap } from "@/lib/stock-accounting";
import { firstError } from "@/lib/validation/common";
import { lockStock, STOCK_TX_OPTIONS } from "@/lib/server/stock-lock";
import { GstInvoiceSchema, computeGstLine, computeGstTotals } from "@/lib/validation/gst";

export async function createGstInvoice(formData: FormData) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["gstInvoices", "create"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

  let rawItems: unknown;
  try {
    rawItems = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { error: "Invalid invoice items" };
  }
  const parsed = GstInvoiceSchema.safeParse({
    customerId: formData.get("customerId") ?? "",
    date: formData.get("date") ?? "",
    items: rawItems,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { customerId, date } = parsed.data;

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, agencyId: session.agencyId },
    select: { id: true },
  });
  if (!customer) return { error: "Customer not found or unauthorized" };

  // ── Products must belong to this agency; names come from the catalog ──────
  const productIds = [...new Set(parsed.data.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, agencyId: session.agencyId },
    select: { id: true, name: true },
  });
  const productName = new Map(products.map((p) => [p.id, p.name]));
  if (products.length !== productIds.length) {
    return { error: "One or more products were not found in your agency catalog." };
  }

  const requested = new Map<string, number>();
  for (const item of parsed.data.items) {
    requested.set(item.productId, (requested.get(item.productId) ?? 0) + item.qty);
  }

  // ── Server-side tax computation (client amounts/totals are ignored) ──────
  const items = parsed.data.items.map((i) => ({
    productId: i.productId,
    productName: productName.get(i.productId)!,
    hsnCode: i.hsnCode,
    gstRate: i.gstRate,
    qty: i.qty,
    rate: i.rate,
    ...computeGstLine(i.qty, i.rate, i.gstRate),
  }));
  const totals = computeGstTotals(items);

  // Stock check (summed per product across lines) + invoice under per-product
  // locks, so concurrent sales cannot both pass the check and oversell.
  const result = await prisma.$transaction(async (tx) => {
    await lockStock(tx, session.agencyId, [...requested.keys()]);
    const stockMap = await getUnifiedProductStockMap(session.agencyId, tx);
    for (const [productId, qty] of requested) {
      const officeStock = stockMap[productId]?.officeStock ?? 0;
      if (qty > officeStock) {
        return {
          error: `Insufficient office stock for "${productName.get(productId)}". Requested: ${qty}, Available in office: ${officeStock}.`,
        };
      }
    }

    const invoice = await tx.gstInvoice.create({
      data: {
        invoiceNo: generateInvoiceNo(),
        customerId,
        date,
        items,
        subtotal: totals.subtotal,
        gstAmount: totals.gstAmount,
        total: totals.total,
        agencyId: session.agencyId,
        status: "PENDING",
      },
    });
    return { invoice };
  }, STOCK_TX_OPTIONS);
  if ("error" in result) return { error: result.error };
  return { invoice: result.invoice };
}

// ── Stock map helper used by the page ────────────────────────────────────────
export async function getProductStockMap(agencyId?: string): Promise<
  Record<string, { officeStock: number; godownStock: number; godownEmpty?: number }>
> {
  const session = await getAuthorizedSession("gstInvoices", "read");
  if (!session || !session.agencyId) return {};

  const targetAgencyId = session.role === "SYSTEM_ADMIN" && agencyId ? agencyId : session.agencyId;
  return getUnifiedProductStockMap(targetAgencyId);
}
