"use server";

import { authorize, assertOwned, toSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { firstError, id as idSchema } from "@/lib/validation/common";
import {
  ConfirmUpiPaymentRequestSchema,
  CreateUpiPaymentRequestSchema,
} from "@/lib/validation/upi";
import { buildUpiPaymentUri, generateUpiTxnRef } from "@/lib/upi";
import {
  pickAuthorizedUpiAccount,
  resolveDeliveryBoyUpiAccounts,
} from "@/lib/server/upi-accounts";

export async function createUpiPaymentRequest(data: {
  amount: number;
  customerId?: string | null;
  upiAccountId?: string | null;
  paymentApp?: string;
  note?: string | null;
}) {
  const auth = await authorize({ permission: ["deliveries", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsed = CreateUpiPaymentRequestSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  if (input.customerId && !(await assertOwned(auth.ctx, "customer", input.customerId))) {
    return { error: "Customer not found or does not belong to your agency" };
  }

  const resolved = await resolveDeliveryBoyUpiAccounts(db, session.agencyId, session.userId);
  if (!resolved.enabled) {
    return {
      error: "Direct UPI QR payments are disabled in System Settings.",
    };
  }

  const selectedAccount = pickAuthorizedUpiAccount(resolved, input.upiAccountId);
  if (!selectedAccount) {
    return {
      error: input.upiAccountId
        ? "You are not assigned to the selected UPI / Merchant account."
        : "No UPI / Merchant account is assigned to you yet. Ask your Agency Admin to assign one in Settings or Staff Management.",
    };
  }

  const persistentUpiAccountId =
    selectedAccount.id === "legacy-default" ? null : selectedAccount.id;

  for (let attempt = 0; attempt < 4; attempt++) {
    const txnRef = generateUpiTxnRef("GAS");
    try {
      const request = await db.upiPaymentRequest.create({
        data: {
          agencyId: session.agencyId,
          deliveryBoyId: session.userId,
          customerId: input.customerId,
          upiAccountId: persistentUpiAccountId,
          amount: input.amount,
          upiId: selectedAccount.upiId,
          merchantName: selectedAccount.merchantName,
          txnRef,
          paymentApp: input.paymentApp,
          status: "PENDING",
          note: input.note,
        },
        include: {
          customer: { select: { name: true, phone: true, customerCode: true } },
          upiAccount: { select: { id: true, label: true, provider: true } },
        },
      });

      const upiUri = buildUpiPaymentUri({
        upiId: selectedAccount.upiId,
        merchantName: selectedAccount.merchantName,
        amount: input.amount,
        txnRef,
        note: input.note || `Ref ${txnRef}`,
      });

      revalidatePath("/delivery-boy/upi-collect");
      revalidatePath("/admin/upi-collections");
      return { request, upiUri };
    } catch (e) {
      const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
      if (code !== "P2002" || attempt === 3) {
        console.error("[createUpiPaymentRequest]", e);
        return { error: "Could not create UPI payment QR. Please try again." };
      }
    }
  }

  return { error: "Could not create UPI payment QR. Please try again." };
}

export async function confirmUpiPaymentRequest(data: {
  requestId: string;
  utrNo?: string | null;
  paymentApp?: string;
}) {
  const auth = await authorize({ permission: ["deliveries", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsed = ConfirmUpiPaymentRequestSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  const existing = await db.upiPaymentRequest.findFirst({
    where: { id: input.requestId },
  });
  if (!existing) return { error: "Payment request not found." };

  if (session.role === "DELIVERY_BOY" && existing.deliveryBoyId !== session.userId) {
    return { error: "You can only confirm your own payment QR requests." };
  }
  if (existing.status === "CANCELLED") {
    return { error: "This payment QR was cancelled. Please generate a new QR." };
  }

  if (input.utrNo) {
    const [dupUpi, dupDelivery] = await Promise.all([
      db.upiPaymentRequest.findFirst({
        where: {
          utrNo: input.utrNo,
          status: "CONFIRMED",
          id: { not: existing.id },
        },
        select: { id: true },
      }),
      db.deliveryRecord.findFirst({
        where: {
          utrNo: input.utrNo,
          ...(existing.deliveryRecordId ? { id: { not: existing.deliveryRecordId } } : {}),
        },
        select: { id: true },
      }),
    ]);

    if (dupUpi || dupDelivery) {
      return {
        error: `UTR / Ref ${input.utrNo} has already been used for another payment. Please verify the customer's payment screen.`,
      };
    }
  }

  let request;
  try {
    request = await db.upiPaymentRequest.update({
      where: { id: existing.id },
      data: {
        status: "CONFIRMED",
        utrNo: input.utrNo ?? existing.utrNo,
        paymentApp: input.paymentApp || existing.paymentApp,
        confirmedAt: existing.confirmedAt ?? new Date(),
      },
      include: {
        customer: { select: { name: true, phone: true, customerCode: true } },
        upiAccount: { select: { id: true, label: true, provider: true } },
      },
    });
  } catch (e) {
    const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
    if (code === "P2002") {
      return {
        error: `UTR / Ref ${input.utrNo} has already been used for another payment. Please verify the customer's payment screen.`,
      };
    }
    throw e;
  }

  revalidatePath("/delivery-boy/upi-collect");
  revalidatePath("/delivery-boy/my-deliveries");
  revalidatePath("/admin/upi-collections");
  revalidatePath("/cashier/verification");
  return { request };
}

export async function cancelUpiPaymentRequest(requestId: string) {
  const auth = await authorize({ permission: ["deliveries", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsedId = idSchema.safeParse(requestId);
  if (!parsedId.success) return { error: "Invalid payment request." };

  const existing = await db.upiPaymentRequest.findFirst({
    where: { id: parsedId.data },
    select: { id: true, deliveryBoyId: true, status: true },
  });
  if (!existing) return { error: "Payment request not found." };
  if (session.role === "DELIVERY_BOY" && existing.deliveryBoyId !== session.userId) {
    return { error: "You can only cancel your own payment QR requests." };
  }
  if (existing.status === "CONFIRMED") {
    return { error: "Confirmed payments cannot be cancelled." };
  }

  await db.upiPaymentRequest.update({
    where: { id: existing.id },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });

  revalidatePath("/delivery-boy/upi-collect");
  revalidatePath("/admin/upi-collections");
  return { success: true };
}
