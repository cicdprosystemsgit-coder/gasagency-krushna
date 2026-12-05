import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withRouteAuth } from "@/lib/server/guard";
import { notifyRolesWithLink } from "@/lib/server/notifications";
import { businessDate, firstError, money, optionalText } from "@/lib/validation/common";
import {
  accumulateOnlineMode,
  buildPartialModeHintMap,
  mapToSortedBreakdown,
  resolveDeliveryPayment,
} from "@/lib/daily-closing-helpers";

export const dynamic = "force-dynamic";

const DailyClosingPostSchema = z.object({
  date: businessDate.optional(),
  notes: optionalText(1000, "Notes"),
  physicalCashHandover: money.optional(),
});

/**
 * GET /api/daily-closing
 * Query params: ?date=YYYY-MM-DD
 * Returns shift closing metrics for the current user (or agency for managers)
 */
export const GET = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const { searchParams } = new URL(req.url);
    const dateStr = searchParams.get("date") || new Date().toISOString().split("T")[0];

    const start = new Date(dateStr);
    if (Number.isNaN(start.getTime())) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    }
    start.setHours(0, 0, 0, 0);
    const end = new Date(dateStr);
    end.setHours(23, 59, 59, 999);

    const isManagement = ["ADMIN", "MANAGER"].includes(ctx.role);

    const where: Record<string, unknown> = {
      agencyId: ctx.agencyId,
      date: { gte: start, lte: end },
    };

    // If not admin/manager, filter to own deliveries only
    if (!isManagement) {
      where.deliveredById = ctx.userId;
    }

    const [deliveries, submittedSummary] = await Promise.all([
      prisma.deliveryRecord.findMany({
        where,
        include: {
          customer: { select: { name: true, phone: true, type: true } },
          product: { select: { name: true } },
        },
      }),
      prisma.dailySummary.findFirst({
        where: {
          agencyId: ctx.agencyId,
          date: { gte: start, lte: end },
          ...(isManagement ? {} : { submittedById: ctx.userId }),
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const partialHintsGet = await buildPartialModeHintMap(ctx.agencyId, start, end, deliveries);
    let totalDelivered = 0;
    let totalReturned = 0;
    let totalPending = 0;
    let totalPendingAmount = 0;
    let totalCash = 0;
    let totalOnline = 0;
    let totalCredit = 0;
    const onlineMapGet = new Map<string, { count: number; amount: number }>();

    for (const d of deliveries) {
      totalDelivered += d.deliveredQty || 0;
      totalReturned += d.returnedQty || 0;
      totalPending += d.pendingQty || 0;

      const resolved = resolveDeliveryPayment({ ...d, partialModeHint: partialHintsGet.get(d.id) });
      totalCash += resolved.cashVal;
      totalOnline += resolved.onlineVal;
      totalCredit += resolved.creditVal;
      totalPendingAmount += resolved.pendingVal;
      accumulateOnlineMode(onlineMapGet, resolved.onlineMode);
    }

    return NextResponse.json({
      date: dateStr,
      totalDeliveries: deliveries.length,
      totalDelivered,
      totalReturned,
      totalPending,
      totalPendingAmount,
      totalCash,
      totalOnline,
      onlineBreakdown: mapToSortedBreakdown(onlineMapGet),
      totalCredit,
      grandTotalValue: totalCash + totalOnline + totalCredit,
      submittedSummary,
      deliveries: deliveries.slice(0, 50),
    });
  },
  { allowBearer: true, permission: ["dailyClosings", "read"] }
);

/**
 * POST /api/daily-closing
 * Body: { date?: string, notes?: string, physicalCashHandover?: number }
 * Submits shift closing record
 */
export const POST = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const raw = await req.json().catch(() => ({}));
    const parsed = DailyClosingPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
    }
    const { date, notes, physicalCashHandover } = parsed.data;

    const summaryDate = date ?? new Date();
    summaryDate.setHours(0, 0, 0, 0);

    const start = new Date(summaryDate);
    const end = new Date(summaryDate);
    end.setHours(23, 59, 59, 999);

    // Calculate stats at the moment of closing
    const deliveries = await prisma.deliveryRecord.findMany({
      where: {
        agencyId: ctx.agencyId,
        deliveredById: ctx.userId,
        date: { gte: start, lte: end },
      },
      include: {
        customer: { select: { type: true } },
      },
    });

    const partialHintsPost = await buildPartialModeHintMap(ctx.agencyId, start, end, deliveries);
    let totalDelivered = 0;
    let totalReturned = 0;
    let totalPendingAmount = 0;
    let totalCash = 0;
    let totalOnline = 0;
    let totalCredit = 0;
    const onlineMapPost = new Map<string, { count: number; amount: number }>();

    for (const d of deliveries) {
      totalDelivered += d.deliveredQty || 0;
      totalReturned += d.returnedQty || 0;
      const resolved = resolveDeliveryPayment({ ...d, partialModeHint: partialHintsPost.get(d.id) });
      totalCash += resolved.cashVal;
      totalOnline += resolved.onlineVal;
      totalCredit += resolved.creditVal;
      totalPendingAmount += resolved.pendingVal;
      accumulateOnlineMode(onlineMapPost, resolved.onlineMode);
    }

    const summary = await prisma.dailySummary.create({
      data: {
        date: summaryDate,
        submittedById: ctx.userId,
        agencyId: ctx.agencyId,
        status: "PENDING",
        summaryData: {
          deliveriesCount: deliveries.length,
          totalDelivered,
          totalReturned,
          totalCash,
          totalOnline,
          onlineBreakdown: mapToSortedBreakdown(onlineMapPost) as any,
          totalCredit,
          totalPendingAmount,
          physicalCashHandover: physicalCashHandover ?? totalCash,
          notes: notes ?? "",
          submittedAt: new Date().toISOString(),
        },
      },
    });

    const dateStr = summaryDate.toISOString().split("T")[0];
    await notifyRolesWithLink({
      agencyId: ctx.agencyId,
      roles: ["ADMIN", "MANAGER"],
      type: "DAILY_SUMMARY",
      title: "Daily Closing Submitted",
      body: `${ctx.name || "An employee"} submitted daily closing for ${dateStr} (${deliveries.length} deliveries, ₹${totalCash} cash).`,
      subPath: "/approvals?tab=daily",
      excludeUserId: ctx.userId,
    });

    return NextResponse.json({ success: true, summary });
  },
  { allowBearer: true, permission: ["dailyClosings", "create"] }
);

