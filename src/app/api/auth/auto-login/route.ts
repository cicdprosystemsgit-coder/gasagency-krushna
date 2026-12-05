import { NextRequest, NextResponse } from "next/server";
import { getSession, rollSessionForNext6Hours, getRoleDashboard, shouldRollSession } from "@/lib/auth";
import { authorizeFromSession } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/auto-login
 *
 * Confirms an active session (cookie-authenticated), validates against the
 * httpOnly `last_active_email` cookie on the server (V44), rolls cookies only
 * when the access token is past half-life, and never exposes tokens in JSON (V30).
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  const auth = await authorizeFromSession(session, { allowSystemAdmin: true });
  if (!session || !auth.ok) {
    return NextResponse.json({
      canAutoLogin: false,
      directLogin: false,
      reason: "no_active_session_within_6h",
    });
  }

  // Server reads the httpOnly last_active_email cookie (never from query params)
  const cookieEmail = req.cookies.get("last_active_email")?.value?.toLowerCase().trim();
  if (cookieEmail && auth.ctx.email.toLowerCase() !== cookieEmail) {
    return NextResponse.json({
      canAutoLogin: false,
      directLogin: false,
      reason: "email_mismatch",
    });
  }

  // Roll only past half of the access token's own lifetime (V29 / M2)
  if (shouldRollSession(session)) {
    await rollSessionForNext6Hours(auth.ctx.userId, {
      currentRefreshToken: req.cookies.get("rt")?.value,
    });
  }

  const dashboard = getRoleDashboard(auth.ctx.role);

  return NextResponse.json({
    canAutoLogin: true,
    directLogin: true,
    email: auth.ctx.email,
    name: auth.ctx.name,
    role: auth.ctx.role,
    dashboard,
    expiresInSeconds: 6 * 60 * 60,
  });
}
