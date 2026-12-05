import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withRouteAuth } from "@/lib/server/guard";
import { notifyLeaveReviewed, notifyUserWithRoleLink } from "@/lib/server/notifications";
import { id as idSchema, optionalText } from "@/lib/validation/common";
import {
  approveSalaryRequestCore,
  managerApproveSalaryRequestCore,
  managerRejectSalaryRequestCore,
  rejectSalaryRequestCore,
} from "@/lib/server/salary-request-ops";

export const dynamic = "force-dynamic";

const ApprovalPostSchema = z.object({
  type: z.enum(["LEAVE", "REGULARIZATION", "SALARY"]),
  id: idSchema,
  action: z.enum(["APPROVE", "REJECT"]),
  note: optionalText(500, "Note"),
});

/**
 * GET /api/approvals
 * Returns pending approvals for reviewers with approvals:read permission.
 */
export const GET = withRouteAuth(
  async (_req, ctx) => {
    const [pendingLeaves, pendingRegularizations, pendingSalaryRequests] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: { agencyId: ctx.agencyId, status: "PENDING" },
        include: {
          employee: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.attendanceRegularization.findMany({
        where: { agencyId: ctx.agencyId, status: "PENDING" },
        include: {
          employee: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.salaryPaymentRequest.findMany({
        where: { agencyId: ctx.agencyId, status: "PENDING" },
        include: {
          employee: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const totalPending =
      pendingLeaves.length + pendingRegularizations.length + pendingSalaryRequests.length;

    return NextResponse.json({
      totalPending,
      leaves: pendingLeaves,
      regularizations: pendingRegularizations,
      salaryRequests: pendingSalaryRequests,
    });
  },
  { allowBearer: true, permission: ["approvals", "read"] }
);

/**
 * POST /api/approvals
 * Body: { type: "LEAVE" | "REGULARIZATION" | "SALARY", id: string, action: "APPROVE" | "REJECT", note?: string }
 */
export const POST = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const raw = await req.json().catch(() => ({}));
    const parsed = ApprovalPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid parameters" },
        { status: 400 }
      );
    }
    const { type, id, action, note } = parsed.data;

    if (type === "LEAVE") {
      const existing = await prisma.leaveRequest.findFirst({
        where: { id, agencyId: ctx.agencyId },
        include: { employee: { select: { id: true, role: true } } },
      });
      if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (existing.status !== "PENDING") {
        return NextResponse.json({ error: "Leave request has already been reviewed" }, { status: 409 });
      }
      if (existing.employeeId === ctx.userId && ctx.role !== "ADMIN") {
        return NextResponse.json({ error: "You cannot review your own leave request" }, { status: 403 });
      }
      if (action === "REJECT" && !note) {
        return NextResponse.json({ error: "Rejection note is required" }, { status: 400 });
      }

      const status = action === "APPROVE" ? "APPROVED" : "REJECTED";
      const claimed = await prisma.leaveRequest.updateMany({
        where: { id, agencyId: ctx.agencyId, status: "PENDING" },
        data: {
          status,
          reviewNote: note,
          reviewedById: ctx.userId,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        return NextResponse.json({ error: "Leave request has already been reviewed" }, { status: 409 });
      }

      const updated = await prisma.leaveRequest.findUnique({ where: { id } });

      await notifyLeaveReviewed({
        agencyId: ctx.agencyId,
        employeeId: existing.employee.id,
        employeeRole: existing.employee.role,
        action: status,
        startDate: existing.startDate,
        totalDays: existing.totalDays,
        reviewNote: note ?? undefined,
        reviewerName: ctx.name,
      });

      return NextResponse.json({ success: true, updated });
    }

    if (type === "REGULARIZATION") {
      const reqRecord = await prisma.attendanceRegularization.findFirst({
        where: { id, agencyId: ctx.agencyId },
        include: { employee: { select: { role: true } } },
      });
      if (!reqRecord) return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (reqRecord.status !== "PENDING") {
        return NextResponse.json({ error: "Request has already been reviewed" }, { status: 409 });
      }
      if (reqRecord.employeeId === ctx.userId && ctx.role !== "ADMIN") {
        return NextResponse.json({ error: "You cannot review your own request" }, { status: 403 });
      }

      const status = action === "APPROVE" ? "APPROVED" : "REJECTED";
      const updated = await prisma.$transaction(async (tx) => {
        const claimed = await tx.attendanceRegularization.updateMany({
          where: { id, agencyId: ctx.agencyId, status: "PENDING" },
          data: {
            status,
            reviewNote: note,
            reviewedById: ctx.userId,
            reviewedAt: new Date(),
          },
        });
        if (claimed.count !== 1) return null;

        if (action === "APPROVE") {
          await tx.attendance.upsert({
            where: {
              agencyId_employeeId_date: {
                agencyId: reqRecord.agencyId,
                employeeId: reqRecord.employeeId,
                date: reqRecord.date,
              },
            },
            update: {
              status: "PRESENT",
              punchIn: reqRecord.requestedPunchIn ?? undefined,
              punchOut: reqRecord.requestedPunchOut ?? undefined,
            },
            create: {
              agencyId: reqRecord.agencyId,
              employeeId: reqRecord.employeeId,
              date: reqRecord.date,
              status: "PRESENT",
              punchIn: reqRecord.requestedPunchIn,
              punchOut: reqRecord.requestedPunchOut,
            },
          });
        }
        return tx.attendanceRegularization.findUnique({ where: { id } });
      });

      if (!updated) {
        return NextResponse.json({ error: "Request has already been reviewed" }, { status: 409 });
      }

      await notifyUserWithRoleLink({
        agencyId: ctx.agencyId,
        userId: reqRecord.employeeId,
        userRole: reqRecord.employee.role,
        type: "ATTENDANCE_REGULARIZATION_STATUS",
        title: `Regularization Request ${status}`,
        body: `Your attendance regularization request for ${reqRecord.date.toISOString().split("T")[0]} has been ${status.toLowerCase()}.${note ? ` Note: ${note}` : ""}`,
        subPath: "/my-attendance",
      });

      return NextResponse.json({ success: true, updated });
    }

    // type === "SALARY" — runs the same atomic two-tier state machine + payouts as salary-requests.ts
    const actor = {
      agencyId: ctx.agencyId,
      userId: ctx.userId,
      name: ctx.name,
      role: ctx.role,
    };

    if (ctx.role === "MANAGER") {
      const res =
        action === "APPROVE"
          ? await managerApproveSalaryRequestCore(actor, id, note ?? undefined)
          : await managerRejectSalaryRequestCore(actor, id, note ?? "");
      if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, updated: res.request });
    }

    if (ctx.role === "ADMIN") {
      const res =
        action === "APPROVE"
          ? await approveSalaryRequestCore(actor, id)
          : await rejectSalaryRequestCore(actor, id, note ?? "");
      if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, updated: res.request });
    }

    return NextResponse.json({ error: "Unauthorized — Manager or Admin required" }, { status: 403 });
  },
  { allowBearer: true, permission: ["approvals", "update"] }
);
