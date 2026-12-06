import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createTokenPair, storeRefreshToken } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { checkRateLimit, resetRateLimit } from "@/lib/rateLimiter";
import { clearLoginFailures, isLocked, recordLoginFailure, LOCKED_MESSAGE } from "@/lib/server/account-lockout";
import { getClientIp } from "@/lib/server/crypto-utils";
import { verifyTOTP, checkBackupCode } from "@/lib/totp";

const WINDOW_MS = 15 * 60_000;

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mobile-login
 * Body: { email: string, password: string }
 * Returns: { accessToken, refreshToken, expiresIn, user }
 *
 * Mobile-specific login — returns tokens in JSON body instead of httpOnly cookies.
 * Tokens are stored securely in Expo SecureStore on the device.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const { email, password, totp, backupCode } = body ?? {};

    if (typeof email !== "string" || typeof password !== "string" || !email || !password || email.length > 254 || password.length > 200) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req.headers);
    const normalizedEmail = email.toLowerCase().trim();
    const ipKey = `mobile-login:${ip}:${normalizedEmail}`;
    const accountKey = `login-account:${normalizedEmail}`; // shared with web login
    if (!await checkRateLimit(ipKey, 5, WINDOW_MS) || !await checkRateLimit(accountKey, 10, WINDOW_MS)) {
      return NextResponse.json({ error: "Too many failed attempts. Please try again in 15 minutes." }, { status: 429 });
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        password: true,
        agencyId: true,
        isActive: true,
        customRole: true,
        customRoleId: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
        twoFactorBackupCodes: true,
        lockedUntil: true,
        agency: { select: { slug: true, status: true } },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    if (isLocked(user)) {
      return NextResponse.json({ error: LOCKED_MESSAGE }, { status: 429 });
    }

    const passwordValid = await bcrypt.compare(
      password as string,
      user.password ?? ""
    );
    if (!passwordValid) {
      await recordLoginFailure(user, { method: "password", ip, channel: "mobile" });
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    if (user.agency && user.agency.status !== "ACTIVE") {
      return NextResponse.json({ error: "Agency account is not active" }, { status: 403 });
    }

    // 2FA must apply to the mobile login too (previously password-only).
    if (user.twoFactorEnabled) {
      const twoFaKey = `2fa:${user.id}`; // shared with web 2FA limiter
      if (typeof totp !== "string" && typeof backupCode !== "string") {
        return NextResponse.json({ error: "Two-factor code required", requires2FA: true }, { status: 401 });
      }
      if (!await checkRateLimit(twoFaKey, 5, WINDOW_MS)) {
        return NextResponse.json({ error: "Too many failed 2FA attempts. Please try again in 15 minutes." }, { status: 429 });
      }
      if (typeof totp === "string") {
        if (!user.twoFactorSecret || !(await verifyTOTP(user.twoFactorSecret, totp.trim()))) {
          await recordLoginFailure(user, { method: "2fa", ip, channel: "mobile" });
          return NextResponse.json({ error: "Invalid two-factor code", requires2FA: true }, { status: 401 });
        }
      } else {
        const matched = await checkBackupCode(String(backupCode).trim(), user.twoFactorBackupCodes);
        if (!matched) {
          await recordLoginFailure(user, { method: "backup-code", ip, channel: "mobile" });
          return NextResponse.json({ error: "Invalid backup code", requires2FA: true }, { status: 401 });
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { twoFactorBackupCodes: user.twoFactorBackupCodes.filter((h) => h !== matched) },
        });
      }
      await resetRateLimit(twoFaKey);
    }

    await resetRateLimit(ipKey);
    await resetRateLimit(accountKey);
    await clearLoginFailures(user.id);

    const userAgent = req.headers.get("user-agent") ?? "unknown";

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
      userId: user.id,
      rawToken: rawRefreshToken,
      ipAddress: ip,
      userAgent,
    });

    return NextResponse.json({
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 6 * 60 * 60, // 6 hours — matches ACCESS_EXPIRY
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        agencyId: user.agencyId,
        agencySlug: user.agency?.slug ?? null,
      },
    });
  } catch (err) {
    console.error("[mobile-login]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
