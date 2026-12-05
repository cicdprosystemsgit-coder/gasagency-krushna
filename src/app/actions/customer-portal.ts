"use server";

// Public-facing server actions for customer self-service portal
// NO authentication required — access via unguessable per-customer portalToken

import { prisma } from "@/lib/prisma";
import { isFeatureEnabled } from "@/lib/features";
import { headers } from "next/headers";
import { checkRateLimit } from "@/lib/rateLimiter";
import { getClientIp } from "@/lib/server/crypto-utils";
import { verifyTurnstileToken } from "@/lib/server/turnstile";
import { isValidPortalToken } from "@/lib/validation/portal";

// Must match the options in app/customer/[code]/CustomerPortalClient.tsx
const COMPLAINT_CATEGORIES = ["DELIVERY_DELAY", "WRONG_CYLINDER", "BILLING", "CYLINDER_DAMAGE", "OTHER"] as const;

/** Per-IP and global rate caps against portal token enumeration / spam. */
async function portalRateLimit(
  bucket: string,
  perIpMax: number,
  globalMax: number
): Promise<boolean> {
  const ip = getClientIp(await headers());
  const ipOk = await checkRateLimit(`portal:${bucket}:${ip}`, perIpMax, 15 * 60_000);
  if (!ipOk) return false;
  return checkRateLimit(`portal:global:${bucket}`, globalMax, 15 * 60_000);
}

// ── Look up customer by unguessable portalToken ──────────────────────────────
export async function getCustomerPortalData(token: string, agencyId?: string) {
  const ip = getClientIp(await headers());
  if (!(await portalRateLimit("lookup", 30, 1000))) {
    return { error: "Too many requests. Please try again later." };
  }

  if (!isValidPortalToken(token)) {
    if (!(await checkRateLimit(`portal:miss:${ip}`, 10, 15 * 60_000))) {
      return { error: "Too many invalid link attempts. Please try again later." };
    }
    return { error: "Invalid portal link. Please request your personal portal link from your agency." };
  }

  const trimmedToken = token.trim();
  const customer = await prisma.customer.findFirst({
    where: {
      portalToken: trimmedToken,
      isActive: true,
      isDeleted: false,
      ...(agencyId ? { agencyId } : {}),
    },
    include: {
      agency: { select: { name: true, phone: true, address: true, city: true, enabledFeatures: true } },
    },
  });

  if (!customer) {
    if (!(await checkRateLimit(`portal:miss:${ip}`, 10, 15 * 60_000))) {
      return { error: "Too many invalid link attempts. Please try again later." };
    }
    return { error: "Portal link is invalid or expired. Please contact your agency." };
  }
  if (!isFeatureEnabled(customer.agency.enabledFeatures, "customer_portal")) {
    return { error: "Customer self-service portal is currently disabled by your agency." };
  }

  // Last 10 deliveries for this customer within their agency
  const deliveries = await prisma.deliveryRecord.findMany({
    where: { customerId: customer.id, agencyId: customer.agencyId },
    orderBy: { date: "desc" },
    take: 10,
    include: { product: { select: { name: true } } },
  });

  // Outstanding credit balance within their agency
  const creditEntries = await prisma.creditLedgerEntry.findMany({
    where: { customerId: customer.id, agencyId: customer.agencyId },
    orderBy: { date: "desc" },
    take: 20,
    select: { date: true, type: true, amount: true, description: true },
  });

  const outstandingBalance = creditEntries.reduce((sum, entry) => {
    if (entry.type === "CREDIT") return sum + entry.amount;
    if (entry.type === "PAYMENT") return sum - entry.amount;
    return sum;
  }, 0);

  // Recent complaints within their agency
  const complaints = await prisma.customerComplaint.findMany({
    where: { customerId: customer.id, agencyId: customer.agencyId },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, category: true, status: true, description: true, createdAt: true, resolvedAt: true },
  });

  // Recent payment receipts within their agency
  const receipts = await prisma.paymentReceipt.findMany({
    where: { customerId: customer.id, agencyId: customer.agencyId },
    orderBy: { date: "desc" },
    take: 10,
    select: { receiptNo: true, amount: true, paymentMode: true, date: true },
  });

  return {
    enabledFeatures: customer.agency.enabledFeatures,
    customer: {
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      type: customer.type,
      customerCode: customer.customerCode,
      agency: {
        name: customer.agency.name,
        phone: customer.agency.phone,
        address: customer.agency.address,
        city: customer.agency.city,
      },
    },
    deliveries: deliveries.map((d) => ({
      date: d.date.toISOString(),
      product: d.product.name,
      qty: d.deliveredQty,
      status: d.status,
    })),
    creditEntries: creditEntries.map((e) => ({
      ...e,
      date: e.date.toISOString(),
    })),
    outstandingBalance: Math.round(outstandingBalance * 100) / 100,
    complaints: complaints.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      resolvedAt: c.resolvedAt?.toISOString() ?? null,
    })),
    receipts: receipts.map((r) => ({
      ...r,
      date: r.date.toISOString(),
    })),
  };
}

// ── Raise complaint from customer portal ─────────────────────────────────────
export async function raiseComplaintFromPortal(data: {
  portalToken: string;
  category: string;
  description: string;
  turnstileToken?: string;
  agencyId?: string;
}) {
  const ip = getClientIp(await headers());
  if (!(await portalRateLimit("complaint", 5, 200))) {
    return { error: "Too many complaints submitted. Please try again later." };
  }

  const turnstileResult = await verifyTurnstileToken(data?.turnstileToken, ip);
  if (!turnstileResult.ok) {
    return { error: turnstileResult.error ?? "CAPTCHA verification failed." };
  }

  if (!isValidPortalToken(data?.portalToken)) {
    return { error: "Invalid portal link" };
  }
  if (typeof data.description !== "string" || data.description.trim().length < 10) {
    return { error: "Please provide a detailed description (at least 10 characters)" };
  }
  if (data.description.trim().length > 2000) {
    return { error: "Description must be at most 2000 characters" };
  }

  const customer = await prisma.customer.findFirst({
    where: {
      portalToken: data.portalToken.trim(),
      isActive: true,
      isDeleted: false,
      ...(data.agencyId ? { agencyId: data.agencyId } : {}),
    },
    select: { id: true, agencyId: true, agency: { select: { enabledFeatures: true } } },
  });

  if (!customer) return { error: "Customer not found" };
  if (!isFeatureEnabled(customer.agency.enabledFeatures, "customer_portal_complaints")) {
    return { error: "Complaint submission via portal is currently disabled by your agency." };
  }

  const complaint = await prisma.customerComplaint.create({
    data: {
      agencyId: customer.agencyId,
      customerId: customer.id,
      category: (COMPLAINT_CATEGORIES as readonly string[]).includes(data.category) ? data.category : "OTHER",
      description: data.description.trim(),
      status: "OPEN",
    },
  });

  return { complaint: { id: complaint.id, status: complaint.status } };
}
