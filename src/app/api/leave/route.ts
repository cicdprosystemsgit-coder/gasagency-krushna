import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withRouteAuth } from "@/lib/server/guard";
import { notifyLeaveSubmitted } from "@/lib/server/notifications";
import { LeaveApplicationSchema, computeLeaveDays } from "@/lib/validation/leave";
import { firstError, id as idSchema } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

/**
 * GET /api/leave
 * Returns the authenticated employee's own leave requests and balances.
 */
export const GET = withRouteAuth(
  async (_req, ctx) => {
    const [leaves, balances] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: {
          agencyId: ctx.agencyId,
          employeeId: ctx.userId,
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          reviewedBy: { select: { name: true } },
        },
      }),
      prisma.leaveBalance.findMany({
        where: {
          agencyId: ctx.agencyId,
          employeeId: ctx.userId,
        },
      }),
    ]);

    return NextResponse.json({ data: leaves, balances });
  },
  { allowBearer: true, permission: ["leaves", "read"] }
);

/**
 * POST /api/leave
 * Body: { leaveType: LeaveType, startDate: string, endDate: string, isHalfDay?: boolean, reason: string }
 */
export const POST = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const body = await req.json().catch(() => ({}));
    const parsed = LeaveApplicationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
    }
    const { leaveType, startDate, endDate, reason } = parsed.data;
    const days = computeLeaveDays(startDate, endDate, leaveType);
    if (days <= 0) {
      return NextResponse.json({ error: "Invalid leave duration" }, { status: 400 });
    }

    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        agencyId: ctx.agencyId,
        employeeId: ctx.userId,
        status: { in: ["PENDING", "APPROVED"] },
        OR: [{ startDate: { lte: endDate }, endDate: { gte: startDate } }],
      },
    });

    if (overlap) {
      return NextResponse.json(
        { error: "You already have a leave request overlapping these dates" },
        { status: 400 }
      );
    }

    const leave = await prisma.leaveRequest.create({
      data: {
        agencyId: ctx.agencyId,
        employeeId: ctx.userId,
        leaveType,
        startDate,
        endDate,
        totalDays: days,
        reason,
      },
    });

    await notifyLeaveSubmitted({
      agencyId: ctx.agencyId,
      employeeName: ctx.name || "An employee",
      leaveType,
      startDate,
      totalDays: days,
    });

    return NextResponse.json({ success: true, data: leave });
  },
  { allowBearer: true, permission: ["leaves", "create"] }
);

/**
 * DELETE /api/leave?id=<id>
 * Cancel a pending leave request owned by the caller.
 */
export const DELETE = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const { searchParams } = new URL(req.url);
    const parsedId = idSchema.safeParse(searchParams.get("id"));
    if (!parsedId.success) {
      return NextResponse.json({ error: "Valid leave ID is required" }, { status: 400 });
    }

    const deleted = await prisma.leaveRequest.deleteMany({
      where: {
        id: parsedId.data,
        agencyId: ctx.agencyId,
        employeeId: ctx.userId,
        status: "PENDING",
      },
    });

    if (deleted.count === 0) {
      return NextResponse.json({ error: "Pending leave request not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  },
  { allowBearer: true, permission: ["leaves", "create"] }
);
