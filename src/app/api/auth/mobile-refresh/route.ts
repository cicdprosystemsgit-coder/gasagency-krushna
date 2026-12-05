import { NextRequest, NextResponse } from "next/server";
import {
  verifyRefreshToken,
  validateAndRotateRefreshToken,
  createTokenPair,
  storeRefreshToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimiter";
import { getClientIp } from "@/lib/server/crypto-utils";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mobile-refresh
 * Body: { refreshToken: string }
 * Returns: { accessToken, refreshToken, expiresIn }
 *
 * Mobile-specific token refresh — accepts token in JSON body (not httpOnly cookie).
 * Issues a new rotating token pair on every call.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    if (!(await checkRateLimit(`mobile-refresh:${ip}`, 30, 15 * 60_000))) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const rawToken: string | undefined = body?.refreshToken;

    if (!rawToken || typeof rawToken !== "string") {
      return NextResponse.json({ error: "No refresh token" }, { status: 401 });
    }

    // Verify JWT signature + audience
    const payload = await verifyRefreshToken(rawToken);
    if (!payload) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    // Validate against DB (checks not revoked, hash match) + rotate (old token is revoked)
    const { valid, userId, familyId, concurrentRotation } = await validateAndRotateRefreshToken({
      jti: payload.jti,
      userId: payload.sub,
      rawToken,
    });

    if (concurrentRotation) {
      // M1: the app fired two refreshes with the same token; the other one already holds
      // the new pair. Not a replay — don't end the session.
      return NextResponse.json({ error: "Concurrent refresh", retry: true }, { status: 409 });
    }

    if (!valid || !userId) {
      return NextResponse.json(
        { error: "Token revoked or expired" },
        { status: 401 }
      );
    }

    // Load fresh user data
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        agencyId: true,
        isActive: true,
        customRole: true,
        customRoleId: true,
        agency: { select: { slug: true, status: true } },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Account inactive" }, { status: 401 });
    }

    if (user.role !== "SYSTEM_ADMIN" && user.agency && user.agency.status !== "ACTIVE") {
      return NextResponse.json({ error: "Agency account is not active" }, { status: 403 });
    }

    const userAgent = req.headers.get("user-agent") ?? "unknown";

    // Issue new token pair
    const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      customRole: user.customRole,
      customRoleId: user.customRoleId,
      agencyId: user.agencyId ?? null,
      agencySlug: user.agency?.slug ?? null,
    });

    await storeRefreshToken({
      jti: refreshJti,
      familyId,
      userId: user.id,
      rawToken: rawRefreshToken,
      ipAddress: ip,
      userAgent,
    });

    return NextResponse.json({
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 6 * 60 * 60,
    });
  } catch (err) {
    console.error("[mobile-refresh]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
