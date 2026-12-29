import { NextRequest, NextResponse } from "next/server";
import { withRouteAuth, toSession } from "@/lib/server/guard";
import { prisma } from "@/lib/prisma";
import { sanitizeNotificationLink } from "@/lib/notification-link";
import {
  getTzDayRange,
  isValidDateKey,
  toTzDateKey,
} from "@/lib/server/dashboard-agency";

export const dynamic = "force-dynamic";


/**
 * GET /api/notifications
 * Returns user's in-app notifications for the requested calendar day (defaults to today).
 */
export const GET = withRouteAuth(async (req: NextRequest, ctx) => {
  const session = toSession(ctx);

  const agency = await prisma.agency.findUnique({
    where: { id: session.agencyId },
    select: { timezone: true },
  });
  const timeZone = agency?.timezone || "Asia/Kolkata";
  const requestedDate = req.nextUrl.searchParams.get("date");
  const todayDateKey = toTzDateKey(new Date(), timeZone);
  const dateKey = isValidDateKey(requestedDate)
    ? requestedDate.trim()
    : todayDateKey;
  const { start, end } = getTzDayRange(dateKey, timeZone);

  const [rawNotifications, unreadCount] = await Promise.all([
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
        createdAt: { gte: start, lte: end },
      },
    }),
  ]);

  const notifications = await Promise.all(
    rawNotifications.map(async (n) => ({
      ...n,
      link: await sanitizeNotificationLink(n.link, session.userId, session.role),
    }))
  );

  return NextResponse.json({
    data: notifications,
    unreadCount,
    dateKey,
    todayDateKey,
  });
}, { allowBearer: true });

/**
 * PATCH /api/notifications
 * Body: { id?: string, all?: boolean }
 * Marks single notification or all as read
 */
export const PATCH = withRouteAuth(async (req: NextRequest, ctx) => {
  const session = toSession(ctx);

  const body = await req.json().catch(() => ({}));
  const { id, all } = body ?? {};

  if (all) {
    await prisma.notification.updateMany({
      where: { agencyId: session.agencyId, userId: session.userId, isRead: false },
      data: { isRead: true },
    });
    return NextResponse.json({ success: true });
  }

  if (id) {
    await prisma.notification.updateMany({
      where: { id, agencyId: session.agencyId, userId: session.userId },
      data: { isRead: true },
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Provide id or all=true" }, { status: 400 });
}, { allowBearer: true, allowWhenLocked: true }); // marking read works in read-only mode

/**
 * POST /api/notifications
 * Body: { pushToken: string }
 * Register an FCM push notification token for the current user's device
 */
export const POST = withRouteAuth(async (req: NextRequest, ctx) => {
  const session = toSession(ctx);

  const body = await req.json().catch(() => ({}));
  const { pushToken } = body ?? {};

  if (!pushToken || typeof pushToken !== "string") {
    return NextResponse.json({ error: "pushToken is required" }, { status: 400 });
  }

  // Upsert FCM token — one token per unique token string per user
  await prisma.userFcmToken.upsert({
    where: { token: pushToken },
    update: {
      userId: session.userId,
      agencyId: session.agencyId,
      updatedAt: new Date(),
    },
    create: {
      token: pushToken,
      userId: session.userId,
      agencyId: session.agencyId,
    },
  });

  // Create a welcome notification on first registration
  const existingCount = await prisma.notification.count({
    where: { agencyId: session.agencyId, userId: session.userId },
  });

  if (existingCount === 0) {
    await prisma.notification.create({
      data: {
        agencyId: session.agencyId,
        userId: session.userId,
        type: "SYSTEM_WELCOME",
        title: "Mobile App Connected",
        body: "Your device is now registered to receive push notifications.",
      },
    });
  }

  return NextResponse.json({ success: true, message: "FCM token registered" });
}, { allowBearer: true, allowWhenLocked: true }); // push registration works in read-only mode

