import { NextRequest, NextResponse } from "next/server";
import {
  verifyRefreshToken,
  validateAndRotateRefreshToken,
  createTokenPair,
  storeRefreshToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/server/crypto-utils";
import { getRequestOrigin, safeRedirectPath } from "@/lib/redirect-utils";

const IS_PROD = process.env.NODE_ENV === "production";

/**
 * GET /api/auth/silent-refresh?next=<encoded-path>
 *
 * Called by proxy.ts when the AT JWT has expired but the AT cookie was still
 * present (meaning the user was active within the last 6 hours).
 * Validates the RT, rotates it, issues a fresh AT+RT pair, sets cookies,
 * and redirects the user back to their original destination.
 */
export async function GET(req: NextRequest) {
  const origin   = getRequestOrigin(req.headers, req.url);
  const nextPath = req.nextUrl.searchParams.get("next") ?? "/";
  const rawRt    = req.cookies.get("rt")?.value;

  const fail = () => {
    const res = NextResponse.redirect(new URL("/session-expired?reason=inactivity", origin));
    res.cookies.delete("at");
    res.cookies.delete("rt");
    res.cookies.delete("last_active_email");
    return res;
  };

  if (!rawRt) return fail();

  // 1. Verify RT JWT signature
  const payload = await verifyRefreshToken(rawRt);
  if (!payload) return fail();

  // 2. Validate against DB (not revoked, hash match) and rotate
  const { valid, userId, familyId, concurrentRotation } = await validateAndRotateRefreshToken({
    jti:     payload.jti,
    userId:  payload.sub,
    rawToken: rawRt,
  });
  if (concurrentRotation) {
    // M1: a parallel navigation/prefetch won the rotation and its response carries the new
    // cookies. Send this one on to its destination without touching cookies; the browser
    // will present the fresh pair there.
    return NextResponse.redirect(new URL(safeRedirectPath(nextPath, origin, "/"), origin));
  }
  if (!valid || !userId) return fail();

  // 3. Load fresh user data
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, email: true, name: true, role: true,
      customRole: true, customRoleId: true,
      agencyId: true, isActive: true,
      agency: { select: { slug: true, status: true } },
    },
  });
  if (!user || !user.isActive) return fail();

  if (user.agency && user.agency.status !== "ACTIVE") {
    return NextResponse.redirect(new URL("/maintenance", origin));
  }

  // 4. Issue a new token pair
  const ip        = getClientIp(req.headers);
  const userAgent = req.headers.get("user-agent")       ?? "unknown";

  const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
    id:         user.id,
    email:      user.email,
    name:       user.name,
    role:       user.role,
    customRole: user.customRole,
    customRoleId: user.customRoleId,
    agencyId:   user.agencyId   ?? null,
    agencySlug: user.agency?.slug ?? null,
  });

  await storeRefreshToken({
    jti:       refreshJti,
    familyId,
    userId:    user.id,
    rawToken:  rawRefreshToken,
    ipAddress: ip,
    userAgent,
  });

  // 5. Redirect to original path with new cookies (reject open redirects via safeRedirectPath)
  const target   = safeRedirectPath(nextPath, origin, "/");
  const response = NextResponse.redirect(new URL(target, origin));

  // Fresh AT — 6h sliding window restarts from now
  response.cookies.set("at", accessToken, {
    httpOnly: true,
    secure:   IS_PROD,
    sameSite: "lax",
    maxAge:   6 * 60 * 60,        // 6 hours
    path:     "/",
    // No `domain` — same-origin cookie (single-domain SaaS)
  });

  // New RT — 7 days (rotated for security, duration unchanged)
  response.cookies.set("rt", rawRefreshToken, {
    httpOnly: true,
    secure:   IS_PROD,
    sameSite: "lax",
    maxAge:   7 * 24 * 60 * 60,   // 7 days
    path:     "/",
    // No `domain` — same-origin cookie (single-domain SaaS)
  });

  // Keep last_active_email in sync for 6 hours (httpOnly — V44)
  if (user.email) {
    response.cookies.set("last_active_email", user.email, {
      httpOnly: true,
      secure:   IS_PROD,
      sameSite: "lax",
      maxAge:   6 * 60 * 60,
      path:     "/",
    });
  }

  return response;
}
