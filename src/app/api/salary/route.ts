import { NextRequest, NextResponse } from "next/server";
import { withRouteAuth } from "@/lib/server/guard";
import { fetchMySalaryData } from "@/lib/fetchMySalaryData";

export const dynamic = "force-dynamic";


/**
 * GET /api/salary
 * Returns employee's salary profile, drawings, advances, bonuses, and payment requests
 */
export const GET = withRouteAuth(async (_req: NextRequest, ctx) => {
  try {
    const data = await fetchMySalaryData(ctx.userId, ctx.agencyId);
    return NextResponse.json({ data });
  } catch (err) {
    console.error("[api/salary]", err);
    return NextResponse.json({ error: "Failed to load salary data" }, { status: 500 });
  }
}, { allowBearer: true });
