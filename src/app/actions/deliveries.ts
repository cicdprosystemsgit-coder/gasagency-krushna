"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { getLocalDayBounds } from "@/lib/stock-accounting";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { DeliveryFormSchema } from "@/lib/validation/deliveries";
import { parseCoord } from "@/lib/validation/godown";
import { normalizeUtrNo, resolveDeliveryOnlineAmount } from "@/lib/upi";
import { pickAuthorizedUpiAccount, resolveDeliveryBoyUpiAccounts } from "@/lib/server/upi-accounts";

async function resolveActiveTripLogIdTx(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  agencyId: string,
  deliveredById: string,
  deliveryDate: Date
): Promise<string | null> {
  const vehicle = await tx.deliveryVehicle.findFirst({
    where: { agencyId, assignedToId: deliveredById },
    select: { id: true },
  });
  if (!vehicle) return null;

  const { dayStart, dayEnd } = getLocalDayBounds(deliveryDate);
  const tripsToday = await tx.vehicleTripLog.findMany({
    where: {
      agencyId,
      vehicleId: vehicle.id,
      isDeleted: false,
      date: { gte: dayStart, lte: dayEnd },
    },
    orderBy: [{ tripNumber: "desc" }, { createdAt: "desc" }],
    select: { id: true, tripStatus: true },
  });
  if (tripsToday.length === 0) return null;

  const activeTrip = tripsToday.find(
    (t) => t.tripStatus === "OUT_FOR_DELIVERY" || t.tripStatus === "LOADED"
  );
  return activeTrip ? activeTrip.id : tripsToday[0].id;
}

interface ParsedDeliveryInput {
  productId: string;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  paymentMode: string;
  partialCollectionMode: string | null;
  effectiveCash: number;
  effectiveCredit: number;
  extraCharges: number;
  pendingAmount: number;
  status: string;
  finalNotes: string | null;
  deliveryDate: Date;
  deliveryLat: number | null;
  deliveryLng: number | null;
  deliveryAccuracy: number | null;
  paymentReceiptUrl: string | null;
  customerCardUrl: string | null;
  additionalImageUrl: string | null;
  photosCapturedAt: Date | null;
  utrNo: string | null;
  upiRequestId: string | null;
  upiAccountId: string | null;
}

function parseDeliveryFormData(formData: FormData, productSaleRate: number): ParsedDeliveryInput {
  const productId = formData.get("productId") as string;
  const deliveredQty = Number(formData.get("deliveredQty"));
  // paymentMode can be: CASH | CREDIT | PARTIAL | PhonePe | GPay | Paytm | Others | <custom>
  const paymentMode = (formData.get("paymentMode") as string) || "CASH";
  const cashCollectedRaw = Number(formData.get("cashCollected")) || 0;
  const creditAmountRawStr = formData.get("creditAmount");
  const creditAmountHasExplicitValue =
    creditAmountRawStr !== null && String(creditAmountRawStr).trim() !== "";
  const creditAmountRaw = Number(creditAmountRawStr) || 0;
  const extraCharges = Number(formData.get("extraCharges")) || 0;
  const pendingQty = Number(formData.get("pendingQty")) || 0;
  const pendingAmountRaw = Number(formData.get("pendingAmount")) || 0;
  // partialCollectionMode: how the cash/online part of a PARTIAL payment was collected
  const partialCollectionMode = ((formData.get("partialCollectionMode") as string) || "CASH").trim();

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
      // Fall back to (product saleRate × qty) + extraCharges
      effectiveCredit = productSaleRate > 0 ? productSaleRate * deliveredQty + extraCharges : extraCharges;
    }
  } else if (paymentMode === "PARTIAL") {
    // Split payment:
    // - DOMESTIC: effectiveCash = cashCollected, effectiveCredit = online portion
    // - COMMERCIAL: effectiveCash = cash/online collected via partialCollectionMode, effectiveCredit = udhari/credit
    effectiveCash = cashCollectedRaw;
    effectiveCredit = creditAmountRaw;
    // Derive remainder ONLY if creditAmount was left blank (do not override an explicit "0")
    if (!creditAmountHasExplicitValue && effectiveCredit <= 0) {
      const totalValue = productSaleRate > 0 ? productSaleRate * deliveredQty + extraCharges : extraCharges;
      effectiveCredit = Math.max(0, totalValue - effectiveCash);
    }
  } else {
    // CASH / PhonePe / GPay / Paytm / Paybook / Others — full payment received
    effectiveCash = cashCollectedRaw;
    effectiveCredit = 0;
  }

  const status = deliveredQty === 0 && pendingQty > 0 ? "PENDING" : "DELIVERED";

  const deliveryLatRaw = formData.get("deliveryLat");
  const deliveryLngRaw = formData.get("deliveryLng");
  const deliveryAccuracyRaw = formData.get("deliveryAccuracy");

  const deliveryLat = parseCoord(deliveryLatRaw, 90);
  const deliveryLng = parseCoord(deliveryLngRaw, 180);
  const deliveryAccuracy = parseCoord(deliveryAccuracyRaw, 1_000_000);

  // ── Delivery Proof Photo URLs (Phase 1 + Phase 2) ─────────────────────────
  const paymentReceiptUrl = (formData.get("paymentReceiptUrl") as string) || null;
  const customerCardUrl = (formData.get("customerCardUrl") as string) || null;
  const additionalImageUrl = (formData.get("additionalImageUrl") as string) || null;
  const photosCapturedAt = (paymentReceiptUrl || customerCardUrl || additionalImageUrl)
    ? new Date()
    : null;
  const rawUtr = String(formData.get("utrNo") ?? "").trim();
  const utrNo = rawUtr ? normalizeUtrNo(rawUtr) : null;
  const upiRequestId = String(formData.get("upiRequestId") ?? "").trim() || null;
  const rawUpiAccountId = String(formData.get("upiAccountId") ?? "").trim() || null;
  const upiAccountId = rawUpiAccountId === "legacy-default" ? null : rawUpiAccountId;

  const rawNotes = (formData.get("notes") as string) || "";
  const noteParts: string[] = [];
  if (rawNotes.trim()) noteParts.push(rawNotes.trim());
  if (paymentMode === "PARTIAL" && partialCollectionMode) {
    noteParts.push(`Partial via ${partialCollectionMode}`);
  }
  if (extraCharges > 0) {
    noteParts.push(`Extra/Delivery Charges: ₹${extraCharges.toFixed(2)}`);
  }
  if (pendingAmountRaw > 0) {
    noteParts.push(`Pending Payment: ₹${pendingAmountRaw.toFixed(2)}`);
  }
  const finalNotes = noteParts.length > 0 ? noteParts.join(" | ") : null;

  return {
    productId,
    deliveredQty,
    returnedQty: Number(formData.get("returnedQty")) || 0,
    pendingQty,
    paymentMode,
    partialCollectionMode: paymentMode === "PARTIAL" ? partialCollectionMode : null,
    effectiveCash,
    effectiveCredit,
    extraCharges,
    pendingAmount: Math.max(0, pendingAmountRaw),
    status,
    finalNotes,
    deliveryDate: new Date(formData.get("date") as string),
    deliveryLat,
    deliveryLng,
    deliveryAccuracy,
    paymentReceiptUrl,
    customerCardUrl,
    additionalImageUrl,
    photosCapturedAt,
    utrNo,
    upiRequestId,
    upiAccountId,
  };
}

function revalidateDeliveryPaths(paymentMode: string) {
  revalidatePath("/delivery-boy");
  revalidatePath("/delivery-boy/my-deliveries");
  revalidatePath("/delivery-boy/delivery-ledger");
  revalidatePath("/delivery-boy/cylinder-closing");
  revalidatePath("/delivery-boy/daily-closing");
  revalidatePath("/manager/daily-closing");
  revalidatePath("/admin/daily-closing");
  revalidatePath("/admin/daily-sheet");
  revalidatePath("/manager/daily-sheet");
  revalidatePath("/godown-keeper/daily-sheet");
  revalidatePath("/admin/stock");
  revalidatePath("/manager/stock");
  revalidatePath("/godown-keeper/stock");
  revalidatePath("/staff/stock");
  revalidatePath("/godown-keeper/cylinder-closing");
  revalidatePath("/manager/cylinder-closing");
  revalidatePath("/admin/cylinder-closing");
  revalidatePath("/admin/commercial-sales");
  revalidatePath("/manager/commercial-sales");
  revalidatePath("/staff/commercial-sales");

  if (paymentMode === "CREDIT" || paymentMode === "PARTIAL") {
    revalidatePath("/admin/credit-ledger");
    revalidatePath("/manager/credit-ledger");
    revalidatePath("/staff/credit-ledger");
    revalidatePath("/delivery-boy/credit-ledger");
  }
}

export async function createDeliveryRecord(formData: FormData) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["deliveries", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

  const customerId = formData.get("customerId") as string;
  const productId = formData.get("productId") as string;
  const deliveredQty = Number(formData.get("deliveredQty"));

  if (!customerId || !productId) return { error: "Customer and product required" };
  if (isNaN(deliveredQty) || deliveredQty < 0) return { error: "Delivered quantity cannot be negative" };
  const bounds = DeliveryFormSchema.safeParse(formDataToObject(formData));
  if (!bounds.success) return { error: firstError(bounds.error) };

  const [customer, product] = await Promise.all([
    prisma.customer.findFirst({
      where: { id: customerId, agencyId: session.agencyId },
      select: { id: true, type: true },
    }),
    prisma.product.findFirst({
      where: { id: productId, agencyId: session.agencyId },
      select: { id: true, saleRate: true },
    }),
  ]);
  if (!customer) return { error: "Customer not found or does not belong to your agency" };
  if (!product) return { error: "Product not found or does not belong to your agency" };

  const parsed = parseDeliveryFormData(formData, product.saleRate);

  let resolvedUpiAccountId: string | null = parsed.upiAccountId;
  if (resolvedUpiAccountId) {
    if (session.role === "DELIVERY_BOY") {
      const resolved = await resolveDeliveryBoyUpiAccounts(prisma, session.agencyId!, session.userId);
      const allowed = pickAuthorizedUpiAccount(resolved, resolvedUpiAccountId);
      if (!allowed) {
        return { error: "Selected UPI / Merchant account is not assigned to you." };
      }
    } else {
      const validAcc = await prisma.agencyUpiAccount.findFirst({
        where: { id: resolvedUpiAccountId, agencyId: session.agencyId!, isActive: true },
        select: { id: true },
      });
      if (!validAcc) return { error: "Selected UPI / Merchant account not found." };
    }
  } else if (parsed.upiRequestId) {
    const reqRow = await prisma.upiPaymentRequest.findFirst({
      where: { id: parsed.upiRequestId, agencyId: session.agencyId! },
      select: { upiAccountId: true },
    });
    if (reqRow?.upiAccountId) resolvedUpiAccountId = reqRow.upiAccountId;
  }

  if (parsed.utrNo) {
    const [dupDelivery, dupUpi] = await Promise.all([
      prisma.deliveryRecord.findFirst({
        where: { agencyId: session.agencyId, utrNo: parsed.utrNo },
        select: { id: true },
      }),
      prisma.upiPaymentRequest.findFirst({
        where: {
          agencyId: session.agencyId,
          utrNo: parsed.utrNo,
          status: "CONFIRMED",
          ...(parsed.upiRequestId ? { id: { not: parsed.upiRequestId } } : {}),
        },
        select: { id: true },
      }),
    ]);
    if (dupDelivery || dupUpi) {
      return {
        error: `UTR / Ref ${parsed.utrNo} has already been used for another payment. Please verify the payment receipt.`,
      };
    }
  }

  if (parsed.upiRequestId) {
    const upiReq = await prisma.upiPaymentRequest.findFirst({
      where: {
        id: parsed.upiRequestId,
        agencyId: session.agencyId!,
        deliveryBoyId: session.userId,
      },
      select: { id: true, amount: true, status: true, deliveryRecordId: true, upiAccountId: true },
    });
    if (!upiReq) {
      return { error: "Linked UPI QR payment request was not found." };
    }
    if (upiReq.status === "CANCELLED") {
      return { error: "Linked UPI QR payment was cancelled. Please generate a new QR." };
    }
    if (upiReq.deliveryRecordId) {
      return { error: "This UPI QR payment is already linked to another delivery." };
    }

    const expectedOnlineAmount = resolveDeliveryOnlineAmount({
      paymentMode: parsed.paymentMode,
      partialCollectionMode: parsed.partialCollectionMode,
      effectiveCash: parsed.effectiveCash,
      effectiveCredit: parsed.effectiveCredit,
      customerType: customer.type,
    });
    if (expectedOnlineAmount <= 0) {
      return { error: "Cannot link a UPI QR payment to a non-online delivery." };
    }
    if (Math.abs(upiReq.amount - expectedOnlineAmount) > 0.01) {
      return {
        error: `UPI QR amount (₹${upiReq.amount.toFixed(2)}) does not match the online payment amount (₹${expectedOnlineAmount.toFixed(2)}). Please regenerate the QR for the exact amount.`,
      };
    }
    if (!resolvedUpiAccountId && upiReq.upiAccountId) {
      resolvedUpiAccountId = upiReq.upiAccountId;
    }
  }

  let delivery;
  try {
    // ── Transactionally create delivery + optional credit ledger entry ────────
    [delivery] = await prisma.$transaction(async (tx) => {
    const activeTripLogId = await resolveActiveTripLogIdTx(
      tx,
      session.agencyId!,
      session.userId,
      parsed.deliveryDate
    );

    const d = await tx.deliveryRecord.create({
      data: {
        customerId,
        productId: parsed.productId,
        deliveredQty: parsed.deliveredQty,
        returnedQty: parsed.returnedQty,
        pendingQty: parsed.pendingQty,
        cashCollected: parsed.effectiveCash,
        paymentMode: parsed.paymentMode,
        partialCollectionMode: parsed.partialCollectionMode,
        creditAmount: parsed.effectiveCredit,
        extraCharges: parsed.extraCharges,
        pendingAmount: parsed.pendingAmount,
        notes: parsed.finalNotes,
        date: parsed.deliveryDate,
        deliveredById: session.userId,
        agencyId: session.agencyId!,
        tripLogId: activeTripLogId,
        status: parsed.status,
        deliveryLat: parsed.deliveryLat,
        deliveryLng: parsed.deliveryLng,
        deliveryAccuracy: parsed.deliveryAccuracy,
        paymentReceiptUrl: parsed.paymentReceiptUrl,
        customerCardUrl: parsed.customerCardUrl,
        additionalImageUrl: parsed.additionalImageUrl,
        photosCapturedAt: parsed.photosCapturedAt,
        utrNo: parsed.utrNo,
        upiAccountId: resolvedUpiAccountId,
      },
      include: {
        customer: { select: { name: true, phone: true, address: true, type: true, customerCode: true } },
        product: { select: { name: true, saleRate: true } },
        upiAccount: { select: { id: true, label: true, upiId: true } },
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
          deliveryRecordId: d.id,
        },
      });
    }

    if (parsed.upiRequestId) {
      const upiReq = await tx.upiPaymentRequest.findFirst({
        where: {
          id: parsed.upiRequestId,
          agencyId: session.agencyId!,
          deliveryBoyId: session.userId,
          deliveryRecordId: null,
        },
        select: { id: true, status: true, confirmedAt: true, utrNo: true },
      });
      if (upiReq && upiReq.status !== "CANCELLED") {
        await tx.upiPaymentRequest.update({
          where: { id: upiReq.id },
          data: {
            deliveryRecordId: d.id,
            customerId,
            status: "CONFIRMED",
            utrNo: parsed.utrNo ?? upiReq.utrNo,
            confirmedAt: upiReq.confirmedAt ?? new Date(),
          },
        });
      }
    }

    return [d];
    });
  } catch (e) {
    const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
    if (code === "P2002") {
      return {
        error: `UTR / Ref ${parsed.utrNo ?? ""} has already been used for another payment. Please verify the payment receipt.`,
      };
    }
    throw e;
  }

  revalidateDeliveryPaths(parsed.paymentMode);
  return { delivery };
}

export async function createMultipleDeliveryRecords(formData: FormData) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["deliveries", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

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
  if (customerIds.length > 200) return { error: "Too many customers selected at once" };
  if (isNaN(deliveredQty) || deliveredQty < 0) return { error: "Delivered quantity cannot be negative" };
  const bounds = DeliveryFormSchema.safeParse(formDataToObject(formData));
  if (!bounds.success) return { error: firstError(bounds.error) };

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

  let resolvedMultiUpiAccountId: string | null = parsed.upiAccountId;
  if (resolvedMultiUpiAccountId) {
    if (session.role === "DELIVERY_BOY") {
      const resolved = await resolveDeliveryBoyUpiAccounts(prisma, session.agencyId!, session.userId);
      const allowed = pickAuthorizedUpiAccount(resolved, resolvedMultiUpiAccountId);
      if (!allowed) {
        return { error: "Selected UPI / Merchant account is not assigned to you." };
      }
    } else {
      const validAcc = await prisma.agencyUpiAccount.findFirst({
        where: { id: resolvedMultiUpiAccountId, agencyId: session.agencyId!, isActive: true },
        select: { id: true },
      });
      if (!validAcc) return { error: "Selected UPI / Merchant account not found." };
    }
  }

  if (parsed.utrNo) {
    const [dupDelivery, dupUpi] = await Promise.all([
      prisma.deliveryRecord.findFirst({
        where: { agencyId: session.agencyId, utrNo: parsed.utrNo },
        select: { id: true },
      }),
      prisma.upiPaymentRequest.findFirst({
        where: {
          agencyId: session.agencyId,
          utrNo: parsed.utrNo,
          status: "CONFIRMED",
        },
        select: { id: true },
      }),
    ]);
    if (dupDelivery || dupUpi) {
      return {
        error: `UTR / Ref ${parsed.utrNo} has already been used for another payment. Please verify the payment receipt.`,
      };
    }
  }

  let deliveries;
  try {
    deliveries = await prisma.$transaction(async (tx) => {
    const activeTripLogId = await resolveActiveTripLogIdTx(
      tx,
      session.agencyId!,
      session.userId,
      parsed.deliveryDate
    );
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
          partialCollectionMode: parsed.partialCollectionMode,
          creditAmount: parsed.effectiveCredit,
          extraCharges: parsed.extraCharges,
          pendingAmount: parsed.pendingAmount,
          notes: parsed.finalNotes,
          date: parsed.deliveryDate,
          deliveredById: session.userId,
          agencyId: session.agencyId!,
          tripLogId: activeTripLogId,
          status: parsed.status,
          deliveryLat: parsed.deliveryLat,
          deliveryLng: parsed.deliveryLng,
          deliveryAccuracy: parsed.deliveryAccuracy,
          paymentReceiptUrl: parsed.paymentReceiptUrl,
          customerCardUrl: parsed.customerCardUrl,
          additionalImageUrl: parsed.additionalImageUrl,
          photosCapturedAt: parsed.photosCapturedAt,
          utrNo: parsed.utrNo,
          upiAccountId: resolvedMultiUpiAccountId,
        },
        include: {
          customer: { select: { name: true, phone: true, address: true, type: true, customerCode: true } },
          product: { select: { name: true, saleRate: true } },
          upiAccount: { select: { id: true, label: true, upiId: true } },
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
            deliveryRecordId: d.id,
          },
        });
      }

      created.push(d);
    }
    return created;
    });
  } catch (e) {
    const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
    if (code === "P2002") {
      return {
        error: `UTR / Ref ${parsed.utrNo ?? ""} has already been used for another payment. Please verify the payment receipt.`,
      };
    }
    throw e;
  }

  revalidateDeliveryPaths(parsed.paymentMode);
  return { deliveries };
}

export async function collectPendingEmptyCylinder(payload: {
  deliveryId: string;
  collectedQty: number;
}) {
  const session = await getAuthorizedSession("deliveries", "update");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const qty = Math.floor(Number(payload.collectedQty) || 0);
  if (qty <= 0) return { error: "Collected empty quantity must be at least 1." };

  const existing = await prisma.deliveryRecord.findFirst({
    where: {
      id: payload.deliveryId,
      agencyId: session.agencyId,
    },
    select: {
      id: true,
      deliveredById: true,
      deliveredQty: true,
      returnedQty: true,
      paymentMode: true,
      notes: true,
      customer: { select: { name: true } },
    },
  });

  if (!existing) return { error: "Delivery record not found." };
  if (
    session.role === "DELIVERY_BOY" &&
    existing.deliveredById !== session.userId
  ) {
    return { error: "You can only collect pending empties for your own deliveries." };
  }

  const remainingDue = Math.max(0, (existing.deliveredQty || 0) - (existing.returnedQty || 0));
  if (remainingDue <= 0) {
    return { error: "All empty cylinders for this delivery are already collected." };
  }
  if (qty > remainingDue) {
    return { error: `Cannot collect ${qty}; only ${remainingDue} empty cylinder(s) pending.` };
  }

  const stamp = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
  const noteEntry = `Collected ${qty} pending empty (${stamp}) by ${session.name || session.role}`;
  const updatedNotes = existing.notes ? `${existing.notes} | ${noteEntry}` : noteEntry;

  await prisma.deliveryRecord.update({
    where: { id: existing.id },
    data: {
      returnedQty: { increment: qty },
      notes: updatedNotes,
    },
  });

  revalidateDeliveryPaths(existing.paymentMode || "CASH");
  return {
    success: true,
    customerName: existing.customer.name,
    collectedQty: qty,
    remainingPending: remainingDue - qty,
  };
}
