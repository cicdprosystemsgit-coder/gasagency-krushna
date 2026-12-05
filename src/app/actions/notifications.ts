"use server";

// Only user-facing actions live here. Internal helpers (createNotification,
// notifyRolesWithLink, notifyAdmins, ...) are in "@/lib/server/notifications",
// which is server-only and therefore NOT reachable as a public endpoint.

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { sanitizeNotificationLink } from "@/lib/notification-link";

// ── Fetch notifications for current user ────────────────────────────────────
export async function getMyNotifications() {
  const session = await getSession();
  if (!session || !session.agencyId) return { notifications: [], unreadCount: 0 };

  const rawNotifications = await prisma.notification.findMany({
    where: { agencyId: session.agencyId, userId: session.userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  const notifications = await Promise.all(
    rawNotifications.map(async (n) => ({
      ...n,
      link: await sanitizeNotificationLink(n.link, session.userId, session.role),
    }))
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  return { notifications, unreadCount };
}

// ── Mark single notification as read ────────────────────────────────────────
export async function markNotificationRead(id: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };
  if (typeof id !== "string" || !id) return { error: "Invalid notification" };

  await prisma.notification.updateMany({
    where: { id, userId: session.userId },
    data: { isRead: true },
  });

  revalidatePath("/", "layout");
  return { success: true };
}

// ── Mark all as read ─────────────────────────────────────────────────────────
export async function markAllNotificationsRead() {
  const session = await getSession();
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  await prisma.notification.updateMany({
    where: { userId: session.userId, agencyId: session.agencyId, isRead: false },
    data: { isRead: true },
  });

  revalidatePath("/", "layout");
  return { success: true };
}
