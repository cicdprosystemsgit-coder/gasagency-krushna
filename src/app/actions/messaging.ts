"use server";

import { prisma } from "@/lib/prisma";
import { openSecret } from "@/lib/server/crypto/field-crypto";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { firstError, id as idSchema, phone as phoneSchema, text, qty, MAX_QTY } from "@/lib/validation/common";
import { monthYearSchema } from "@/lib/validation/attendance";

const sendSchema = z.object({
  recipientPhone: phoneSchema,
  // WhatsApp text messages are capped at 4096 characters.
  message: text(4096, "Message").pipe(z.string().min(1, "Message is required")),
  type: z.string().regex(/^[A-Z_]{1,40}$/, "Invalid message type"),
});

// ── WhatsApp message via Meta Cloud API ────────────────────────────────────
async function sendWhatsAppMessage(
  phoneNumberId: string,
  apiToken: string,
  to: string,
  text: string
): Promise<{ success: boolean; error?: string }> {
  const phone = to.replace(/\D/g, "");
  const formattedPhone = phone.startsWith("91") ? phone : `91${phone}`;

  try {
    const res = await fetch(
      `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: formattedPhone,
          type: "text",
          text: { body: text },
        }),
      }
    );
    if (!res.ok) {
      const err = await res.json();
      return { success: false, error: JSON.stringify(err) };
    }
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: (e as Error).message };
  }
}

// ── Send any text message ──────────────────────────────────────────────────
export async function sendWhatsApp(data: {
  recipientPhone: string;
  message: string;
  type: string;
}) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ roles: ["ADMIN", "MANAGER"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const parsed = sendSchema.safeParse(data);
  if (!parsed.success) return { error: firstError(parsed.error) };
  data = parsed.data;

  const agency = await prisma.agency.findUnique({
    where: { id: session.agencyId },
    select: { whatsappApiKey: true },
  });

  if (!agency?.whatsappApiKey) {
    return { error: "WhatsApp API not configured for this agency. Please set it in Agency Settings." };
  }

  // Level 5 secret: double-encrypted at rest, opened only here, for this one send.
  // Expected format: "PHONE_NUMBER_ID:ACCESS_TOKEN"
  const whatsappKey = (await openSecret(agency.whatsappApiKey, "whatsappApiKey")) ?? "";
  const [phoneNumberId, ...tokenParts] = whatsappKey.split(":");
  const apiToken = tokenParts.join(":");

  if (!phoneNumberId || !apiToken) {
    return { error: "Invalid WhatsApp API key format. Expected: PHONE_NUMBER_ID:ACCESS_TOKEN" };
  }

  const result = await sendWhatsAppMessage(
    phoneNumberId,
    apiToken,
    data.recipientPhone,
    data.message
  );

  // Log the message regardless of success/failure
  await prisma.messageLog.create({
    data: {
      agencyId: session.agencyId,
      recipient: data.recipientPhone,
      type: data.type,
      channel: "WHATSAPP",
      status: result.success ? "SENT" : "FAILED",
      payload: { message: data.message },
      errorMsg: result.error ?? null,
    },
  });

  return result.success ? { success: true } : { error: result.error };
}

// ── Send salary slip notification ──────────────────────────────────────────
export async function sendSalarySlipWhatsApp(employeeId: string, month: number, year: number) {
  const session = await getAuthorizedSession("customers", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };
  if (!idSchema.safeParse(employeeId).success) return { error: "Invalid employee" };
  const my = monthYearSchema.safeParse({ month, year });
  if (!my.success) return { error: firstError(my.error) };

  const employee = await prisma.user.findFirst({
    where: { id: employeeId, agencyId: session.agencyId },
    select: { name: true, phone: true },
  });

  if (!employee?.phone) return { error: "Employee has no phone number registered" };

  const monthName = new Date(year, month - 1, 1).toLocaleString("en-IN", { month: "long" });
  const message = `Dear ${employee.name},\n\nYour salary slip for ${monthName} ${year} has been processed. Please log in to your dashboard to view and download it.\n\nThank you.`;

  return sendWhatsApp({
    recipientPhone: employee.phone,
    message,
    type: "SALARY_SLIP",
  });
}

// ── Send delivery OTP/confirmation to customer ─────────────────────────────
export async function sendDeliveryConfirmation(customerId: string, cylindersDelivered: number) {
  const session = await getAuthorizedSession("customers", "create");
  if (!session || !session.agencyId) return { error: "Unauthorized" };
  if (!idSchema.safeParse(customerId).success) return { error: "Invalid customer" };
  const count = qty.safeParse(cylindersDelivered);
  if (!count.success) return { error: firstError(count.error) };
  cylindersDelivered = count.data;

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, agencyId: session.agencyId },
    select: { name: true, phone: true },
  });

  if (!customer?.phone) return { error: "Customer has no phone number" };

  const message = `Dear ${customer.name},\n\n✅ Your delivery of ${cylindersDelivered} cylinder(s) has been completed today. Thank you for your business!\n\nFor any queries, please contact your gas agency.`;

  return sendWhatsApp({
    recipientPhone: customer.phone,
    message,
    type: "DELIVERY_REMINDER",
  });
}

// ── Send low stock alert to godown keeper ─────────────────────────────────
export async function sendLowStockAlert(productName: string, closingStock: number) {
  const session = await getAuthorizedSession("customers", "create");
  if (!session || !session.agencyId) return { error: "Unauthorized" };
  const product = text(120, "Product name").pipe(z.string().min(1)).safeParse(productName);
  if (!product.success) return { error: "Invalid product name" };
  productName = product.data;
  if (typeof closingStock !== "number" || !Number.isFinite(closingStock) || Math.abs(closingStock) > MAX_QTY) {
    return { error: "Invalid stock value" };
  }

  const godownKeepers = await prisma.user.findMany({
    where: { agencyId: session.agencyId, role: "GODOWN_KEEPER", isActive: true },
    select: { phone: true, name: true },
  });

  const message = `⚠️ LOW STOCK ALERT\n\nProduct: ${productName}\nCurrent Stock: ${closingStock} units\n\nPlease arrange replenishment urgently.`;

  const results = await Promise.allSettled(
    godownKeepers
      .filter((gk) => gk.phone)
      .map((gk) =>
        sendWhatsApp({ recipientPhone: gk.phone!, message, type: "LOW_STOCK" })
      )
  );

  return { success: true, sent: results.filter((r) => r.status === "fulfilled").length };
}

// ── Get message logs ───────────────────────────────────────────────────────
export async function getMessageLogs(limit = 50) {
  const session = await getAuthorizedSession("customers", "read");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { logs: [] };

  const logs = await prisma.messageLog.findMany({
    where: { agencyId: session.agencyId },
    orderBy: { sentAt: "desc" },
    take: Math.min(Math.max(Number.isInteger(limit) ? limit : 50, 1), 200),
  });

  return { logs };
}
