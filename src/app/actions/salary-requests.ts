"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { SalaryRequestSchema, SELF_REQUEST_TYPES } from "@/lib/validation/salaries";
import {
  approveSalaryRequestCore,
  managerApproveSalaryRequestCore,
  managerRejectSalaryRequestCore,
  rejectSalaryRequestCore,
} from "@/lib/server/salary-request-ops";

const REQUEST_INCLUDE = {
  employee: { select: { name: true, role: true } },
  requestedBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
  managerReviewedBy: { select: { name: true } },
} as const;

// ─── Create a payment request ────────────────

export async function createSalaryRequest(formData: FormData) {
  const session = await getAuthorizedSession("salaries", "create");
  if (!session || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = SalaryRequestSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;
  const { type, employeeId, amount } = input;

  // RBAC checks
  const isManagerOrAdmin = ["MANAGER", "ADMIN"].includes(session.role);
  if (!isManagerOrAdmin) {
    // Regular employees can only request for themselves
    if (employeeId !== session.userId) {
      return { error: "You can only submit requests for yourself" };
    }
    // Regular employees can only request ADVANCE or BONUS
    if (!(SELF_REQUEST_TYPES as readonly string[]).includes(type)) {
      return { error: "You can only request Advance or Bonus" };
    }
  }

  // Verify employee belongs to same agency
  const employee = await prisma.user.findFirst({
    where: { id: employeeId, agencyId: session.agencyId },
    select: { id: true, name: true },
  });
  if (!employee) return { error: "Employee not found" };

  // An advance-recovery request must reference one of THIS employee's open advances.
  if (type === "ADVANCE_RECOVERY") {
    const adv = input.advanceId
      ? await prisma.salaryAdvance.findFirst({
          where: { id: input.advanceId, employeeId, agencyId: session.agencyId, status: { in: ["PENDING", "PARTIAL"] } },
          select: { balanceAmount: true },
        })
      : null;
    if (!adv) return { error: "Advance not found for this employee" };
    if (amount > adv.balanceAmount) return { error: `Recovery cannot exceed balance of ₹${adv.balanceAmount.toFixed(2)}` };
  }
  if (input.advanceRecoveryAmount && input.advanceRecoveryAmount > amount) {
    return { error: "Advance recovery cannot exceed the payment amount" };
  }

  // requestData is replayed on approval → store ONLY validated, known fields
  // (previously every submitted form field was copied in verbatim).
  const requestData: Record<string, string | number> = {};
  for (const key of ["remarks", "reason", "notes", "advanceId", "advanceRecoveryAmount"] as const) {
    const v = input[key];
    if (v !== undefined && v !== null) requestData[key] = v;
  }
  if (input.advanceDate) requestData.advanceDate = input.advanceDate.toISOString();
  if (input.bonusDate) requestData.bonusDate = input.bonusDate.toISOString();

  const month = input.month ?? null;
  const year = input.year ?? null;

  const request = await prisma.salaryPaymentRequest.create({
    data: {
      type,
      employeeId,
      amount,
      month,
      year,
      requestData,
      remarks: input.remarks,
      status: "PENDING",
      requestedById: session.userId,
      agencyId: session.agencyId,
    },
    include: {
      employee: { select: { name: true, role: true } },
      requestedBy: { select: { name: true } },
    },
  });

  // Create notifications for managers / admin
  try {
    if (!isManagerOrAdmin) {
      // Notify managers
      const managers = await prisma.user.findMany({
        where: { agencyId: session.agencyId, role: "MANAGER", isActive: true },
        select: { id: true },
      });
      for (const mgr of managers) {
        await prisma.notification.create({
          data: {
            agencyId: session.agencyId,
            userId: mgr.id,
            type: "SALARY_REQUEST",
            title: "New Salary Request",
            body: `${employee.name} requested a ${type.toLowerCase()} of ₹${amount}`,
            link: "/manager/approvals?tab=salary",
          },
        });
      }
    } else {
      // Manager/Admin requested for someone, notify admin
      const admins = await prisma.user.findMany({
        where: { agencyId: session.agencyId, role: "ADMIN", isActive: true },
        select: { id: true },
      });
      for (const adm of admins) {
        await prisma.notification.create({
          data: {
            agencyId: session.agencyId,
            userId: adm.id,
            type: "SALARY_REQUEST",
            title: "New Salary Request",
            body: `${session.name} requested a ${type.toLowerCase()} of ₹${amount} for ${employee.name}`,
            link: "/admin/approvals?tab=salary",
          },
        });
      }
    }
  } catch (err) {
    console.error("Failed to create notification:", err);
  }

  return { request };
}

// ─── Manager: Approve a request (moves to MANAGER_APPROVED) ──────────────────

export async function managerApproveSalaryRequest(requestId: string, reviewNote?: string) {
  const session = await getAuthorizedSession("salaries", "update");
  if (!session || session.role !== "MANAGER" || !session.agencyId)
    return { error: "Only managers can approve requests" };
  return managerApproveSalaryRequestCore(
    { agencyId: session.agencyId, userId: session.userId, name: session.name, role: session.role },
    requestId,
    reviewNote
  );
}

// ─── Manager: Reject a request ────────────────────────────────────────────────

export async function managerRejectSalaryRequest(requestId: string, reviewNote: string) {
  const session = await getAuthorizedSession("salaries", "update");
  if (!session || session.role !== "MANAGER" || !session.agencyId)
    return { error: "Only managers can reject requests" };
  return managerRejectSalaryRequestCore(
    { agencyId: session.agencyId, userId: session.userId, name: session.name, role: session.role },
    requestId,
    reviewNote
  );
}

// ─── Admin: Approve a request → creates actual records ────────────────────────

export async function approveSalaryRequest(requestId: string) {
  const session = await getAuthorizedSession("salaries", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId)
    return { error: "Only admin can approve requests" };
  return approveSalaryRequestCore(
    { agencyId: session.agencyId, userId: session.userId, name: session.name, role: session.role },
    requestId
  );
}

// ─── Admin: Reject a request ──────────────────────────────────────────────────

export async function rejectSalaryRequest(requestId: string, reviewNote: string) {
  const session = await getAuthorizedSession("salaries", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId)
    return { error: "Only admin can reject requests" };
  return rejectSalaryRequestCore(
    { agencyId: session.agencyId, userId: session.userId, name: session.name, role: session.role },
    requestId,
    reviewNote
  );
}

// ─── Get salary requests ──────────────────────────────────────────────────────

export async function getSalaryRequests() {
  const session = await getAuthorizedSession("salaries", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const where: Record<string, unknown> = { agencyId: session.agencyId };
  // Regular employees see only their own requests
  if (!["ADMIN", "MANAGER"].includes(session.role)) {
    where.employeeId = session.userId;
  }

  const requests = await prisma.salaryPaymentRequest.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      employee: { select: { name: true, role: true } },
      requestedBy: { select: { name: true, role: true } },
      reviewedBy: { select: { name: true } },
      managerReviewedBy: { select: { name: true } },
    },
  });

  return { requests };
}
