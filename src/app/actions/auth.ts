"use server";

import { prisma } from "@/lib/prisma";
import { userPhoneSearch } from "@/lib/server/crypto/search";
import { hashPin, verifyPin } from "@/lib/server/secret-hash";
import {
  createTokenPair,
  setAuthCookies,
  storeRefreshToken,
  clearAuthCookies,
  revokeAllUserTokens,
  getSession,
  blacklistAccessToken,
  getRoleDashboard,
} from "@/lib/auth";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { headers, cookies } from "next/headers";
import { z } from "zod";
import { checkRateLimit, resetRateLimit } from "@/lib/rateLimiter";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { verifyTOTP } from "@/lib/totp";
import { checkBackupCode } from "@/lib/totp";
import type { Role } from "@/generated/prisma";
import { getClientIp, signValue, verifySignedValue } from "@/lib/server/crypto-utils";
import { isLocked, recordLoginFailure, LOCKED_MESSAGE } from "@/lib/server/account-lockout";

const PENDING_2FA_TTL_MS = 5 * 60 * 1000;
const PENDING_2FA_PURPOSE = "pending_2fa";
/** Per-account ceiling across ALL IPs (stops brute force with rotating IPs). */
const ACCOUNT_MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60_000;

const IS_PROD = process.env.NODE_ENV === "production";

const LoginSchema = z.object({
  email:    z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

export type LoginState = {
  error?: string;
  success?: boolean;
  requires2FA?: boolean;
  email?: string;
};

// ── Shared helper: issue tokens + set cookies ─────────────────────────────────
async function issueSession(params: {
  user: { id: string; email: string; name: string; role: Role; customRole: string | null; customRoleId: string | null; agencyId: string | null; agencySlug: string | null };
  ip: string;
  userAgent: string;
}) {
  const { user, ip, userAgent } = params;

  await prisma.user.update({
    where: { id: user.id },
    // A fully successful sign-in clears the persistent lockout counter.
    data: { lastLoginAt: new Date(), lastLoginIp: ip, failedLoginAttempts: 0, lockedUntil: null },
  });

  const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
    id:         user.id,
    email:      user.email,
    name:       user.name,
    role:       user.role,
    customRole: user.customRole,
    customRoleId: user.customRoleId,
    agencyId:   user.agencyId,
    agencySlug: user.agencySlug,
  });

  await storeRefreshToken({
    jti:       refreshJti,
    userId:    user.id,
    rawToken:  rawRefreshToken,
    ipAddress: ip,
    userAgent,
  });

  await setAuthCookies(accessToken, rawRefreshToken, user.email);

  await writeAuditLog({
    userId:     user.id,
    agencyId:   user.agencyId,
    action:     AUDIT_ACTIONS.LOGIN,
    entityType: "User",
    entityId:   user.id,
    after:      { ip, userAgent: userAgent.substring(0, 100) },
  });
}

// ── Step 1: Email + password ──────────────────────────────────────────────────
export async function loginAction(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const headersList = await headers();
  const ip        = getClientIp(headersList);
  const userAgent = headersList.get("user-agent") ?? "unknown";
  const email     = (formData.get("email") as string)?.toLowerCase().trim();

  const limitKey = `login:${ip}:${email}`;
  const accountKey = `login-account:${email}`;
  if (!await checkRateLimit(limitKey, 5, WINDOW_MS) || !await checkRateLimit(accountKey, ACCOUNT_MAX_ATTEMPTS, WINDOW_MS)) {
    return { error: "Too many failed attempts. Please try again in 15 minutes." };
  }

  const parsed = LoginSchema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: {
      id: true, email: true, name: true, role: true,
      customRole: true, customRoleId: true,
      agencyId: true, isActive: true, password: true,
      twoFactorEnabled: true, lockedUntil: true,
      agency: { select: { slug: true, status: true } },
    },
  });

  if (!user || !user.isActive) return { error: "Invalid email or password" };

  if (user.agency && user.agency.status === "PENDING_VERIFICATION") {
    return { error: "Please verify your agency email address before signing in." };
  }
  if (user.agency && user.agency.status !== "ACTIVE") {
    redirect("/maintenance");
  }

  if (isLocked(user)) return { error: LOCKED_MESSAGE };

  const valid = await bcrypt.compare(parsed.data.password, user.password);
  if (!valid) {
    await recordLoginFailure(user, { method: "password", ip });
    return { error: "Invalid email or password" };
  }

  await resetRateLimit(limitKey);
  await resetRateLimit(accountKey);

  if (user.twoFactorEnabled) {
    const cookieStore = await cookies();
    // Signed + expiring: a client cannot forge this cookie to skip the password/PIN step.
    cookieStore.set("pending_2fa", signValue(user.id, PENDING_2FA_TTL_MS, PENDING_2FA_PURPOSE), {
      httpOnly: true,
      secure:   IS_PROD,
      sameSite: "strict",
      maxAge:   5 * 60,
      path:     "/",
    });
    cookieStore.set("pending_2fa_email", user.email, {
      httpOnly: false,
      secure:   IS_PROD,
      sameSite: "lax",
      maxAge:   5 * 60,
      path:     "/",
    });
    return { requires2FA: true, email: user.email };
  }

  await issueSession({
    user: { ...user, agencyId: user.agencyId ?? null, agencySlug: user.agency?.slug ?? null },
    ip,
    userAgent,
  });
  redirect(getRoleDashboard(user.role));
}

// ── Step 1B: PIN-based Login (Identifier + 4-6 digit numeric PIN) ───────────────
export async function loginWithPinAction(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const headersList = await headers();
  const ip        = getClientIp(headersList);
  const userAgent = headersList.get("user-agent") ?? "unknown";
  const identifier = ((formData.get("identifier") as string) ?? "").trim();
  const pin        = ((formData.get("pin") as string) ?? "").trim();

  if (!identifier) {
    return { error: "Please enter your mobile number or email address." };
  }

  // Strict check: PIN must be numbers only, 4 to 6 digits
  if (!pin || !/^\d{4,6}$/.test(pin)) {
    return { error: "PIN must be between 4 and 6 numbers only." };
  }

  const cleanId = identifier.toLowerCase();
  const phone10 = cleanId.replace(/\D/g, "").slice(-10);
  const isPhone = cleanId.replace(/\D/g, "").length >= 10;

  const limitKey = `pin_login:${ip}:${cleanId}`;
  const accountKey = `pin-account:${isPhone ? phone10 : cleanId}`;
  if (!await checkRateLimit(limitKey, 5, WINDOW_MS) || !await checkRateLimit(accountKey, ACCOUNT_MAX_ATTEMPTS, WINDOW_MS)) {
    return { error: "Too many failed attempts. Please try again in 15 minutes." };
  }

  const user = await prisma.user.findFirst({
    where: {
      // phone is encrypted (Level 3): matched through the platform-wide blind index
      OR: isPhone ? await userPhoneSearch(phone10) : [{ email: cleanId }],
    },
    select: {
      id: true, email: true, name: true, role: true,
      customRole: true, customRoleId: true,
      agencyId: true, isActive: true, loginPin: true,
      twoFactorEnabled: true, lockedUntil: true,
      agency: { select: { slug: true, status: true } },
    },
  });

  if (!user || !user.isActive) {
    return { error: "Invalid mobile number/email or PIN." };
  }

  if (user.agency && user.agency.status === "PENDING_VERIFICATION") {
    return { error: "Please verify your agency email address before signing in." };
  }
  if (user.agency && user.agency.status !== "ACTIVE") {
    redirect("/maintenance");
  }

  if (!user.loginPin) {
    return { error: "No PIN has been configured for this account. Please sign in with your password." };
  }

  if (isLocked(user)) return { error: LOCKED_MESSAGE };

  const { valid, needsRehash } = await verifyPin(pin, user.loginPin);
  if (!valid) {
    await recordLoginFailure(user, { method: "pin", ip });
    return { error: "Invalid mobile number/email or PIN." };
  }

  await resetRateLimit(limitKey);
  await resetRateLimit(accountKey);
  if (needsRehash) {
    // Upgrade a legacy plain-bcrypt PIN hash to the peppered format (Level 6).
    await prisma.user.update({ where: { id: user.id }, data: { loginPin: await hashPin(pin) } }).catch(() => {});
  }

  if (user.twoFactorEnabled) {
    const cookieStore = await cookies();
    // Signed + expiring: a client cannot forge this cookie to skip the password/PIN step.
    cookieStore.set("pending_2fa", signValue(user.id, PENDING_2FA_TTL_MS, PENDING_2FA_PURPOSE), {
      httpOnly: true,
      secure:   IS_PROD,
      sameSite: "strict",
      maxAge:   5 * 60,
      path:     "/",
    });
    cookieStore.set("pending_2fa_email", user.email, {
      httpOnly: false,
      secure:   IS_PROD,
      sameSite: "lax",
      maxAge:   5 * 60,
      path:     "/",
    });
    return { requires2FA: true, email: user.email };
  }

  await issueSession({
    user: { ...user, agencyId: user.agencyId ?? null, agencySlug: user.agency?.slug ?? null },
    ip,
    userAgent,
  });
  redirect(getRoleDashboard(user.role));
}

// ── Step 2: TOTP / backup-code verification ───────────────────────────────────
export async function verify2FALogin(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const headersList = await headers();
  const ip        = getClientIp(headersList);
  const userAgent = headersList.get("user-agent") ?? "unknown";
  const cookieStore = await cookies();

  const userId = verifySignedValue(cookieStore.get("pending_2fa")?.value, PENDING_2FA_PURPOSE);
  const pendingEmail = cookieStore.get("pending_2fa_email")?.value;
  if (!userId) {
    return { error: "Verification session expired. Please sign in with your email and password again." };
  }

  // Keyed by user only — an attacker rotating IPs gets no extra attempts.
  const limitKey = `2fa:${userId}`;
  if (!await checkRateLimit(limitKey, 5, WINDOW_MS)) {
    return {
      error: "Too many failed 2FA attempts. For security, please wait 15 minutes before trying again.",
      email: pendingEmail,
    };
  }

  const token     = (formData.get("token") as string)?.trim() ?? "";
  const useBackup = formData.get("useBackup") === "true";

  if (!token) {
    return {
      error: useBackup ? "Please enter your backup code." : "Please enter the 6-digit code from Google Authenticator.",
      email: pendingEmail,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, email: true, name: true, role: true, agencyId: true,
      customRole: true, customRoleId: true,
      isActive: true, twoFactorSecret: true, twoFactorEnabled: true,
      twoFactorBackupCodes: true, lockedUntil: true,
      agency: { select: { slug: true, status: true } },
    },
  });

  if (!user || !user.isActive || !user.twoFactorEnabled) {
    return { error: "Invalid session. Please sign in again." };
  }

  if (user.agency && user.agency.status !== "ACTIVE") {
    cookieStore.delete("pending_2fa");
    cookieStore.delete("pending_2fa_email");
    redirect("/maintenance");
  }

  if (isLocked(user)) return { error: LOCKED_MESSAGE, email: user.email };

  if (useBackup) {
    const matchedHash = await checkBackupCode(token, user.twoFactorBackupCodes);
    if (!matchedHash) {
      await recordLoginFailure(user, { method: "backup-code", ip });
      return {
        error: "Invalid backup code. Ensure it is entered accurately (e.g. XXXX-XXXX). Each backup code can only be used once.",
        email: user.email,
      };
    }
    // Consume it
    await prisma.user.update({
      where: { id: userId },
      data: { twoFactorBackupCodes: user.twoFactorBackupCodes.filter((h: string) => h !== matchedHash) },
    });
  } else {
    if (!user.twoFactorSecret || !await verifyTOTP(user.twoFactorSecret, token)) {
      await recordLoginFailure(user, { method: "2fa", ip });
      return {
        error: "Invalid 6-digit code. Please verify that your device clock is set to automatic and enter the current code from your authenticator app.",
        email: user.email,
      };
    }
  }

  await resetRateLimit(limitKey);
  cookieStore.delete("pending_2fa");
  cookieStore.delete("pending_2fa_email");

  await issueSession({
    user: { ...user, agencyId: user.agencyId ?? null, agencySlug: user.agency?.slug ?? null },
    ip,
    userAgent,
  });
  redirect(getRoleDashboard(user.role));
}

// ── Cancel 2FA and return to Login ───────────────────────────────────────────
export async function cancel2FALoginAction() {
  const cookieStore = await cookies();
  cookieStore.delete("pending_2fa");
  cookieStore.delete("pending_2fa_email");
  return { success: true };
}

// ── Logout ────────────────────────────────────────────────────────────────────
export async function logoutAction() {
  const session = await getSession();
  const cookieStore = await cookies();

  const atRaw = cookieStore.get("at")?.value;
  if (atRaw && session) {
    try {
      const exp = session.exp ? new Date(session.exp * 1000) : new Date(Date.now() + 15 * 60_000);
      // Blacklist THIS token's jti (a made-up id was stored before, so the token stayed valid).
      if (session.jti) await blacklistAccessToken(session.jti, exp);
    } catch { /* best effort */ }
  }

  if (session?.userId) {
    await revokeAllUserTokens(session.userId);
    await writeAuditLog({
      userId:     session.userId,
      agencyId:   session.agencyId,
      action:     AUDIT_ACTIONS.LOGOUT,
      entityType: "User",
      entityId:   session.userId,
    });
  }

  await clearAuthCookies();
  redirect("/login");
}
