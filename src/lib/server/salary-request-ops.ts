import "server-only";

import { prisma } from "@/lib/prisma";
import { getRoleDashboardPrefix } from "@/lib/notification-link";
import { firstError } from "@/lib/validation/common";
import { reviewNote as reviewNoteSchema } from "@/lib/validation/salaries";
import { allowedFrom, SALARY_REQUEST_FLOW, TransitionConflict } from "@/lib/server/workflows";

export interface SalaryActor {
  agencyId: string;
  userId: string;
  name: string;
  role: string;
}

const REQUEST_INCLUDE = {
  employee: { select: { name: true, role: true } },
  requestedBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
  managerReviewedBy: { select: { name: true } },
} as const;

export async function managerApproveSalaryRequestCore(
  actor: SalaryActor,
  requestId: string,
  reviewNote?: string
) {
  if (actor.role !== "MANAGER" || !actor.agencyId) {
    return { error: "Only managers can approve requests" };
  }

  const note = reviewNoteSchema.safeParse(reviewNote);
  if (!note.success) return { error: firstError(note.error) };

  const claimed = await prisma.salaryPaymentRequest.updateMany({
    where: {
      id: requestId,
      agencyId: actor.agencyId,
      employeeId: { not: actor.userId },
      status: { in: allowedFrom(SALARY_REQUEST_FLOW, "MANAGER_APPROVED") },
    },
    data: {
      status: "MANAGER_APPROVED",
      managerReviewedById: actor.userId,
      managerReviewNote: note.data || null,
      managerReviewedAt: new Date(),
    },
  });
  if (claimed.count !== 1) return { error: "Request not found or already processed" };

  const updated = await prisma.salaryPaymentRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });

  try {
    const admins = await prisma.user.findMany({
      where: { agencyId: actor.agencyId, role: "ADMIN", isActive: true },
      select: { id: true },
    });
    for (const adm of admins) {
      await prisma.notification.create({
        data: {
          agencyId: actor.agencyId,
          userId: adm.id,
          type: "SALARY_REQUEST",
          title: "Request Approved by Manager",
          body: `Manager ${actor.name} approved ${updated.employee.name}'s request for ${updated.type.toLowerCase()} of ₹${updated.amount}`,
          link: "/admin/approvals?tab=salary",
        },
      });
    }
    await prisma.notification.create({
      data: {
        agencyId: actor.agencyId,
        userId: updated.employeeId,
        type: "SALARY_REQUEST",
        title: "Salary Request Update",
        body: `Your request for ${updated.type.toLowerCase()} of ₹${updated.amount} was approved by Manager and sent to Admin.`,
        link: `${getRoleDashboardPrefix(updated.employee.role) || "/staff"}/my-salary`,
      },
    });
  } catch (err) {
    console.error("Failed to notify:", err);
  }

  return { request: updated };
}

export async function managerRejectSalaryRequestCore(
  actor: SalaryActor,
  requestId: string,
  reviewNote: string
) {
  if (actor.role !== "MANAGER" || !actor.agencyId) {
    return { error: "Only managers can reject requests" };
  }

  const note = reviewNoteSchema.safeParse(reviewNote);
  if (!note.success) return { error: firstError(note.error) };
  reviewNote = note.data;

  const claimed = await prisma.salaryPaymentRequest.updateMany({
    where: {
      id: requestId,
      agencyId: actor.agencyId,
      employeeId: { not: actor.userId },
      status: "PENDING",
    },
    data: {
      status: "REJECTED",
      managerReviewedById: actor.userId,
      managerReviewNote: reviewNote,
      managerReviewedAt: new Date(),
    },
  });
  if (claimed.count !== 1) return { error: "Request not found or already processed" };

  const updated = await prisma.salaryPaymentRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });

  try {
    await prisma.notification.create({
      data: {
        agencyId: actor.agencyId,
        userId: updated.employeeId,
        type: "SALARY_REQUEST",
        title: "Salary Request Rejected",
        body: `Your request for ${updated.type.toLowerCase()} of ₹${updated.amount} was rejected by Manager. Reason: ${reviewNote}`,
        link: `${getRoleDashboardPrefix(updated.employee.role) || "/staff"}/my-salary`,
      },
    });
  } catch (err) {
    console.error("Failed to notify:", err);
  }

  return { request: updated };
}

export async function approveSalaryRequestCore(actor: SalaryActor, requestId: string) {
  if (actor.role !== "ADMIN" || !actor.agencyId) {
    return { error: "Only admin can approve requests" };
  }

  const req = await prisma.salaryPaymentRequest.findFirst({
    where: {
      id: requestId,
      agencyId: actor.agencyId,
      status: { in: ["PENDING", "MANAGER_APPROVED"] },
    },
    include: { requestedBy: { select: { role: true } } },
  });
  if (!req) return { error: "Request not found or already processed" };

  if (req.status === "PENDING" && !["MANAGER", "ADMIN"].includes(req.requestedBy.role)) {
    return { error: "This request must be approved by a Manager first" };
  }

  const data = (req.requestData ?? {}) as Record<string, unknown>;
  const agencyId = actor.agencyId;
  const now = new Date();
  const dateOr = (v: unknown, fallback: Date) => {
    const d = typeof v === "string" ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d : fallback;
  };
  const textOr = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const r2 = (n: number) => Math.round(n * 100) / 100;

  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.salaryPaymentRequest.updateMany({
        where: { id: requestId, agencyId, status: req.status },
        data: { status: "APPROVED", reviewedById: actor.userId },
      });
      if (claimed.count !== 1) throw new TransitionConflict();

      const month = req.month ?? now.getMonth() + 1;
      const year = req.year ?? now.getFullYear();

      if (req.type === "SALARY" || req.type === "DRAWING") {
        const requestedRecovery = Math.max(0, Number(data.advanceRecoveryAmount ?? 0) || 0);

        if (requestedRecovery > 0) {
          const pendingAdvances = await tx.salaryAdvance.findMany({
            where: { employeeId: req.employeeId, agencyId, status: { in: ["PENDING", "PARTIAL"] } },
            orderBy: { advanceDate: "asc" },
          });
          let remaining = requestedRecovery;
          for (const adv of pendingAdvances) {
            if (remaining <= 0) break;
            const canRecover = Math.min(remaining, adv.balanceAmount);
            const newBalance = r2(adv.balanceAmount - canRecover);
            const res = await tx.salaryAdvance.updateMany({
              where: { id: adv.id, balanceAmount: adv.balanceAmount },
              data: {
                recoveredAmount: adv.recoveredAmount + canRecover,
                balanceAmount: newBalance,
                status: newBalance <= 0 ? "RECOVERED" : "PARTIAL",
              },
            });
            if (res.count !== 1) throw new TransitionConflict("Advance balance changed. Please refresh and try again.");
            remaining -= canRecover;
          }

          const recovered = r2(requestedRecovery - Math.max(0, remaining));
          if (recovered > 0) {
            await tx.salaryDrawing.create({
              data: {
                employeeId: req.employeeId,
                type: "ADVANCE_RECOVERY",
                amount: recovered,
                month,
                year,
                remarks: "Advance recovery on salary approval",
                date: now,
                agencyId,
              },
            });
          }
        }

        await tx.salaryDrawing.create({
          data: {
            employeeId: req.employeeId,
            type: req.type,
            amount: req.amount,
            month,
            year,
            remarks: textOr(data.remarks, 500),
            date: now,
            agencyId,
          },
        });
      } else if (req.type === "ADVANCE") {
        const advanceDate = dateOr(data.advanceDate, now);
        await tx.salaryAdvance.create({
          data: {
            employeeId: req.employeeId,
            amount: req.amount,
            recoveredAmount: 0,
            balanceAmount: req.amount,
            advanceDate,
            reason: textOr(data.reason, 300),
            notes: textOr(data.notes, 500),
            status: "PENDING",
            agencyId,
          },
        });
        await tx.salaryDrawing.create({
          data: {
            employeeId: req.employeeId,
            type: "ADVANCE",
            amount: req.amount,
            month: advanceDate.getMonth() + 1,
            year: advanceDate.getFullYear(),
            remarks: `Advance: ${textOr(data.reason, 300) ?? ""}`,
            date: advanceDate,
            agencyId,
          },
        });
      } else if (req.type === "BONUS") {
        const bonusDate = dateOr(data.bonusDate, now);
        await tx.salaryBonus.create({
          data: {
            employeeId: req.employeeId,
            amount: req.amount,
            bonusDate,
            month: req.month ?? bonusDate.getMonth() + 1,
            year: req.year ?? bonusDate.getFullYear(),
            reason: textOr(data.reason, 300),
            remarks: textOr(data.remarks, 500),
            agencyId,
          },
        });
        await tx.salaryDrawing.create({
          data: {
            employeeId: req.employeeId,
            type: "BONUS",
            amount: req.amount,
            month: req.month ?? bonusDate.getMonth() + 1,
            year: req.year ?? bonusDate.getFullYear(),
            remarks: `Bonus: ${textOr(data.reason, 300) ?? ""}`,
            date: bonusDate,
            agencyId,
          },
        });
      } else if (req.type === "ADVANCE_RECOVERY") {
        const advanceId = typeof data.advanceId === "string" ? data.advanceId : "";
        const advance = await tx.salaryAdvance.findFirst({
          where: { id: advanceId, agencyId, employeeId: req.employeeId },
        });
        if (!advance || req.amount > advance.balanceAmount) {
          throw new TransitionConflict("Advance not found, or the recovery exceeds its remaining balance.");
        }
        const newBalance = r2(advance.balanceAmount - req.amount);
        const res = await tx.salaryAdvance.updateMany({
          where: { id: advance.id, balanceAmount: advance.balanceAmount },
          data: {
            recoveredAmount: advance.recoveredAmount + req.amount,
            balanceAmount: newBalance,
            status: newBalance <= 0 ? "RECOVERED" : "PARTIAL",
          },
        });
        if (res.count !== 1) throw new TransitionConflict("Advance balance changed. Please refresh and try again.");
        await tx.salaryDrawing.create({
          data: {
            employeeId: req.employeeId,
            type: "ADVANCE_RECOVERY",
            amount: req.amount,
            month: now.getMonth() + 1,
            year: now.getFullYear(),
            remarks: "Advance recovery (approved)",
            date: now,
            agencyId,
          },
        });
      }
    });
  } catch (e) {
    if (e instanceof TransitionConflict) return { error: e.message };
    throw e;
  }

  const updated = await prisma.salaryPaymentRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });

  try {
    await prisma.notification.create({
      data: {
        agencyId: actor.agencyId,
        userId: req.employeeId,
        type: "SALARY_REQUEST",
        title: "Salary Request Approved",
        body: `Your request for ${req.type.toLowerCase()} of ₹${req.amount} has been approved and processed.`,
        link: `${getRoleDashboardPrefix(updated.employee.role) || "/staff"}/my-salary`,
      },
    });
    if (req.managerReviewedById) {
      await prisma.notification.create({
        data: {
          agencyId: actor.agencyId,
          userId: req.managerReviewedById,
          type: "SALARY_REQUEST",
          title: "Salary Request Approved",
          body: `${updated.employee.name}'s request for ${updated.type.toLowerCase()} of ₹${updated.amount} has been approved and processed.`,
          link: "/manager/approvals?tab=salary",
        },
      });
    }
  } catch (err) {
    console.error("Failed to notify:", err);
  }

  return { request: updated };
}

export async function rejectSalaryRequestCore(
  actor: SalaryActor,
  requestId: string,
  reviewNote: string
) {
  if (actor.role !== "ADMIN" || !actor.agencyId) {
    return { error: "Only admin can reject requests" };
  }

  const note = reviewNoteSchema.safeParse(reviewNote);
  if (!note.success) return { error: firstError(note.error) };
  reviewNote = note.data;

  const claimed = await prisma.salaryPaymentRequest.updateMany({
    where: {
      id: requestId,
      agencyId: actor.agencyId,
      status: { in: allowedFrom(SALARY_REQUEST_FLOW, "REJECTED") },
    },
    data: { status: "REJECTED", reviewedById: actor.userId, reviewNote },
  });
  if (claimed.count !== 1) return { error: "Request not found or already processed" };

  const updated = await prisma.salaryPaymentRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });

  try {
    await prisma.notification.create({
      data: {
        agencyId: actor.agencyId,
        userId: updated.employeeId,
        type: "SALARY_REQUEST",
        title: "Salary Request Rejected",
        body: `Your request for ${updated.type.toLowerCase()} of ₹${updated.amount} was rejected by Admin. Reason: ${reviewNote}`,
        link: `${getRoleDashboardPrefix(updated.employee.role) || "/staff"}/my-salary`,
      },
    });
    if (updated.managerReviewedById) {
      await prisma.notification.create({
        data: {
          agencyId: actor.agencyId,
          userId: updated.managerReviewedById,
          type: "SALARY_REQUEST",
          title: "Salary Request Rejected",
          body: `${updated.employee.name}'s request for ${updated.type.toLowerCase()} of ₹${updated.amount} was rejected by Admin. Reason: ${reviewNote}`,
          link: "/manager/approvals?tab=salary",
        },
      });
    }
  } catch (err) {
    console.error("Failed to notify:", err);
  }

  return { request: updated };
}

