import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withRouteAuth } from "@/lib/server/guard";
import { notifyRolesWithLink } from "@/lib/server/notifications";
import { id as idSchema } from "@/lib/validation/common";

const ComplaintUpdateSchema = z.object({
  id: idSchema,
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
});

export const POST = withRouteAuth(
  async (req: NextRequest, ctx) => {
    const raw = await req.json().catch(() => ({}));
    const parsed = ComplaintUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }
    const { id, status } = parsed.data;

    const existing = await prisma.customerComplaint.findFirst({
      where: { id, agencyId: ctx.agencyId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Complaint not found or unauthorized" }, { status: 404 });
    }

    const complaint = await prisma.customerComplaint.update({
      where: { id },
      data: {
        status,
        resolvedAt: status === "RESOLVED" ? new Date() : null,
        resolvedById: status === "RESOLVED" ? ctx.userId : null,
      },
      include: {
        customer: { select: { name: true } },
      },
    });

    await notifyRolesWithLink({
      agencyId: ctx.agencyId,
      roles: ["ADMIN", "MANAGER"],
      type: status === "RESOLVED" ? "COMPLAINT_RESOLVED" : "COMPLAINT_RAISED",
      title: `Complaint ${status.replace(/_/g, " ")}`,
      body: `Complaint from ${complaint.customer?.name || "Customer"} was marked ${status.replace(/_/g, " ").toLowerCase()} by ${ctx.name || ctx.role}.`,
      subPath: "/complaints",
      excludeUserId: ctx.userId,
    });

    return NextResponse.json({ complaint });
  },
  { permission: ["complaints", "update"] }
);
