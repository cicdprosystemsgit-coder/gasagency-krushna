import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { withRouteAuth } from "@/lib/server/guard";

export const GET = withRouteAuth(
  async () => {
    const count = await prisma.demoRequest.count({ where: { status: "NEW" } });
    return NextResponse.json({ count });
  },
  { roles: ["SYSTEM_ADMIN"], allowSystemAdmin: true },
);
