"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { LeaveStatus } from "@/generated/prisma";
import { firstError, id as idSchema } from "@/lib/validation/common";
import { LeaveApplicationSchema, LeaveIdsSchema, LeaveReviewSchema, computeLeaveDays } from "@/lib/validation/leave";
import { notifyLeaveSubmitted, notifyLeaveReviewed } from "@/lib/server/notifications";

export async function applyForLeave(data: {
  leaveType: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
}) {
  const session = await getAuthorizedSession("leaves", "create");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const parsed = LeaveApplicationSchema.safeParse(data);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { leaveType, startDate: start, endDate: end, reason } = parsed.data;
  // Duration is recomputed on the server; the client-sent totalDays is ignored.
  const totalDays = computeLeaveDays(start, end, leaveType);
  if (totalDays <= 0) return { error: "Invalid leave duration" };

  // Check for overlapping pending/approved leave
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId: session.userId,
      agencyId: session.agencyId,
      status: { in: ["PENDING", "APPROVED"] },
      OR: [
        { startDate: { lte: end }, endDate: { gte: start } },
      ],
    },
  });
  if (overlap) return { error: "You already have a leave request overlapping these dates" };

  const leave = await prisma.leaveRequest.create({
    data: {
      employeeId: session.userId,
      leaveType,
      startDate: start,
      endDate: end,
      totalDays,
      reason,
      agencyId: session.agencyId,
    },
    include: {
      reviewedBy: { select: { name: true } },
    },
  });

  await notifyLeaveSubmitted({
    agencyId: session.agencyId,
    employeeName: session.name || "An employee",
    leaveType,
    startDate: start,
    totalDays,
  });

  revalidatePath("/admin/leave-management");
  revalidatePath("/manager/leave-management");
  return { leave };
}

export async function cancelLeave(id: string) {
  const session = await getAuthorizedSession("leaves", "create");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const leave = await prisma.leaveRequest.findFirst({
    where: { id, employeeId: session.userId, agencyId: session.agencyId, status: "PENDING" },
  });
  if (!leave) return { error: "Leave not found or cannot be cancelled" };

  // Conditional delete: only while still PENDING (a concurrent approval wins).
  const removed = await prisma.leaveRequest.deleteMany({
    where: { id, employeeId: session.userId, agencyId: session.agencyId, status: "PENDING" },
  });
  if (removed.count !== 1) return { error: "Leave not found or cannot be cancelled" };

  revalidatePath("/admin/leave-management");
  revalidatePath("/manager/leave-management");
  return { success: true };
}

export async function reviewLeave(
  id: string,
  action: "APPROVED" | "REJECTED",
  note?: string
) {
  const session = await getAuthorizedSession("leaves", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  const review = LeaveReviewSchema.safeParse({ action, note });
  if (!review.success) return { error: firstError(review.error) };
  const idParsed = idSchema.safeParse(id);
  if (!idParsed.success) return { error: "Leave request not found" };

  // Only PENDING requests can be reviewed, and nobody reviews their own leave
  // (except the agency ADMIN, who has no higher reviewer).
  const claimed = await prisma.leaveRequest.updateMany({
    where: {
      id,
      agencyId: session.agencyId,
      status: "PENDING",
      ...(session.role === "ADMIN" ? {} : { employeeId: { not: session.userId } }),
    },
    data: {
      status: review.data.action as LeaveStatus,
      reviewNote: review.data.note || null,
      reviewedById: session.userId,
      reviewedAt: new Date(),
    },
  });
  if (claimed.count !== 1) {
    return { error: "This leave request was already reviewed, or you cannot review it." };
  }
  note = review.data.note || undefined;

  const leave = await prisma.leaveRequest.findUniqueOrThrow({
    where: { id },
    include: {
      employee: { select: { id: true, name: true, role: true } },
      reviewedBy: { select: { name: true } },
    },
  });

  await notifyLeaveReviewed({
    agencyId: session.agencyId,
    employeeId: leave.employee.id,
    employeeRole: leave.employee.role,
    action,
    startDate: leave.startDate,
    totalDays: leave.totalDays,
    reviewNote: note,
    reviewerName: leave.reviewedBy?.name ?? session.name,
  });

  revalidatePath("/admin/leave-management");
  revalidatePath("/manager/leave-management");
  return { leave };
}

export async function bulkReviewLeaves(
  ids: string[],
  action: "APPROVED" | "REJECTED",
  note?: string
) {
  // Reviewing is an update (was checked against "create").
  const session = await getAuthorizedSession("leaves", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  const review = LeaveReviewSchema.safeParse({ action, note });
  if (!review.success) return { error: firstError(review.error) };
  const idsParsed = LeaveIdsSchema.safeParse(ids);
  if (!idsParsed.success) return { error: firstError(idsParsed.error) };
  action = review.data.action;
  note = review.data.note || undefined;

  const where = {
    id: { in: idsParsed.data },
    agencyId: session.agencyId,
    status: "PENDING" as const,
    ...(session.role === "ADMIN" ? {} : { employeeId: { not: session.userId } }),
  };

  // Claim and read back in one transaction so notifications match exactly the
  // rows this call reviewed.
  const pendingLeaves = await prisma.$transaction(async (tx) => {
    const rows = await tx.leaveRequest.findMany({
      where,
      select: {
        id: true,
        startDate: true,
        totalDays: true,
        employee: { select: { id: true, role: true } },
      },
    });
    if (rows.length === 0) return rows;
    await tx.leaveRequest.updateMany({
      where: { ...where, id: { in: rows.map((r) => r.id) } },
      data: {
        status: action as LeaveStatus,
        reviewNote: note ?? null,
        reviewedById: session.userId,
        reviewedAt: new Date(),
      },
    });
    return rows;
  });

  await Promise.all(
    pendingLeaves.map((l) =>
      notifyLeaveReviewed({
        agencyId: session.agencyId!,
        employeeId: l.employee.id,
        employeeRole: l.employee.role,
        action,
        startDate: l.startDate,
        totalDays: l.totalDays,
        reviewNote: note,
        reviewerName: session.name,
      })
    )
  );

  revalidatePath("/admin/leave-management");
  revalidatePath("/manager/leave-management");
  return { success: true, count: pendingLeaves.length };
}
