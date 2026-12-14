"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/server/guard";
import { firstError } from "@/lib/validation/common";
import {
  PriorityTaskCreateSchema,
  PriorityTaskUpdateSchema,
  PRIORITY_TASK_STATUSES,
} from "@/lib/validation/priority-tasks";

export interface PriorityTaskDTO {
  id: string;
  title: string;
  description: string | null;
  category: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "COMPLETED";
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdByName: string;
}

function serializeTask(row: {
  id: string;
  title: string;
  description: string | null;
  category: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "COMPLETED";
  dueDate: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: { name: string } | null;
}): PriorityTaskDTO {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdByName: row.createdBy?.name ?? "Admin",
  };
}

function revalidateChecklistPaths() {
  revalidatePath("/admin");
  revalidatePath("/admin/accounts/checklist");
  revalidatePath("/admin/accounts/dashboard");
}

export async function getPriorityTasks(): Promise<{ tasks?: PriorityTaskDTO[]; error?: string }> {
  try {
    const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "read"] });
    if (!auth.ok || !auth.ctx.agencyId) return { error: auth.ok ? "No agency context" : auth.error };

    const rows = await auth.ctx.db.priorityTask.findMany({
      where: { agencyId: auth.ctx.agencyId },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
      include: { createdBy: { select: { name: true } } },
    });

    return { tasks: rows.map(serializeTask) };
  } catch (error) {
    console.error("[getPriorityTasks]", error);
    return { error: "Failed to load checklist tasks" };
  }
}

export async function createPriorityTask(input: {
  title: string;
  description?: string | null;
  category?: string;
  priority?: string;
  dueDate?: string | Date | null;
}): Promise<{ task?: PriorityTaskDTO; error?: string }> {
  try {
    const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "create"] });
    if (!auth.ok || !auth.ctx.agencyId) return { error: auth.ok ? "No agency context" : auth.error };

    const parsed = PriorityTaskCreateSchema.safeParse(input);
    if (!parsed.success) return { error: firstError(parsed.error) };

    const created = await auth.ctx.db.priorityTask.create({
      data: {
        agencyId: auth.ctx.agencyId,
        createdById: auth.ctx.userId,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: "PENDING",
        dueDate: parsed.data.dueDate ?? null,
      },
      include: { createdBy: { select: { name: true } } },
    });

    revalidateChecklistPaths();
    return { task: serializeTask(created) };
  } catch (error) {
    console.error("[createPriorityTask]", error);
    return { error: "Failed to create checklist task" };
  }
}

export async function updatePriorityTask(
  id: string,
  input: {
    title: string;
    description?: string | null;
    category: string;
    priority: string;
    status?: string;
    dueDate?: string | Date | null;
  }
): Promise<{ task?: PriorityTaskDTO; error?: string }> {
  try {
    const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "update"] });
    if (!auth.ok || !auth.ctx.agencyId) return { error: auth.ok ? "No agency context" : auth.error };

    if (!id || id.length > 64) return { error: "Invalid task ID" };
    const parsed = PriorityTaskUpdateSchema.safeParse(input);
    if (!parsed.success) return { error: firstError(parsed.error) };

    const existing = await auth.ctx.db.priorityTask.findFirst({
      where: { id, agencyId: auth.ctx.agencyId },
    });
    if (!existing) return { error: "Task not found" };

    const nextStatus = parsed.data.status ?? existing.status;
    const completedAt =
      nextStatus === "COMPLETED"
        ? existing.completedAt ?? new Date()
        : null;

    const updated = await auth.ctx.db.priorityTask.update({
      where: { id },
      data: {
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: nextStatus,
        dueDate: parsed.data.dueDate ?? null,
        completedAt,
      },
      include: { createdBy: { select: { name: true } } },
    });

    revalidateChecklistPaths();
    return { task: serializeTask(updated) };
  } catch (error) {
    console.error("[updatePriorityTask]", error);
    return { error: "Failed to update checklist task" };
  }
}

export async function togglePriorityTaskStatus(
  id: string,
  targetStatus?: "PENDING" | "COMPLETED"
): Promise<{ task?: PriorityTaskDTO; error?: string }> {
  try {
    const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "update"] });
    if (!auth.ok || !auth.ctx.agencyId) return { error: auth.ok ? "No agency context" : auth.error };

    if (!id || id.length > 64) return { error: "Invalid task ID" };
    if (targetStatus && !PRIORITY_TASK_STATUSES.includes(targetStatus)) {
      return { error: "Invalid task status" };
    }

    const existing = await auth.ctx.db.priorityTask.findFirst({
      where: { id, agencyId: auth.ctx.agencyId },
    });
    if (!existing) return { error: "Task not found" };

    const nextStatus =
      targetStatus ?? (existing.status === "COMPLETED" ? "PENDING" : "COMPLETED");

    const updated = await auth.ctx.db.priorityTask.update({
      where: { id },
      data: {
        status: nextStatus,
        completedAt: nextStatus === "COMPLETED" ? new Date() : null,
      },
      include: { createdBy: { select: { name: true } } },
    });

    revalidateChecklistPaths();
    return { task: serializeTask(updated) };
  } catch (error) {
    console.error("[togglePriorityTaskStatus]", error);
    return { error: "Failed to update task status" };
  }
}

export async function deletePriorityTask(id: string): Promise<{ success?: boolean; error?: string }> {
  try {
    const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "delete"] });
    if (!auth.ok || !auth.ctx.agencyId) return { error: auth.ok ? "No agency context" : auth.error };

    if (!id || id.length > 64) return { error: "Invalid task ID" };

    const existing = await auth.ctx.db.priorityTask.findFirst({
      where: { id, agencyId: auth.ctx.agencyId },
      select: { id: true },
    });
    if (!existing) return { error: "Task not found" };

    await auth.ctx.db.priorityTask.delete({ where: { id } });

    revalidateChecklistPaths();
    return { success: true };
  } catch (error) {
    console.error("[deletePriorityTask]", error);
    return { error: "Failed to delete checklist task" };
  }
}

export async function clearCompletedPriorityTasks(): Promise<{ count?: number; error?: string }> {
  try {
    const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "delete"] });
    if (!auth.ok || !auth.ctx.agencyId) return { error: auth.ok ? "No agency context" : auth.error };

    const deleted = await auth.ctx.db.priorityTask.deleteMany({
      where: { agencyId: auth.ctx.agencyId, status: "COMPLETED" },
    });

    revalidateChecklistPaths();
    return { count: deleted.count };
  } catch (error) {
    console.error("[clearCompletedPriorityTasks]", error);
    return { error: "Failed to clear completed tasks" };
  }
}

