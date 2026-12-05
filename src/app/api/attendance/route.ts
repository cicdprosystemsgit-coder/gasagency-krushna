import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withRouteAuth } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

const AttendancePostSchema = z.object({
  action: z.enum(["punch_in", "punch_out"]),
  lat: z.number().finite().min(-90).max(90).optional().nullable(),
  lng: z.number().finite().min(-180).max(180).optional().nullable(),
});

/**
 * GET /api/attendance
 * Returns today's attendance record and past 14 days history for the current employee.
 */
export const GET = withRouteAuth(
  async (_req, ctx) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const fourteenDaysAgo = new Date(today);
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

    const [todayRecord, history] = await Promise.all([
      prisma.attendance.findFirst({
        where: {
          agencyId: ctx.agencyId,
          employeeId: ctx.userId,
          date: today,
        },
      }),
      prisma.attendance.findMany({
        where: {
          agencyId: ctx.agencyId,
          employeeId: ctx.userId,
          date: { gte: fourteenDaysAgo },
        },
        orderBy: { date: "desc" },
      }),
    ]);

    return NextResponse.json({
      today: todayRecord,
      history,
    });
  },
  { allowBearer: true, permission: ["myAttendance", "read"] }
);

/**
 * POST /api/attendance
 * Body: { action: "punch_in" | "punch_out", lat?: number, lng?: number }
 */
export const POST = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const body = await req.json().catch(() => ({}));
    const parsed = AttendancePostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid attendance input" },
        { status: 400 }
      );
    }
    const { action, lat, lng } = parsed.data;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const existing = await prisma.attendance.findFirst({
      where: {
        agencyId: ctx.agencyId,
        employeeId: ctx.userId,
        date: today,
      },
    });

    if (action === "punch_in") {
      if (existing?.punchIn) {
        return NextResponse.json({ error: "Already punched in today" }, { status: 400 });
      }

      const now = new Date();
      const attendance = existing
        ? await prisma.attendance.update({
            where: { id: existing.id },
            data: {
              punchIn: now,
              status: "PRESENT",
              punchInLat: lat ?? null,
              punchInLng: lng ?? null,
            },
          })
        : await prisma.attendance.create({
            data: {
              agencyId: ctx.agencyId,
              employeeId: ctx.userId,
              date: today,
              punchIn: now,
              status: "PRESENT",
              punchInLat: lat ?? null,
              punchInLng: lng ?? null,
            },
          });

      return NextResponse.json({ success: true, attendance });
    }

    if (!existing?.punchIn) {
      return NextResponse.json({ error: "Must punch in before punching out" }, { status: 400 });
    }
    if (existing.punchOut) {
      return NextResponse.json({ error: "Already punched out today" }, { status: 400 });
    }

    const attendance = await prisma.attendance.update({
      where: { id: existing.id },
      data: {
        punchOut: new Date(),
        punchOutLat: lat ?? null,
        punchOutLng: lng ?? null,
      },
    });

    return NextResponse.json({ success: true, attendance });
  },
  { allowBearer: true, permission: ["myAttendance", "create"] }
);
