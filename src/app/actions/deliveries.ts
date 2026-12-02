"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";

interface ParsedDeliveryInput {
  productId: string;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  paymentMode: string;
  partialCollectionMode: string;
  effectiveCash: number;
  effectiveCredit: number;
  finalNotes: string | null;
  deliveryDate: Date;
  deliveryLat: number | null;
  deliveryLng: number | null;
  deliveryAccuracy: number | null;
  paymentReceiptUrl: string | null;
  customerCardUrl: string | null;
  additionalImageUrl: string | null;
  photosCapturedAt: Date | null;
}

function parseDeliveryFormData(formData: FormData, productSaleRate: number): ParsedDeliveryInput {
  const productId = formData.get("productId") as string;
  const deliveredQty = Number(formData.get("deliveredQty"));
  // paymentMode can be: CASH | CREDIT | PARTIAL | PhonePe | GPay | Paytm | Others | <custom>
  const paymentMode = (formData.get("paymentMode") as string) || "CASH";
  const cashCollectedRaw = Number(formData.get("cashCollected")) || 0;
  const creditAmountRaw = Number(formData.get("creditAmount")) || 0;
  // partialCollectionMode: how the cash part of a PARTIAL payment was collected
  const partialCollectionMode = (formData.get("partialCollectionMode") as string) || "CASH";

  // ── Resolve effective cash / credit amounts per payment mode ──────────────
  let effectiveCash = 0;
  let effectiveCredit = 0;

  if (paymentMode === "CREDIT") {
    // Full credit — fetch product rate to derive credit amount if not provided
    effectiveCash = 0;
    if (cashCollectedRaw > 0) {
      // Delivery boy manually typed the credit value in the cash field
      effectiveCredit = cashCollectedRaw;
    } else if (creditAmountRaw > 0) {
      effectiveCredit = creditAmountRaw;
    } else {
      // Fall back to product saleRate × qty
      effectiveCredit = productSaleRate > 0 ? productSaleRate * deliveredQty : 0;
    }
  } else if (paymentMode === "PARTIAL") {
    // Split payment: some cash collected + some on credit
    effectiveCash = cashCollectedRaw;
    effectiveCredit = creditAmountRaw;
    // If credit part not provided, try to derive from product rate minus cash
    if (effectiveCredit <= 0) {
      const totalValue = productSaleRate > 0 ? productSaleRate * deliveredQty : 0;
      effectiveCredit = Math.max(0, totalValue - effectiveCash);
    }
  } else {
    // CASH / PhonePe / GPay / Paytm / Others — full payment received
    effectiveCash = cashCollectedRaw;
    effectiveCredit = 0;
  }

  const deliveryLatRaw = formData.get("deliveryLat");
  const deliveryLngRaw = formData.get("deliveryLng");
  const deliveryAccuracyRaw = formData.get("deliveryAccuracy");

  const deliveryLat = deliveryLatRaw && !isNaN(Number(deliveryLatRaw)) ? Number(deliveryLatRaw) : null;
  const deliveryLng = deliveryLngRaw && !isNaN(Number(deliveryLngRaw)) ? Number(deliveryLngRaw) : null;
  const deliveryAccuracy = deliveryAccuracyRaw && !isNaN(Number(deliveryAccuracyRaw)) ? Number(deliveryAccuracyRaw) : null;

  // ── Delivery Proof Photo URLs (Phase 1 + Phase 2) ─────────────────────────
  const paymentReceiptUrl = (formData.get("paymentReceiptUrl") as string) || null;
  const customerCardUrl = (formData.get("customerCardUrl") as string) || null;
  const additionalImageUrl = (formData.get("additionalImageUrl") as string) || null;
  const photosCapturedAt = (paymentReceiptUrl || customerCardUrl || additionalImageUrl)
    ? new Date()
    : null;

  const extraCharges = Number(formData.get("extraCharges")) || 0;
  const rawNotes = (formData.get("notes") as string) || "";
  const noteParts: string[] = [];
  if (rawNotes.trim()) noteParts.push(rawNotes.trim());
  if (paymentMode === "PARTIAL" && partialCollectionMode.trim()) {
    noteParts.push(`Partial via ${partialCollectionMode.trim()}`);
  }
  if (extraCharges > 0) {
    noteParts.push(`Extra/Delivery Charges: ₹${extraCharges.toFixed(2)}`);
  }
  const finalNotes = noteParts.length > 0 ? noteParts.join(" | ") : null;

  return {
    productId,
    deliveredQty,
    returnedQty: Number(formData.get("returnedQty")) || 0,
    pendingQty: Number(formData.get("pendingQty")) || 0,
    paymentMode,
    partialCollectionMode,
    effectiveCash,
    effectiveCredit,
    finalNotes,
    deliveryDate: new Date(formData.get("date") as string),
    deliveryLat,
    deliveryLng,
    deliveryAccuracy,
    paymentReceiptUrl,
    customerCardUrl,
    additionalImageUrl,
    photosCapturedAt,
  };
}

function revalidateDeliveryPaths(paymentMode: string) {
  revalidatePath("/admin/commercial-sales");
  revalidatePath("/manager/commercial-sales");
  revalidatePath("/staff/commercial-sales");
  revalidatePath("/delivery-boy/my-deliveries");
  revalidatePath("/delivery-boy/delivery-ledger");

  if (paymentMode === "CREDIT" || paymentMode === "PARTIAL") {
    revalidatePath("/admin/credit-ledger");
    revalidatePath("/manager/credit-ledger");
    revalidatePath("/staff/credit-ledger");
    revalidatePath("/delivery-boy/credit-ledger");
  }
}

export async function createDeliveryRecord(formData: FormData) {
  const session = await getSession();
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const customerId = formData.get("customerId") as string;
  const productId = formData.get("productId") as string;
  const deliveredQty = Number(formData.get("deliveredQty"));

  if (!customerId || !productId) return { error: "Customer and product required" };
  if (isNaN(deliveredQty) || deliveredQty < 0) return { error: "Delivered quantity cannot be negative" };

  const [customer, product] = await Promise.all([
    prisma.customer.findFirst({
      where: { id: customerId, agencyId: session.agencyId },
      select: { id: true },
    }),
    prisma.product.findFirst({
      where: { id: productId, agencyId: session.agencyId },
      select: { id: true, saleRate: true },
    }),
  ]);
  if (!customer) return { error: "Customer not found or does not belong to your agency" };
  if (!product) return { error: "Product not found or does not belong to your agency" };

  const parsed = parseDeliveryFormData(formData, product.saleRate);

  // ── Transactionally create delivery + optional credit ledger entry ────────
  const [delivery] = await prisma.$transaction(async (tx) => {
    const d = await tx.deliveryRecord.create({
      data: {
        customerId,
        productId: parsed.productId,
        deliveredQty: parsed.deliveredQty,
        returnedQty: parsed.returnedQty,
        pendingQty: parsed.pendingQty,
        cashCollected: parsed.effectiveCash,
        paymentMode: parsed.paymentMode,
        creditAmount: parsed.effectiveCredit,
        notes: parsed.finalNotes,
        date: parsed.deliveryDate,
        deliveredById: session.userId,
        agencyId: session.agencyId!,
        status: "DELIVERED",
        deliveryLat: parsed.deliveryLat,
        deliveryLng: parsed.deliveryLng,
        deliveryAccuracy: parsed.deliveryAccuracy,
        paymentReceiptUrl: parsed.paymentReceiptUrl,
        customerCardUrl: parsed.customerCardUrl,
        additionalImageUrl: parsed.additionalImageUrl,
        photosCapturedAt: parsed.photosCapturedAt,
      },
      include: {
        customer: { select: { name: true, phone: true, address: true, type: true, customerCode: true } },
        product: { select: { name: true, saleRate: true } },
      },
    });

    // Auto-create a Credit Ledger entry for CREDIT or PARTIAL modes (only for COMMERCIAL customers in case of PARTIAL)
    const isCommercial = d.customer.type === "COMMERCIAL";
    const shouldCreateCreditEntry =
      parsed.paymentMode === "CREDIT" || (parsed.paymentMode === "PARTIAL" && isCommercial);

    if (shouldCreateCreditEntry && parsed.effectiveCredit > 0) {
      const cashVia = parsed.paymentMode === "PARTIAL" ? ` via ${parsed.partialCollectionMode}` : "";
      await tx.creditLedgerEntry.create({
        data: {
          customerId,
          type: "CREDIT",
          amount: parsed.effectiveCredit,
          description:
            parsed.paymentMode === "PARTIAL"
              ? `Partial payment — ${d.product.name} × ${parsed.deliveredQty} [${d.customer.type}] — Cash ₹${parsed.effectiveCash.toFixed(0)}${cashVia}, Credit ₹${parsed.effectiveCredit.toFixed(0)}`
              : `Cylinder delivery — ${d.product.name} × ${parsed.deliveredQty} [${d.customer.type}] (Full Credit / Udhari)`,
          date: parsed.deliveryDate,
          addedById: session.userId,
          agencyId: session.agencyId!,
        },
      });
    }

    return [d];
  });

  revalidateDeliveryPaths(parsed.paymentMode);
  return { delivery };
}

export async function createMultipleDeliveryRecords(formData: FormData) {
  const session = await getSession();
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  let customerIds: string[] = [];
  try {
    const raw = JSON.parse((formData.get("customerIds") as string) || "[]");
    if (Array.isArray(raw)) {
      customerIds = Array.from(new Set(raw.filter((id): id is string => typeof id === "string" && id.trim().length > 0)));
    }
  } catch {
    return { error: "Invalid customer selection list" };
  }

  const productId = formData.get("productId") as string;
  const deliveredQty = Number(formData.get("deliveredQty"));

  if (customerIds.length === 0 || !productId) return { error: "At least one customer and product required" };
  if (isNaN(deliveredQty) || deliveredQty < 0) return { error: "Delivered quantity cannot be negative" };

  const [validCustomers, product] = await Promise.all([
    prisma.customer.findMany({
      where: { id: { in: customerIds }, agencyId: session.agencyId },
      select: { id: true },
    }),
    prisma.product.findFirst({
      where: { id: productId, agencyId: session.agencyId },
      select: { id: true, saleRate: true },
    }),
  ]);

  if (validCustomers.length !== customerIds.length) {
    return { error: "One or more selected customers do not belong to your agency" };
  }
  if (!product) return { error: "Product not found or does not belong to your agency" };

  const parsed = parseDeliveryFormData(formData, product.saleRate);

  const deliveries = await prisma.$transaction(async (tx) => {
    const created = [];
    for (const cId of customerIds) {
      const d = await tx.deliveryRecord.create({
        data: {
          customerId: cId,
          productId: parsed.productId,
          deliveredQty: parsed.deliveredQty,
          returnedQty: parsed.returnedQty,
          pendingQty: parsed.pendingQty,
          cashCollected: parsed.effectiveCash,
          paymentMode: parsed.paymentMode,
          creditAmount: parsed.effectiveCredit,
          notes: parsed.finalNotes,
          date: parsed.deliveryDate,
          deliveredById: session.userId,
          agencyId: session.agencyId!,
          status: "DELIVERED",
          deliveryLat: parsed.deliveryLat,
          deliveryLng: parsed.deliveryLng,
          deliveryAccuracy: parsed.deliveryAccuracy,
          paymentReceiptUrl: parsed.paymentReceiptUrl,
          customerCardUrl: parsed.customerCardUrl,
          additionalImageUrl: parsed.additionalImageUrl,
          photosCapturedAt: parsed.photosCapturedAt,
        },
        include: {
          customer: { select: { name: true, phone: true, address: true, type: true, customerCode: true } },
          product: { select: { name: true, saleRate: true } },
        },
      });

      const isCommercial = d.customer.type === "COMMERCIAL";
      const shouldCreateCreditEntry =
        parsed.paymentMode === "CREDIT" || (parsed.paymentMode === "PARTIAL" && isCommercial);

      if (shouldCreateCreditEntry && parsed.effectiveCredit > 0) {
        const cashVia = parsed.paymentMode === "PARTIAL" ? ` via ${parsed.partialCollectionMode}` : "";
        await tx.creditLedgerEntry.create({
          data: {
            customerId: cId,
            type: "CREDIT",
            amount: parsed.effectiveCredit,
            description:
              parsed.paymentMode === "PARTIAL"
                ? `Partial payment — ${d.product.name} × ${parsed.deliveredQty} [${d.customer.type}] — Cash ₹${parsed.effectiveCash.toFixed(0)}${cashVia}, Credit ₹${parsed.effectiveCredit.toFixed(0)}`
                : `Cylinder delivery — ${d.product.name} × ${parsed.deliveredQty} [${d.customer.type}] (Full Credit / Udhari)`,
            date: parsed.deliveryDate,
            addedById: session.userId,
            agencyId: session.agencyId!,
          },
        });
      }

      created.push(d);
    }
    return created;
  });

  revalidateDeliveryPaths(parsed.paymentMode);
  return { deliveries };
}
