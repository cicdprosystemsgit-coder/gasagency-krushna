"use server";

// Only user-facing actions live here. Internal helpers (createNotification,
// notifyRolesWithLink, notifyAdmins, ...) are in "@/lib/server/notifications",
// which is server-only and therefore NOT reachable as a public endpoint.

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { sanitizeNotificationLink } from "@/lib/notification-link";
import {
  getTzDayRange,
  isValidDateKey,
  toTzDateKey,
} from "@/lib/server/dashboard-agency";

async function getAgencyTimezone(agencyId: string): Promise<string> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { timezone: true },
  });
  return agency?.timezone || "Asia/Kolkata";
}

// ── Fetch notifications for current user (scoped to a single calendar day, default today) ──
export async function getMyNotifications(dateStr?: string) {
  const session = await getSession();
  if (!session || !session.agencyId) {
    return {
      notifications: [],
      unreadCount: 0,
      todayUnreadCount: 0,
      dateKey: "",
      todayDateKey: "",
    };
  }

  const timeZone = await getAgencyTimezone(session.agencyId);
  const todayDateKey = toTzDateKey(new Date(), timeZone);
  const dateKey = isValidDateKey(dateStr) ? dateStr.trim() : todayDateKey;
  const { start, end } = getTzDayRange(dateKey, timeZone);
  const todayRange =
    dateKey === todayDateKey
      ? { start, end }
      : getTzDayRange(todayDateKey, timeZone);

  const [rawNotifications, todayUnreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: {
        agencyId: session.agencyId,
        userId: session.userId,
        createdAt: { gte: start, lte: end },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.notification.count({
      where: {
        agencyId: session.agencyId,
        userId: session.userId,
        isRead: false,
        createdAt: { gte: todayRange.start, lte: todayRange.end },
      },
    }),
  ]);

  const notifications = await Promise.all(
    rawNotifications.map(async (n) => ({
      ...n,
      link: await sanitizeNotificationLink(n.link, session.userId, session.role),
    }))
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  return {
    notifications,
    unreadCount,
    todayUnreadCount,
    dateKey,
    todayDateKey,
  };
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

// ── Mark all as read (optionally scoped to a calendar day) ──────────────────
export async function markAllNotificationsRead(dateStr?: string) {
  const session = await getSession();
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  const timeZone = await getAgencyTimezone(session.agencyId);
  const targetKey = isValidDateKey(dateStr) ? dateStr.trim() : null;
  const range = targetKey ? getTzDayRange(targetKey, timeZone) : null;

  await prisma.notification.updateMany({
    where: {
      userId: session.userId,
      agencyId: session.agencyId,
      isRead: false,
      ...(range ? { createdAt: { gte: range.start, lte: range.end } } : {}),
    },
    data: { isRead: true },
  });

  revalidatePath("/", "layout");
  return { success: true };
}
