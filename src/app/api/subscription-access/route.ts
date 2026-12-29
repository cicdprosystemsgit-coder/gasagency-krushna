import { NextResponse } from "next/server";
import { withRouteAuth } from "@/lib/server/guard";
import { getAgencyAccess } from "@/lib/server/subscription-lock";

export const dynamic = "force-dynamic";

/**
 * GET /api/subscription-access
 * The caller's agency read-only lock state (docs/SUBSCRIPTION_LOCK_PLAN.md §5). Polled by the
 * dashboard every 2 minutes and on window focus, so an unlock or a payment shows up at once.
 */
export const GET = withRouteAuth(
  async (_req, ctx) => {
    const access = ctx.agencyId ? await getAgencyAccess(ctx.agencyId) : null;
    return NextResponse.json(
      { access },
      { headers: { "Cache-Control": "no-store, max-age=0, must-revalidate" } }
    );
  },
  { allowBearer: true }
);
