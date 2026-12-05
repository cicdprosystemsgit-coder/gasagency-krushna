import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { activateSubscriptionFromPayment } from "@/lib/server/billing";
import { safeEqual } from "@/lib/server/crypto-utils";
import crypto from "crypto";

const CF_SECRET = process.env.CASHFREE_SECRET;

/** Reject webhooks whose timestamp is older/newer than this (replay protection). */
const MAX_SKEW_MS = 5 * 60 * 1000;

// Cashfree signs webhooks with: base64( HMAC-SHA256(secret, timestamp + rawBody) )
function verifySignature(rawBody: string, timestamp: string, signature: string): boolean {
  if (!CF_SECRET) return false; // fail closed when not configured
  const expected = crypto
    .createHmac("sha256", CF_SECRET)
    .update(timestamp + rawBody)
    .digest("base64");
  return safeEqual(expected, signature);
}

function isFreshTimestamp(timestamp: string): boolean {
  const n = Number(timestamp);
  if (!Number.isFinite(n)) return false;
  // Cashfree sends epoch milliseconds; tolerate seconds as well.
  const ms = n < 1e12 ? n * 1000 : n;
  return Math.abs(Date.now() - ms) <= MAX_SKEW_MS;
}

export async function POST(req: NextRequest) {
  const rawBody   = await req.text();
  const timestamp = req.headers.get("x-webhook-timestamp") ?? "";
  const signature = req.headers.get("x-webhook-signature") ?? "";

  if (!timestamp || !signature) {
    return NextResponse.json({ error: "Missing webhook headers" }, { status: 400 });
  }

  if (!verifySignature(rawBody, timestamp, signature)) {
    console.warn("[cashfree-webhook] Signature mismatch — rejecting request");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  if (!isFreshTimestamp(timestamp)) {
    console.warn("[cashfree-webhook] Stale timestamp — possible replay, rejecting");
    return NextResponse.json({ error: "Stale webhook" }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const eventType: string = payload.type ?? "";
  const order   = payload.data?.order;
  const payment = payload.data?.payment;

  if (typeof order?.order_id !== "string") {
    return NextResponse.json({ received: true }); // unrecognised shape — ack and ignore
  }

  const orderId = order.order_id as string;

  if (eventType === "PAYMENT_SUCCESS_WEBHOOK") {
    // Activation is idempotent and reads plan/amount from our own DB row.
    const result = await activateSubscriptionFromPayment({
      orderId,
      paidAmount:
        payment?.payment_amount !== undefined
          ? Number(payment.payment_amount)
          : order?.order_amount !== undefined
            ? Number(order.order_amount)
            : undefined,
      cfPaymentId:     String(payment?.cf_payment_id ?? ""),
      cfPaymentStatus: payment?.payment_status ?? "SUCCESS",
    });

    if (result.activated) {
      console.log(`[cashfree-webhook] Activated subscription for order ${orderId}`);
    } else if (result.reason !== "already_paid") {
      console.warn(`[cashfree-webhook] Not activated for order ${orderId}: ${result.reason}`);
    }
  }

  if (eventType === "PAYMENT_FAILED_WEBHOOK") {
    await prisma.cashfreeTransaction.updateMany({
      where: { orderId, status: { not: "PAID" } },
      data:  { status: "FAILED", cfPaymentStatus: payment?.payment_status ?? "FAILED" },
    });
  }

  return NextResponse.json({ received: true });
}
