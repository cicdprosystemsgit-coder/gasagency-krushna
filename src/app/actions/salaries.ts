"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { syncSalaryToPersonalAccount, removeSalarySync } from "@/lib/server/agency-account-sync";
import { formDataToObject, firstError } from "@/lib/validation/common";
import {
  AdvanceSchema, BonusSchema, RecoverAdvanceSchema, SalaryDrawingSchema, SalaryProfileSchema,
} from "@/lib/validation/salaries";

/** Thrown inside a transaction to roll it back with a user-facing message. */
class SalaryInputError extends Error {}

// ─── Employee Salary Profile ──────────────────────────────────────────────────

export async function setSalaryProfile(formData: FormData) {
  const session = await getAuthorizedSession("salaries", "update", { tab: ["salaries", "Salary Profiles"] });
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = SalaryProfileSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { employeeId, monthlySalary, effectiveFrom, notes } = parsed.data;

  // Verify employee belongs to same agency
  const employee = await prisma.user.findFirst({
    where: { id: employeeId, agencyId: session.agencyId },
    select: { id: true, name: true, role: true },
  });
  if (!employee) return { error: "Employee not found" };

  const profile = await prisma.employeeSalaryProfile.upsert({
    where: { employeeId },
    create: {
      employeeId,
      monthlySalary,
      effectiveFrom,
      notes,
      agencyId: session.agencyId,
    },
    update: {
      monthlySalary,
      effectiveFrom,
      notes,
    },
    include: { employee: { select: { name: true, role: true } } },
  });
  return { profile };
}

export async function getSalaryProfiles() {
  const session = await getAuthorizedSession("salaries", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const profiles = await prisma.employeeSalaryProfile.findMany({
    where: { agencyId: session.agencyId },
    include: { employee: { select: { id: true, name: true, role: true, isActive: true } } },
    orderBy: { employee: { name: "asc" } },
  });
  return { profiles };
}

// ─── Salary / Drawing Payments ────────────────────────────────────────────────

export async function createSalaryDrawing(formData: FormData) {
  const session = await getAuthorizedSession("salaries", "create");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = SalaryDrawingSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { employeeId, amount, type, month, year, advanceRecoveryAmount, remarks } = parsed.data;

  if (!(await assertOwned(session, "user", employeeId))) return { error: "Employee not found" };
  if (advanceRecoveryAmount > amount) return { error: "Advance recovery cannot exceed the payment amount" };

  // Advance recovery + drawing are written atomically. Each advance is reduced
  // with a conditional update on its current balance, so concurrent payments
  // cannot recover the same balance twice.
  const drawing = await prisma.$transaction(async (tx) => {
    if (type === "SALARY" && advanceRecoveryAmount > 0) {
      const pendingAdvances = await tx.salaryAdvance.findMany({
        where: { employeeId, agencyId: session.agencyId, status: { in: ["PENDING", "PARTIAL"] } },
        orderBy: { advanceDate: "asc" },
      });
      const totalPending = pendingAdvances.reduce((s, a) => s + a.balanceAmount, 0);
      if (advanceRecoveryAmount > totalPending + 0.005) {
        throw new SalaryInputError(`Recovery cannot exceed pending advance balance of ₹${totalPending.toFixed(2)}`);
      }

      let remaining = advanceRecoveryAmount;
      for (const adv of pendingAdvances) {
        if (remaining <= 0) break;
        const canRecover = Math.min(remaining, adv.balanceAmount);
        const newBalance = Math.round((adv.balanceAmount - canRecover) * 100) / 100;
        const res = await tx.salaryAdvance.updateMany({
          where: { id: adv.id, balanceAmount: adv.balanceAmount },
          data: {
            recoveredAmount: adv.recoveredAmount + canRecover,
            balanceAmount: newBalance,
            status: newBalance <= 0 ? "RECOVERED" : "PARTIAL",
          },
        });
        if (res.count !== 1) throw new SalaryInputError("Advance balance changed. Please refresh and try again.");
        remaining -= canRecover;
      }
    }

    return tx.salaryDrawing.create({
      data: {
        employeeId,
        type,
        amount,
        month,
        year,
        remarks,
        date: new Date(),
        agencyId: session.agencyId,
      },
      include: { employee: { select: { name: true, role: true } } },
    });
  }).catch((e) => {
    if (e instanceof SalaryInputError) return { error: e.message } as const;
    throw e;
  });
  if ("error" in drawing) return { error: drawing.error };

  // Auto-sync to Agency Account
  await syncSalaryToPersonalAccount(drawing.id);

  return { drawing };
}

export async function getSalaryDrawings(filters?: { employeeId?: string; month?: number; year?: number }) {
  const session = await getAuthorizedSession("salaries", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const where: Record<string, unknown> = { agencyId: session.agencyId };
  if (filters?.employeeId) where.employeeId = filters.employeeId;
  if (filters?.month) where.month = filters.month;
  if (filters?.year) where.year = filters.year;

  const drawings = await prisma.salaryDrawing.findMany({
    where,
    orderBy: { date: "desc" },
    include: { employee: { select: { name: true, role: true } } },
  });
  return { drawings };
}

export async function deleteSalaryDrawing(id: string) {
  const session = await getAuthorizedSession("salaries", "delete");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { success: false };
  
  // Remove sync first before deleting
  await removeSalarySync(id);

  await prisma.salaryDrawing.delete({ where: { id, agencyId: session.agencyId } });
  return { success: true };
}

// ─── Advance / Udhari Management ─────────────────────────────────────────────

export async function createAdvance(formData: FormData) {
  const session = await getAuthorizedSession("salaries", "create", { tab: ["salaries", "Advances / Udhari"] });
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = AdvanceSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { employeeId, amount, advanceDate, reason, notes } = parsed.data;

  if (!(await assertOwned(session, "user", employeeId))) return { error: "Employee not found" };

  const advance = await prisma.$transaction(async (tx) => {
    const created = await tx.salaryAdvance.create({
      data: {
        employeeId,
        amount,
        recoveredAmount: 0,
        balanceAmount: amount,
        advanceDate,
        reason,
        notes,
        status: "PENDING",
        agencyId: session.agencyId,
      },
      include: { employee: { select: { name: true, role: true } } },
    });

    // Also record this as a salary drawing entry of type ADVANCE
    await tx.salaryDrawing.create({
      data: {
        employeeId,
        type: "ADVANCE",
        amount,
        month: advanceDate.getMonth() + 1,
        year: advanceDate.getFullYear(),
        remarks: `Advance: ${reason ?? ""}`,
        date: advanceDate,
        agencyId: session.agencyId,
      },
    });
    return created;
  });

  return { advance };
}

export async function getAdvances(employeeId?: string) {
  const session = await getAuthorizedSession("salaries", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const where: Record<string, unknown> = { agencyId: session.agencyId };
  if (employeeId) where.employeeId = employeeId;

  const advances = await prisma.salaryAdvance.findMany({
    where,
    orderBy: { advanceDate: "desc" },
    include: { employee: { select: { name: true, role: true } } },
  });
  return { advances };
}

export async function recoverAdvance(formData: FormData) {
  const session = await getAuthorizedSession("salaries", "update", { tab: ["salaries", "Advances / Udhari"] });
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = RecoverAdvanceSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { advanceId, recoveryAmount } = parsed.data;

  const advance = await prisma.salaryAdvance.findFirst({
    where: { id: advanceId, agencyId: session.agencyId },
  });
  if (!advance) return { error: "Advance not found" };
  if (advance.status === "RECOVERED") return { error: "Advance already fully recovered" };
  if (recoveryAmount > advance.balanceAmount)
    return { error: `Recovery cannot exceed balance of ₹${advance.balanceAmount.toFixed(2)}` };

  const newRecovered = advance.recoveredAmount + recoveryAmount;
  const newBalance = Math.round((advance.balanceAmount - recoveryAmount) * 100) / 100;
  const newStatus = newBalance <= 0 ? "RECOVERED" : "PARTIAL";

  const updated = await prisma.$transaction(async (tx) => {
    // Conditional on the balance we validated against → two concurrent
    // recoveries cannot both succeed and drive the balance negative.
    const res = await tx.salaryAdvance.updateMany({
      where: { id: advanceId, agencyId: session.agencyId, balanceAmount: advance.balanceAmount },
      data: { recoveredAmount: newRecovered, balanceAmount: newBalance, status: newStatus },
    });
    if (res.count !== 1) return null;

    // Record recovery as a salary drawing entry
    await tx.salaryDrawing.create({
      data: {
        employeeId: advance.employeeId,
        type: "ADVANCE_RECOVERY",
        amount: recoveryAmount,
        month: new Date().getMonth() + 1,
        year: new Date().getFullYear(),
        remarks: `Advance recovery (Advance ID: ${advanceId.slice(-6)})`,
        date: new Date(),
        agencyId: session.agencyId,
      },
    });
    return tx.salaryAdvance.findUnique({
      where: { id: advanceId },
      include: { employee: { select: { name: true, role: true } } },
    });
  });
  if (!updated) return { error: "Advance balance changed. Please refresh and try again." };

  return { advance: updated };
}

export async function deleteAdvance(id: string) {
  const session = await getAuthorizedSession("salaries", "delete", { tab: ["salaries", "Advances / Udhari"] });
  if (!session || !["ADMIN"].includes(session.role) || !session.agencyId)
    return { success: false, error: "Only admin can delete advances" };

  const advance = await prisma.salaryAdvance.findFirst({
    where: { id, agencyId: session.agencyId },
  });
  if (!advance) return { success: false, error: "Not found" };
  if (advance.recoveredAmount > 0)
    return { success: false, error: "Cannot delete a partially or fully recovered advance" };

  // Remove ONLY the drawing entry created together with this advance (same
  // employee, amount and date). The previous filter deleted every ADVANCE
  // drawing of the employee, wiping unrelated ledger history.
  await prisma.$transaction(async (tx) => {
    await tx.salaryAdvance.delete({ where: { id } });
    const drawing = await tx.salaryDrawing.findFirst({
      where: {
        employeeId: advance.employeeId,
        type: "ADVANCE",
        agencyId: session.agencyId,
        amount: advance.amount,
        date: advance.advanceDate,
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (drawing) await tx.salaryDrawing.delete({ where: { id: drawing.id } });
  });
  return { success: true };
}

// ─── Bonus Management ─────────────────────────────────────────────────────────

export async function createBonus(formData: FormData) {
  const session = await getAuthorizedSession("salaries", "create", { tab: ["salaries", "Bonuses"] });
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId)
    return { error: "Unauthorized" };

  const parsed = BonusSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { employeeId, amount, bonusDate, month, year, reason, remarks } = parsed.data;

  if (!(await assertOwned(session, "user", employeeId))) return { error: "Employee not found" };

  const bonus = await prisma.$transaction(async (tx) => {
    const created = await tx.salaryBonus.create({
      data: { employeeId, amount, bonusDate, month, year, reason, remarks, agencyId: session.agencyId },
      include: { employee: { select: { name: true, role: true } } },
    });

    // Also record in salary drawing ledger
    await tx.salaryDrawing.create({
      data: {
        employeeId,
        type: "BONUS",
        amount,
        month,
        year,
        remarks: `Bonus: ${reason ?? ""}`,
        date: bonusDate,
        agencyId: session.agencyId,
      },
    });
    return created;
  });

  return { bonus };
}

export async function getBonuses(employeeId?: string) {
  const session = await getAuthorizedSession("salaries", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const where: Record<string, unknown> = { agencyId: session.agencyId };
  if (employeeId) where.employeeId = employeeId;

  const bonuses = await prisma.salaryBonus.findMany({
    where,
    orderBy: { bonusDate: "desc" },
    include: { employee: { select: { name: true, role: true } } },
  });
  return { bonuses };
}

export async function deleteBonus(id: string) {
  const session = await getAuthorizedSession("salaries", "delete", { tab: ["salaries", "Bonuses"] });
  if (!session || !["ADMIN"].includes(session.role) || !session.agencyId)
    return { success: false };
  await prisma.salaryBonus.delete({ where: { id, agencyId: session.agencyId } });
  return { success: true };
}

// ─── Payroll Summary ──────────────────────────────────────────────────────────

export async function getPayrollSummary(month: number, year: number) {
  const session = await getAuthorizedSession("salaries", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const [drawings, profiles, advances, bonuses, staff] = await Promise.all([
    prisma.salaryDrawing.findMany({
      where: { agencyId: session.agencyId, month, year },
      include: { employee: { select: { id: true, name: true, role: true } } },
    }),
    prisma.employeeSalaryProfile.findMany({
      where: { agencyId: session.agencyId },
      include: { employee: { select: { id: true, name: true, role: true, isActive: true } } },
    }),
    prisma.salaryAdvance.findMany({
      where: { agencyId: session.agencyId, status: { in: ["PENDING", "PARTIAL"] } },
      include: { employee: { select: { id: true, name: true } } },
    }),
    prisma.salaryBonus.findMany({
      where: { agencyId: session.agencyId, month, year },
      include: { employee: { select: { id: true, name: true, role: true } } },
    }),
    prisma.user.findMany({
      where: { agencyId: session.agencyId, isActive: true, role: { not: "ADMIN" } },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return { drawings, profiles, advances, bonuses, staff };
}
