import { NextRequest, NextResponse } from "next/server";
import {
  verifyRefreshToken,
  validateAndRotateRefreshToken,
  createTokenPair,
  storeRefreshToken,
  setAuthCookies,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimiter";
import { getClientIp } from "@/lib/server/crypto-utils";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!(await checkRateLimit(`refresh:${ip}`, 30, 15 * 60_000))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const rawToken = req.cookies.get("rt")?.value;
  if (!rawToken) {
    return NextResponse.json({ error: "No refresh token" }, { status: 401 });
  }

  // Verify JWT signature
  const payload = await verifyRefreshToken(rawToken);
  if (!payload) {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }

  // Validate against DB (checks not revoked, hash match) + rotate
  const { valid, userId, familyId, concurrentRotation } = await validateAndRotateRefreshToken({
    jti: payload.jti,
    userId: payload.sub,
    rawToken,
  });
  if (concurrentRotation) {
    // M1: a parallel request already rotated this token and is setting fresh cookies.
    // Tell the client to retry with them instead of treating the session as ended.
    return NextResponse.json({ error: "Concurrent refresh", retry: true }, { status: 409 });
  }
  if (!valid || !userId) {
    return NextResponse.json({ error: "Token revoked or expired" }, { status: 401 });
  }

  // Load fresh user data
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, email: true, name: true, role: true, agencyId: true, isActive: true,
      customRole: true, customRoleId: true,
      agency: { select: { slug: true, status: true } },
    },
  });
  if (!user || !user.isActive) {
    return NextResponse.json({ error: "Account inactive" }, { status: 401 });
  }
  if (user.role !== "SYSTEM_ADMIN" && user.agency && user.agency.status !== "ACTIVE") {
    return NextResponse.json({ error: "Agency account is not active" }, { status: 403 });
  }

  // Issue new token pair (old refresh token already revoked above)
  const userAgent = req.headers.get("user-agent") ?? "unknown";

  const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
    id:         user.id,
    email:      user.email,
    name:       user.name,
    role:       user.role,
    customRole: user.customRole,
    customRoleId: user.customRoleId,
    agencyId:   user.agencyId ?? null,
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

  await setAuthCookies(accessToken, rawRefreshToken, user.email);

  return NextResponse.json({ ok: true });
}
