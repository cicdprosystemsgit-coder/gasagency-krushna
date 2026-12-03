"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Role } from "@/generated/prisma";
import { revalidatePath } from "next/cache";

export async function getRolePermissions() {
  try {
    const session = await getSession();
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
    const session = await getSession();
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized" };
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
    const session = await getSession();
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized" };
    }

    await prisma.userPermission.deleteMany({
      where: { agencyId: session.agencyId, userId },
    });

    revalidatePath("/admin/security");
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("[clearUserPermissionOverrides] Error:", error);
    return { error: "Failed to reset user overrides" };
  }
}
