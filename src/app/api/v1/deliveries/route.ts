import { NextRequest, NextResponse } from "next/server";
import { withApiAuth, requireScope } from "../_middleware";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// GET /api/v1/deliveries — delivery records (list or single by id)
export async function GET(req: NextRequest) {
  return withApiAuth(req, async (agencyId, scopes, userId) => {
    if (!requireScope(scopes, "deliveries:read")) {
      return NextResponse.json({ error: "Insufficient scope: deliveries:read required" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    // Single delivery detail
    if (id) {
      const delivery = await prisma.deliveryRecord.findFirst({
        where: { id, agencyId },
        select: {
          id: true,
          date: true,
          deliveredQty: true,
          returnedQty: true,
          pendingQty: true,
          cashCollected: true,
          paymentMode: true,
          creditAmount: true,
          status: true,
          notes: true,
          deliveryLat: true,
          deliveryLng: true,
          deliveryAccuracy: true,
          paymentReceiptUrl: true,
          customerCardUrl: true,
          additionalImageUrl: true,
          photosCapturedAt: true,
          createdAt: true,
          customer: {
            select: {
              id: true,
              name: true,
              phone: true,
              address: true,
              customerCode: true,
              areaRoute: true,
            },
          },
          product: { select: { id: true, name: true } },
          deliveredBy: { select: { id: true, name: true } },
        },
      });

      if (!delivery) {
        return NextResponse.json({ error: "Delivery not found" }, { status: 404 });
      }

      return NextResponse.json({ data: delivery });
    }

    // List deliveries
    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "50", 10), 200);
    const dateFrom = searchParams.get("from");
    const dateTo = searchParams.get("to");
    const mineOnly = searchParams.get("mine") === "true";

    const where: Record<string, unknown> = { agencyId };
    if (mineOnly && userId) {
      where.deliveredById = userId;
    }

    if (dateFrom || dateTo) {
      where.date = {
        ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
        ...(dateTo ? { lte: new Date(dateTo) } : {}),
      };
    }

    const [deliveries, total] = await Promise.all([
      prisma.deliveryRecord.findMany({
        where,
        select: {
          id: true,
          date: true,
          deliveredQty: true,
          returnedQty: true,
          pendingQty: true,
          cashCollected: true,
          paymentMode: true,
          creditAmount: true,
          status: true,
          deliveryLat: true,
          deliveryLng: true,
          paymentReceiptUrl: true,
          customerCardUrl: true,
          additionalImageUrl: true,
          createdAt: true,
          customer: {
            select: {
              id: true,
              name: true,
              phone: true,
              address: true,
              customerCode: true,
              areaRoute: true,
            },
          },
          product: { select: { id: true, name: true } },
          deliveredBy: { select: { id: true, name: true } },
        },
        orderBy: { date: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.deliveryRecord.count({ where }),
    ]);

    return NextResponse.json({
      data: deliveries,
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  });
}

// PATCH /api/v1/deliveries — update delivery record (status, GPS, photos, payment)
const money = z.coerce.number().finite().min(0).max(10_000_000);
const count = z.coerce.number().int().min(0).max(10_000);
const httpsUrl = z.string().trim().max(2000).url().refine((u) => u.startsWith("https://"), "Must be an https URL").nullable();

const DeliveryPatchSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    status: z.string().trim().regex(/^[A-Z_]{2,30}$/, "Invalid status").optional(),
    deliveredQty: count.optional(),
    returnedQty: count.optional(),
    pendingQty: count.optional(),
    cashCollected: money.optional(),
    paymentMode: z.enum(["CASH", "CREDIT", "PARTIAL", "ONLINE", "PhonePe", "GPay", "Paytm", "Paybook", "Others"]).optional(),
    creditAmount: money.optional(),
    notes: z.string().max(1000).nullable().optional(),
    deliveryLat: z.coerce.number().min(-90).max(90).optional(),
    deliveryLng: z.coerce.number().min(-180).max(180).optional(),
    deliveryAccuracy: z.coerce.number().min(0).max(100_000).optional(),
    paymentReceiptUrl: httpsUrl.optional(),
    customerCardUrl: httpsUrl.optional(),
    additionalImageUrl: httpsUrl.optional(),
  })
  .strict();

export async function PATCH(req: NextRequest) {
  return withApiAuth(req, async (agencyId, scopes, _userId, caller) => {
    if (!requireScope(scopes, "deliveries:write")) {
      return NextResponse.json({ error: "Insufficient scope: deliveries:write required" }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = DeliveryPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
        { status: 400 }
      );
    }
    const { id, ...fields } = parsed.data;

    // Ownership: delivery boys may only update their own delivery records.
    const existing = await prisma.deliveryRecord.findFirst({
      where: {
        id,
        agencyId,
        ...(caller?.kind === "user" && caller.role === "DELIVERY_BOY" ? { deliveredById: caller.userId } : {}),
      },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Delivery not found" }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) updateData[k] = v;
    }
    if (fields.paymentReceiptUrl || fields.customerCardUrl || fields.additionalImageUrl) {
      updateData.photosCapturedAt = new Date();
    }

    const updated = await prisma.deliveryRecord.update({
      where: { id: existing.id, agencyId },
      data: updateData,
    });

    return NextResponse.json({ data: updated });
  });
}
