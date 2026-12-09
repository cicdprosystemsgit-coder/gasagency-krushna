"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { syncExpenseToPersonalAccount } from "@/lib/server/agency-account-sync";
import { revalidatePath } from "next/cache";
import { notifyRolesWithLink, notifyUserWithRoleLink } from "@/lib/server/notifications";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { EmployeeExpenseSchema, ExpenseSchema, ReviewActionSchema, reviewNoteText } from "@/lib/validation/expenses";
import { allowedFrom, EMPLOYEE_EXPENSE_FLOW } from "@/lib/server/workflows";
import { deleteFromAdminDrive, isDriveConfigured } from "@/lib/google-drive";

const EXPENSE_INCLUDE = {
  submittedBy: { select: { name: true, email: true, role: true } },
  expenseCategory: { select: { name: true, color: true } },
  manager: { select: { name: true } },
  admin: { select: { name: true } },
} as const;

export async function createExpense(formData: FormData) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["expenses", "create"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

  const parsed = ExpenseSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { description, amount, category } = parsed.data;

  const expense = await prisma.expense.create({
    data: {
      description,
      amount,
      category,
      date: new Date(),
      addedById: session.userId,
      agencyId: session.agencyId,
    },
    include: { addedBy: { select: { name: true } } },
  });

  if (formData.get("syncToAgencyAccount") === "true") {
    await syncExpenseToPersonalAccount(expense.id);
  }

  return { expense };
}

export async function createAsset(formData: FormData) {
  const session = await getAuthorizedSession("expenses", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };

  const name = (formData.get("name") as string)?.trim();
  const registrationDate = formData.get("registrationDate") as string;
  if (!name || !registrationDate) return { error: "Name and registration date required" };

  const lastRenewal = formData.get("lastRenewalDate") as string;
  const nextRenewal = formData.get("nextRenewalDate") as string;

  const asset = await prisma.vehicleAgencyAsset.create({
    data: {
      assetType: (formData.get("assetType") as "VEHICLE" | "AGENCY") || "VEHICLE",
      name,
      registrationDate: new Date(registrationDate),
      lastRenewalDate: lastRenewal ? new Date(lastRenewal) : null,
      nextRenewalDate: nextRenewal ? new Date(nextRenewal) : null,
      price: Number(formData.get("price")) || 0,
      comment: (formData.get("comment") as string) || null,
      agencyId: session.agencyId,
    },
  });
  return { asset };
}

export async function deleteAsset(id: string) {
  const session = await getAuthorizedSession("expenses", "delete");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { success: false };

  await prisma.vehicleAgencyAsset.update({
    where: { id, agencyId: session.agencyId },
    data: { isActive: false },
  });
  return { success: true };
}

// ─── Employee Expense Management Actions ──────────────────────────────────────

export async function submitEmployeeExpense(data: {
  expenseDate: string;
  categoryId?: string;
  categoryLabel: string;
  amount: number;
  receiptUrl?: string;
  receiptPublicId?: string;
  note?: string;
}) {
  const session =
    (await getAuthorizedSession("myExpenses", "create")) ??
    (await getAuthorizedSession("expenses", "create"));
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const parsed = EmployeeExpenseSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;
  if (input.categoryId && !(await assertOwned(session, "expenseCategory", input.categoryId))) {
    return { error: "Expense category not found" };
  }
  // From here on use only validated values.
  data = {
    expenseDate: input.expenseDate.toISOString(),
    categoryId: input.categoryId ?? undefined,
    categoryLabel: input.categoryLabel,
    amount: input.amount,
    receiptUrl: input.receiptUrl ?? undefined,
    receiptPublicId: input.receiptPublicId ?? undefined,
    note: input.note ?? undefined,
  };

  try {
    const expenseDate = input.expenseDate;
    const isAdmin = session.role === "ADMIN";
    const initialStatus = isAdmin ? "APPROVED" : "PENDING";

    const { expense, ledgerExpense } = await prisma.$transaction(async (tx) => {
      const expense = await tx.employeeExpense.create({
        data: {
          agencyId: session.agencyId!,
          submittedById: session.userId,
          expenseDate,
          categoryId: data.categoryId || null,
          categoryLabel: data.categoryLabel.trim(),
          amount: data.amount,
          receiptUrl: data.receiptUrl || null,
          receiptPublicId: data.receiptPublicId || null,
          note: data.note?.trim() || null,
          status: initialStatus,
          ...(isAdmin
            ? {
                adminId: session.userId,
                adminReviewedAt: new Date(),
              }
            : {}),
        },
        include: {
          submittedBy: { select: { name: true, email: true, role: true } },
          expenseCategory: { select: { name: true, color: true } },
        },
      });

      const ledgerExpense = isAdmin
        ? await tx.expense.create({
            data: {
              agencyId: session.agencyId!,
              addedById: session.userId,
              description: data.note?.trim()
                ? `[${data.categoryLabel}] ${data.note.trim()}`
                : data.categoryLabel.trim(),
              amount: data.amount,
              category: data.categoryLabel.trim(),
              categoryId: data.categoryId || null,
              date: expenseDate,
            },
            include: { addedBy: { select: { name: true } } },
          })
        : null;

      return { expense, ledgerExpense };
    });

    revalidatePath("/staff/expenses");
    revalidatePath("/delivery-boy/expenses");
    revalidatePath("/godown-keeper/expenses");
    revalidatePath("/cashier/expenses");
    revalidatePath("/manager/expenses");
    revalidatePath("/admin/expenses");
    revalidatePath("/admin/expense-categories");
    revalidatePath("/admin/approvals");

    if (!isAdmin) {
      await notifyRolesWithLink({
        agencyId: session.agencyId,
        roles: ["ADMIN", "MANAGER"],
        type: "EXPENSE_REQUEST",
        title: "New Expense Claim",
        body: `${expense.submittedBy?.name || session.name || "An employee"} submitted a ₹${data.amount} expense claim (${data.categoryLabel.trim()}).`,
        subPath: "/approvals?tab=expense",
        excludeUserId: session.userId,
      });
    }

    return { expense, ledgerExpense };
  } catch (err: any) {
    console.error("submitEmployeeExpense error:", err);
    return { error: "Failed to submit expense request" };
  }
}

export async function getMyEmployeeExpenses() {
  const session = await getAuthorizedSession("myExpenses", "read");
  if (!session || !session.agencyId) return { expenses: [] };

  const expenses = await prisma.employeeExpense.findMany({
    where: { agencyId: session.agencyId, submittedById: session.userId },
    orderBy: { createdAt: "desc" },
    include: {
      submittedBy: { select: { name: true, email: true, role: true } },
      expenseCategory: { select: { name: true, color: true } },
      manager: { select: { name: true } },
      admin: { select: { name: true } },
    },
    take: 100,
  });

  return { expenses };
}

export async function getAgencyEmployeeExpensesForManager() {
  const session = await getAuthorizedSession("expenses", "read");
  if (!session || !session.agencyId || !["ADMIN", "MANAGER"].includes(session.role)) {
    return { expenses: [] };
  }

  const expenses = await prisma.employeeExpense.findMany({
    where: { agencyId: session.agencyId },
    orderBy: { createdAt: "desc" },
    include: {
      submittedBy: { select: { name: true, email: true, role: true } },
      expenseCategory: { select: { name: true, color: true } },
      manager: { select: { name: true } },
      admin: { select: { name: true } },
    },
    take: 200,
  });

  return { expenses };
}

export async function getAgencyEmployeeExpensesForAdmin() {
  const session = await getAuthorizedSession("expenses", "read");
  if (!session || !session.agencyId || session.role !== "ADMIN") {
    return { expenses: [] };
  }

  const expenses = await prisma.employeeExpense.findMany({
    where: { agencyId: session.agencyId },
    orderBy: { createdAt: "desc" },
    include: {
      submittedBy: { select: { name: true, email: true, role: true } },
      expenseCategory: { select: { name: true, color: true } },
      manager: { select: { name: true } },
      admin: { select: { name: true } },
    },
    take: 200,
  });

  return { expenses };
}

export async function managerReviewEmployeeExpense(
  id: string,
  action: "APPROVE" | "REJECT",
  managerNote?: string
) {
  const session = await getAuthorizedSession("expenses", "update");
  if (!session || !session.agencyId || !["ADMIN", "MANAGER"].includes(session.role)) {
    return { error: "Unauthorized" };
  }

  const act = ReviewActionSchema.safeParse(action);
  const note = reviewNoteText.safeParse(managerNote);
  if (!act.success) return { error: firstError(act.error) };
  if (!note.success) return { error: firstError(note.error) };
  managerNote = note.data ?? undefined;

  const target = await prisma.employeeExpense.findFirst({
    where: { id, agencyId: session.agencyId },
  });

  if (!target) return { error: "Expense record not found" };
  // Segregation of duties: a manager cannot review their own claim (admin can approve it directly).
  if (target.submittedById === session.userId && session.role !== "ADMIN") {
    return { error: "You cannot review your own expense claim" };
  }

  const newStatus = act.data === "APPROVE" ? "MANAGER_APPROVED" : "REJECTED";

  // Conditional transition — only a PENDING claim can be manager-reviewed, and only once.
  const claimed = await prisma.employeeExpense.updateMany({
    where: { id, agencyId: session.agencyId, status: { in: allowedFrom(EMPLOYEE_EXPENSE_FLOW, newStatus) } },
    data: {
      status: newStatus,
      managerId: session.userId,
      managerNote: managerNote || null,
      managerReviewedAt: new Date(),
    },
  });
  if (claimed.count !== 1) return { error: "This expense was already reviewed. Please refresh." };

  const updated = await prisma.employeeExpense.findUniqueOrThrow({
    where: { id },
    include: EXPENSE_INCLUDE,
  });

  revalidatePath("/manager/expenses");
  revalidatePath("/admin/approvals");
  revalidatePath("/staff/expenses");
  revalidatePath("/delivery-boy/expenses");
  revalidatePath("/godown-keeper/expenses");

  const isApproved = action === "APPROVE";
  await notifyUserWithRoleLink({
    agencyId: session.agencyId,
    userId: target.submittedById,
    userRole: updated.submittedBy.role,
    type: isApproved ? "EXPENSE_APPROVED" : "EXPENSE_REJECTED",
    title: isApproved ? "Expense Approved by Manager" : "Expense Rejected by Manager",
    body: isApproved
      ? `Your ₹${target.amount} expense claim (${target.categoryLabel}) was approved by Manager and sent to Admin.`
      : `Your ₹${target.amount} expense claim (${target.categoryLabel}) was rejected by Manager.${managerNote?.trim() ? ` Reason: ${managerNote.trim()}` : ""}`,
    subPath: "/expenses",
  });

  if (isApproved) {
    await notifyRolesWithLink({
      agencyId: session.agencyId,
      roles: ["ADMIN"],
      type: "EXPENSE_REQUEST",
      title: "Expense Ready for Admin Approval",
      body: `Manager ${session.name || ""} approved ${updated.submittedBy.name}'s ₹${target.amount} expense claim (${target.categoryLabel}).`,
      subPath: "/approvals?tab=expense",
      excludeUserId: session.userId,
    });
  }

  return { expense: updated };
}

export async function adminReviewEmployeeExpense(
  id: string,
  action: "APPROVE" | "REJECT",
  adminNote?: string
) {
  const session = await getAuthorizedSession("expenses", "update");
  if (!session || !session.agencyId || session.role !== "ADMIN") {
    return { error: "Unauthorized" };
  }

  const act = ReviewActionSchema.safeParse(action);
  const note = reviewNoteText.safeParse(adminNote);
  if (!act.success) return { error: firstError(act.error) };
  if (!note.success) return { error: firstError(note.error) };
  adminNote = note.data ?? undefined;

  const target = await prisma.employeeExpense.findFirst({
    where: { id, agencyId: session.agencyId },
  });

  if (!target) return { error: "Expense record not found" };

  const newStatus = act.data === "APPROVE" ? "APPROVED" : "REJECTED";

  // Claim + ledger entry in one transaction: approving twice (double-click, two
  // admins) can no longer post the same expense to the main ledger twice.
  const ok = await prisma.$transaction(async (tx) => {
    const claimed = await tx.employeeExpense.updateMany({
      where: { id, agencyId: session.agencyId, status: { in: allowedFrom(EMPLOYEE_EXPENSE_FLOW, newStatus) } },
      data: {
        status: newStatus,
        adminId: session.userId,
        adminNote: adminNote || null,
        adminReviewedAt: new Date(),
      },
    });
    if (claimed.count !== 1) return false;

    if (newStatus === "APPROVED") {
      await tx.expense.create({
        data: {
          agencyId: session.agencyId,
          addedById: target.submittedById,
          description: `[Employee Expense] ${target.categoryLabel}: ${target.note || "No note"}`,
          amount: target.amount,
          category: target.categoryLabel,
          categoryId: target.categoryId,
          date: target.expenseDate,
        },
      });
    }
    return true;
  });
  if (!ok) return { error: "This expense was already reviewed. Please refresh." };

  const updated = await prisma.employeeExpense.findUniqueOrThrow({
    where: { id },
    include: EXPENSE_INCLUDE,
  });

  revalidatePath("/admin/approvals");
  revalidatePath("/admin/expenses");
  revalidatePath("/manager/expenses");
  revalidatePath("/staff/expenses");
  revalidatePath("/delivery-boy/expenses");
  revalidatePath("/godown-keeper/expenses");

  const isApproved = action === "APPROVE";
  await notifyUserWithRoleLink({
    agencyId: session.agencyId,
    userId: target.submittedById,
    userRole: updated.submittedBy.role,
    type: isApproved ? "EXPENSE_APPROVED" : "EXPENSE_REJECTED",
    title: isApproved ? "Expense Claim Approved" : "Expense Claim Rejected",
    body: isApproved
      ? `Your ₹${target.amount} expense claim (${target.categoryLabel}) has been approved by Admin.`
      : `Your ₹${target.amount} expense claim (${target.categoryLabel}) was rejected by Admin.${adminNote?.trim() ? ` Reason: ${adminNote.trim()}` : ""}`,
    subPath: "/expenses",
  });

  return { expense: updated };
}

export async function deleteEmployeeExpense(id: string) {
  const session = await getAuthorizedSession("myExpenses", "create");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const target = await prisma.employeeExpense.findFirst({
    where: { id, agencyId: session.agencyId },
  });

  if (!target) return { error: "Record not found" };

  if (target.submittedById !== session.userId && session.role !== "ADMIN") {
    return { error: "You can only delete your own pending expense records" };
  }

  if (target.status !== "PENDING" && session.role !== "ADMIN") {
    return { error: "Cannot delete an expense that has already been reviewed" };
  }

  // Non-admins: delete only while still PENDING (re-checked atomically).
  const deleted = await prisma.employeeExpense.deleteMany({
    where: { id, agencyId: session.agencyId, ...(session.role === "ADMIN" ? {} : { status: "PENDING" }) },
  });
  if (deleted.count !== 1) return { error: "Cannot delete an expense that has already been reviewed" };

  if (target.receiptPublicId?.startsWith("gdrive:") && isDriveConfigured()) {
    await deleteFromAdminDrive(target.receiptPublicId.slice("gdrive:".length)).catch(() => {});
  }

  revalidatePath("/staff/expenses");
  revalidatePath("/delivery-boy/expenses");
  revalidatePath("/godown-keeper/expenses");
  revalidatePath("/cashier/expenses");
  revalidatePath("/manager/expenses");
  revalidatePath("/admin/approvals");

  return { success: true };
}

