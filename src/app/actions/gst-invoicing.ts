"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { generateInvoiceNo } from "@/lib/utils";
import { getUnifiedProductStockMap } from "@/lib/stock-accounting";

export async function createGstInvoice(formData: FormData) {
  const session = await getSession();
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const customerId = formData.get("customerId") as string;
  if (!customerId) return { error: "Customer required" };

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, agencyId: session.agencyId },
    select: { id: true },
  });
  if (!customer) return { error: "Customer not found or unauthorized" };

  const items = JSON.parse(formData.get("items") as string) as Array<{
    productId: string;
    productName: string;
    hsnCode?: string;
    gstRate?: number;
    qty: number;
    rate: number;
    amount: number;
    cgstAmount?: number;
    sgstAmount?: number;
    totalAmount?: number;
  }>;
  if (!items?.length) return { error: "At least one item required" };

  // ── Stock availability check ──────────────────────────────────────────────
  const stockMap = await getUnifiedProductStockMap(session.agencyId);
  for (const item of items) {
    if (!item.productId) continue;

    // Verify product belongs to this agency
    const product = await prisma.product.findFirst({
      where: { id: item.productId, agencyId: session.agencyId },
      select: { name: true },
    });
    if (!product) {
      return { error: `Product "${item.productName}" not found in your agency catalog.` };
    }

    const officeStock = stockMap[item.productId]?.officeStock ?? 0;

    if (item.qty > officeStock) {
      return {
        error: `Insufficient office stock for "${product.name}". Requested: ${item.qty}, Available in office: ${officeStock}.`,
      };
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  const invoice = await prisma.gstInvoice.create({
    data: {
      invoiceNo: generateInvoiceNo(),
      customerId,
      date: new Date(formData.get("date") as string),
      items,
      subtotal: Number(formData.get("subtotal")),
      gstAmount: Number(formData.get("gstAmount")),
      total: Number(formData.get("total")),
      agencyId: session.agencyId,
      status: "PENDING",
    },
  });
  return { invoice };
}

// ── Stock map helper used by the page ────────────────────────────────────────
export async function getProductStockMap(agencyId?: string): Promise<
  Record<string, { officeStock: number; godownStock: number; godownEmpty?: number }>
> {
  const session = await getSession();
  if (!session || !session.agencyId) return {};

  const targetAgencyId = session.role === "SYSTEM_ADMIN" && agencyId ? agencyId : session.agencyId;
  return getUnifiedProductStockMap(targetAgencyId);
}
