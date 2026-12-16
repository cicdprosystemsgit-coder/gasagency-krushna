import "server-only";

/**
 * Internal notification helpers.
 *
 * SECURITY: these are NOT server actions. They used to be exported from a
 * "use server" file, which made each one a public POST endpoint that anyone
 * could call to send spoofed notifications / push messages (with arbitrary
 * links) to any user of any agency. Only call them from trusted server code
 * after the caller has been authenticated and authorized.
 */

import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma";
import { getRoleDashboardPrefix } from "@/lib/notification-link";
import { sendPushToTokens } from "@/lib/fcm";

/** Fetch all registered FCM tokens for the given user IDs and dispatch push notifications. */
async function sendPushToUsers(
  userIds: string[],
  title: string,
  body: string,
  data?: Record<string, string>
) {
  if (!userIds.length) return;
  try {
    const records = await prisma.userFcmToken.findMany({
      where: { userId: { in: userIds } },
      select: { token: true },
    });
    if (records.length > 0) {
      await sendPushToTokens({
        tokens: records.map((r) => r.token),
        title,
        body,
        data,
      });
    }
  } catch {
    // Non-critical — never break main notification flow
  }
}

// ── Types ────────────────────────────────────────────────────────────────────
export type NotificationType =
  | "LEAVE_REQUEST"
  | "LEAVE_APPROVED"
  | "LEAVE_REJECTED"
  | "SALARY_REQUEST"
  | "SALARY_APPROVED"
  | "SALARY_REJECTED"
  | "DELIVERY_REQUEST"
  | "DELIVERY_APPROVED"
  | "DELIVERY_REJECTED"
  | "DELIVERY_FULFILLED"
  | "EXPENSE_REQUEST"
  | "EXPENSE_APPROVED"
  | "EXPENSE_REJECTED"
  | "ATTENDANCE_REGULARIZATION"
  | "ATTENDANCE_REGULARIZATION_STATUS"
  | "SECURITY_ALERT"
  | "LOW_STOCK"
  | "VEHICLE_RENEWAL"
  | "DAILY_SUMMARY"
  | "DAILY_SUMMARY_REVIEWED"
  | "GODOWN_DAY_END"
  | "GODOWN_DAY_END_REVIEWED"
  | "CASHIER_READY"
  | "CASHIER_REPORT_SUBMITTED"
  | "CASHIER_REPORT_EDITED"
  | "CASHIER_REPORT_REVIEWED"
  | "COMPLAINT_RAISED"
  | "COMPLAINT_RESOLVED"
  | "PAYMENT_RECEIVED"
  | "SUBSCRIPTION_EXPIRY"
  | "SYSTEM_WELCOME";

/**
 * Guards against cross-tenant notifications: the recipient must belong to
 * the agency the notification is scoped to.
 */
async function userBelongsToAgency(userId: string, agencyId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, agencyId },
    select: { id: true },
  });
  return !!user;
}

export async function createNotification({
  agencyId,
  userId,
  type,
  title,
  body,
  link,
}: {
  agencyId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
}) {
  try {
    if (!(await userBelongsToAgency(userId, agencyId))) return;
    await prisma.notification.create({
      data: { agencyId, userId, type, title, body, link: link ?? null },
    });
    await sendPushToUsers([userId], title, body, { link: link ?? "", type });
  } catch {
    // Silently fail — notifications are non-critical
  }
}

// ── Notify all admins in an agency ──────────────────────────────────────────
export async function notifyAdmins({
  agencyId,
  type,
  title,
  body,
  link,
}: {
  agencyId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
}) {
  const admins = await prisma.user.findMany({
    where: { agencyId, role: { in: ["ADMIN", "MANAGER"] }, isActive: true },
    select: { id: true },
  });

  if (admins.length === 0) return;

  await prisma.notification.createMany({
    data: admins.map((a) => ({
      agencyId,
      userId: a.id,
      type,
      title,
      body,
      link: link ?? null,
    })),
  });

  await sendPushToUsers(
    admins.map((a) => a.id),
    title,
    body,
    { link: link ?? "", type }
  );
}

// ── Notify Admins & Managers when an employee applies for leave ─────────────
export async function notifyLeaveSubmitted({
  agencyId,
  employeeName,
  leaveType,
  startDate,
  totalDays,
}: {
  agencyId: string;
  employeeName: string;
  leaveType: string;
  startDate: Date;
  totalDays: number;
}) {
  try {
    const reviewers = await prisma.user.findMany({
      where: { agencyId, role: { in: ["ADMIN", "MANAGER"] }, isActive: true },
      select: { id: true, role: true },
    });
    if (reviewers.length === 0) return;

    const dateStr = startDate.toISOString().split("T")[0];
    const readableType = leaveType.replace(/_/g, " ").toLowerCase();

    const title = "New Leave Request";
    const body = `${employeeName} applied for ${totalDays} day(s) of ${readableType} starting ${dateStr}.`;

    await prisma.notification.createMany({
      data: reviewers.map((r) => {
        const prefix = getRoleDashboardPrefix(r.role);
        return {
          agencyId,
          userId: r.id,
          type: "LEAVE_REQUEST",
          title,
          body,
          link: prefix ? `${prefix}/approvals?tab=leave` : null,
        };
      }),
    });

    await sendPushToUsers(
      reviewers.map((r) => r.id),
      title,
      body,
      { link: "/admin/approvals?tab=leave", type: "LEAVE_REQUEST" }
    );
  } catch {
    // Non-critical
  }
}

// ── Notify employee when their leave request is approved or rejected ────────
export async function notifyLeaveReviewed({
  agencyId,
  employeeId,
  employeeRole,
  action,
  startDate,
  totalDays,
  reviewNote,
  reviewerName,
}: {
  agencyId: string;
  employeeId: string;
  employeeRole: string;
  action: "APPROVED" | "REJECTED";
  startDate: Date;
  totalDays: number;
  reviewNote?: string | null;
  reviewerName?: string | null;
}) {
  try {
    if (!(await userBelongsToAgency(employeeId, agencyId))) return;
    const prefix = getRoleDashboardPrefix(employeeRole);
    const dateStr = startDate.toISOString().split("T")[0];
    const isApproved = action === "APPROVED";
    const byText = reviewerName ? ` by ${reviewerName}` : "";
    const reasonText =
      !isApproved && reviewNote?.trim() ? ` Reason: ${reviewNote.trim()}` : "";

    const title = isApproved ? "Leave Request Approved" : "Leave Request Rejected";
    const body = `Your ${totalDays} day(s) leave request from ${dateStr} was ${action.toLowerCase()}${byText}.${reasonText}`;
    const link = prefix ? `${prefix}/leave-management` : null;

    await prisma.notification.create({
      data: {
        agencyId,
        userId: employeeId,
        type: isApproved ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
        title,
        body,
        link,
      },
    });

    await sendPushToUsers([employeeId], title, body, {
      link: link ?? "",
      type: isApproved ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
    });
  } catch {
    // Non-critical
  }
}

// ── Notify specific roles with role-prefixed links ───────────────────────────
export async function notifyRolesWithLink({
  agencyId,
  roles,
  type,
  title,
  body,
  subPath,
  excludeUserId,
}: {
  agencyId: string;
  roles: Role[];
  type: NotificationType;
  title: string;
  body: string;
  subPath: string;
  excludeUserId?: string;
}) {
  try {
    const users = await prisma.user.findMany({
      where: {
        agencyId,
        role: { in: roles },
        isActive: true,
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true, role: true },
    });
    if (users.length === 0) return;

    await prisma.notification.createMany({
      data: users.map((u) => {
        const prefix = getRoleDashboardPrefix(u.role);
        return {
          agencyId,
          userId: u.id,
          type,
          title,
          body,
          link: prefix ? `${prefix}${subPath}` : null,
        };
      }),
    });

    await sendPushToUsers(
      users.map((u) => u.id),
      title,
      body,
      { link: subPath, type }
    );
  } catch {
    // Non-critical
  }
}

// ── Notify a single user with a role-prefixed link ───────────────────────────
export async function notifyUserWithRoleLink({
  agencyId,
  userId,
  userRole,
  type,
  title,
  body,
  subPath,
}: {
  agencyId: string;
  userId: string;
  userRole: string;
  type: NotificationType;
  title: string;
  body: string;
  subPath: string;
}) {
  try {
    if (!(await userBelongsToAgency(userId, agencyId))) return;
    const prefix = getRoleDashboardPrefix(userRole);
    const link = prefix ? `${prefix}${subPath}` : null;
    await prisma.notification.create({
      data: {
        agencyId,
        userId,
        type,
        title,
        body,
        link,
      },
    });

    await sendPushToUsers([userId], title, body, { link: link ?? "", type });
  } catch {
    // Non-critical
  }
}
