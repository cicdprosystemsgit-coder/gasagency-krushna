"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { z } from "zod";

const permKey = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_:.-]+$/);
const RoleUpdatesSchema = z
  .array(z.object({ role: permKey, resource: permKey, action: permKey, isAllowed: z.boolean() }).strict())
  .max(5000);
const UserUpdatesSchema = z
  .array(z.object({ userId: z.string().min(1).max(64), resource: permKey, action: permKey, isAllowed: z.boolean() }).strict())
  .max(5000);
import { Role } from "@/generated/prisma";
import { revalidatePath } from "next/cache";

export async function getRolePermissions() {
  try {
    const session = await getAuthorizedSession("accessManagement", "read", { tab: ["security", "rbac"] });
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized" };
    }

    const [overrides, customRoles, userOverrides, staffUsers] = await Promise.all([
      prisma.rolePermission.findMany({
        where: { agencyId: session.agencyId },
      }),
      prisma.customRole.findMany({
        where: { agencyId: session.agencyId },
        select: { id: true, name: true, baseRole: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.userPermission.findMany({
        where: { agencyId: session.agencyId },
      }),
      prisma.user.findMany({
        where: {
          agencyId: session.agencyId,
          isActive: true,
          role: { notIn: [Role.ADMIN, Role.SYSTEM_ADMIN] },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          customRole: true,
          customRoleId: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);

    return { overrides, customRoles, userOverrides, staffUsers };
  } catch (error) {
    console.error("[getRolePermissions] Error:", error);
    return { error: "Failed to fetch permissions" };
  }
}

export async function savePermissionsBatch(
  updates: { role: string; resource: string; action: string; isAllowed: boolean }[],
  userUpdates?: { userId: string; resource: string; action: string; isAllowed: boolean }[]
) {
  try {
    const session = await getAuthorizedSession("accessManagement", "create", { tab: ["security", "rbac"] });
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized" };
    }

    const parsedRoles = RoleUpdatesSchema.safeParse(updates);
    const parsedUsers = UserUpdatesSchema.safeParse(userUpdates ?? []);
    if (!parsedRoles.success || !parsedUsers.success) return { error: "Invalid permission data" };
    updates = parsedRoles.data;
    userUpdates = parsedUsers.data;

    // Per-user overrides may only target users of this agency (also enforced by a DB trigger).
    const userIds = [...new Set(userUpdates.map((u) => u.userId))];
    if (userIds.length > 0) {
      const owned = await prisma.user.count({ where: { id: { in: userIds }, agencyId: session.agencyId } });
      if (owned !== userIds.length) return { error: "Invalid permission data" };
    }

    const ops = [
      ...updates.map((up) =>
        prisma.rolePermission.upsert({
          where: {
            agencyId_role_resource_action: {
              agencyId: session.agencyId!,
              role: up.role,
              resource: up.resource,
              action: up.action,
            },
          },
          update: {
            isAllowed: up.isAllowed,
          },
          create: {
            agencyId: session.agencyId!,
            role: up.role,
            resource: up.resource,
            action: up.action,
            isAllowed: up.isAllowed,
          },
        })
      ),
      ...(userUpdates ?? []).map((uup) =>
        prisma.userPermission.upsert({
          where: {
            agencyId_userId_resource_action: {
              agencyId: session.agencyId!,
              userId: uup.userId,
              resource: uup.resource,
              action: uup.action,
            },
          },
          update: {
            isAllowed: uup.isAllowed,
          },
          create: {
            agencyId: session.agencyId!,
            userId: uup.userId,
            resource: uup.resource,
            action: uup.action,
            isAllowed: uup.isAllowed,
          },
        })
      ),
    ];

    if (ops.length > 0) {
      await prisma.$transaction(ops);
      await writeAuditLog({
        userId: session.userId,
        agencyId: session.agencyId,
        action: AUDIT_ACTIONS.PERMISSIONS_CHANGED,
        entityType: "Permission",
        after: {
          roleChanges: updates.length,
          userChanges: userUpdates.length,
          // Capped so one save cannot write an unbounded audit row.
          role: updates.slice(0, 200),
          user: userUpdates.slice(0, 200),
        },
      });
    }

    revalidatePath("/admin/security");
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("[savePermissionsBatch] Error:", error);
    return { error: "Failed to save permissions" };
  }
}

export async function clearUserPermissionOverrides(userId: string) {
  try {
    const session = await getAuthorizedSession("accessManagement", "update", { tab: ["security", "rbac"] });
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized" };
    }

    const { count } = await prisma.userPermission.deleteMany({
      where: { agencyId: session.agencyId, userId },
    });
    await writeAuditLog({
      userId: session.userId,
      agencyId: session.agencyId,
      action: AUDIT_ACTIONS.PERMISSIONS_CHANGED,
      entityType: "UserPermission",
      entityId: typeof userId === "string" ? userId.slice(0, 64) : undefined,
      after: { clearedOverrides: count },
    });

    revalidatePath("/admin/security");
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("[clearUserPermissionOverrides] Error:", error);
    return { error: "Failed to reset user overrides" };
  }
}
