"use server";

import { prisma } from "@/lib/prisma";
import { hashPin } from "@/lib/server/secret-hash";
import { getSession, revokeAllSessions, rollSessionForNext6Hours } from "@/lib/auth";
import { generateTOTPSecret, verifyTOTP, generateBackupCodes, hashBackupCode, sealTOTPSecret } from "@/lib/totp";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRateLimit, resetRateLimit } from "@/lib/rateLimiter";
import { recordLoginFailure } from "@/lib/server/account-lockout";

const CODE_WINDOW_MS = 15 * 60_000;
const TOO_MANY = "Too many attempts. Please wait 15 minutes and try again.";

// ── Step 1: Initiate 2FA setup — returns secret + QR URI ─────────────────────
export async function initiate2FASetup() {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true, twoFactorEnabled: true },
  });
  if (!user) return { error: "User not found" };
  if (user.twoFactorEnabled) return { error: "2FA is already enabled" };

  const { secret, uri } = generateTOTPSecret(user.email);

  await prisma.user.update({
    where: { id: session.userId },
    data: { twoFactorSecret: sealTOTPSecret(secret) },
  });

  return { secret, uri };
}

// ── Step 2: Confirm 2FA — verify token, flip enabled, store hashed backup codes
export async function confirm2FASetup(token: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const schema = z.string().length(6, "Token must be 6 digits").regex(/^\d+$/);
  const parsed = schema.safeParse(token);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid token" };

  // Shared with web/mobile 2FA login: guesses against the secret are capped per user.
  const limitKey = `2fa:${session.userId}`;
  if (!(await checkRateLimit(limitKey, 5, CODE_WINDOW_MS))) return { error: TOO_MANY };

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { twoFactorSecret: true, twoFactorEnabled: true },
  });
  if (!user?.twoFactorSecret) return { error: "Run initiate setup first" };
  if (user.twoFactorEnabled) return { error: "2FA already active" };

  const valid = await verifyTOTP(user.twoFactorSecret, token);
  if (!valid) return { error: "Invalid code — check your authenticator app" };
  await resetRateLimit(limitKey);

  const backupCodes = generateBackupCodes();
  const hashes = await Promise.all(backupCodes.map(hashBackupCode));

  await prisma.user.update({
    where: { id: session.userId },
    data: { twoFactorEnabled: true, twoFactorBackupCodes: hashes },
  });

  revalidatePath("/admin/security");
  return { success: true, backupCodes };
}


// NOTE: backup-code verification during login happens inside verify2FALogin
// (auth.ts), bound to the signed pending_2fa cookie and rate-limited per user.
// Do not add an exported verifyBackupCode(userId, code) here: it would be an
// unauthenticated brute-force endpoint for any user's backup codes.

// ── Disable 2FA (requires valid token from the user's authenticator) ────────
export async function disable2FA(token: string) {
  const session = await getSession();
  if (!session || !session.userId) {
    return { error: "Unauthorized" };
  }
  if (typeof token !== "string" || token.length > 20) return { error: "Invalid code" };

  // Without a cap, a stolen session could brute-force the 6-digit code and turn 2FA off.
  const limitKey = `2fa:${session.userId}`;
  if (!(await checkRateLimit(limitKey, 5, CODE_WINDOW_MS))) return { error: TOO_MANY };

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { twoFactorSecret: true, twoFactorEnabled: true, agencyId: true, name: true, email: true },
  });

  if (!user?.twoFactorEnabled) return { error: "2FA is not enabled" };
  if (!user.twoFactorSecret || !await verifyTOTP(user.twoFactorSecret, token.trim())) {
    await recordLoginFailure(
      { id: session.userId, agencyId: user.agencyId, name: user.name, email: user.email },
      { method: "2fa" },
    );
    return { error: "Invalid 6-digit code. Please enter the current code from your authenticator app." };
  }
  await resetRateLimit(limitKey);

  await prisma.user.update({
    where: { id: session.userId },
    data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: [] },
  });

  revalidatePath("/admin/security");
  return { success: true };
}

// ── Get 2FA status for the current session user ───────────────────────────────
import bcrypt from "bcryptjs";

// ── Get 2FA & PIN status for the current session user ─────────────────────────
export async function get2FAStatus() {
  const session = await getSession();
  if (!session || !session.userId) return { enabled: false, email: "", name: "", hasPin: false, backupCodesRemaining: 0 };

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true, name: true, twoFactorEnabled: true, twoFactorBackupCodes: true, loginPin: true },
  });

  return {
    enabled: user?.twoFactorEnabled ?? false,
    email: user?.email ?? "",
    name: user?.name ?? "",
    hasPin: Boolean(user?.loginPin),
    backupCodesRemaining: user?.twoFactorBackupCodes.length ?? 0,
  };
}

// ── Self-Service: Set or update own Login PIN (4 to 6 numbers only) ───────────
export async function setUserLoginPin(pin: string, currentPassword: string) {
  const session = await getSession();
  if (!session || !session.userId) return { error: "Unauthorized" };

  // The PIN is a login credential: re-check the password so a hijacked session cannot
  // plant a PIN of its own and keep signing in after the session expires.
  if (typeof currentPassword !== "string" || !currentPassword || currentPassword.length > 200) {
    return { error: "Enter your account password to confirm." };
  }
  const limitKey = `pin-set:${session.userId}`;
  if (!(await checkRateLimit(limitKey, 5, CODE_WINDOW_MS))) return { error: TOO_MANY };
  const owner = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { password: true, agencyId: true, name: true, email: true },
  });
  if (!owner || !(await bcrypt.compare(currentPassword, owner.password))) {
    if (owner) {
      await recordLoginFailure(
        { id: session.userId, agencyId: owner.agencyId, name: owner.name, email: owner.email },
        { method: "password" },
      );
    }
    return { error: "Incorrect password." };
  }
  await resetRateLimit(limitKey);

  const cleanPin = typeof pin === "string" ? pin.trim() : "";
  if (!/^\d{4,6}$/.test(cleanPin)) {
    return { error: "Security PIN must be between 4 and 6 numbers only." };
  }

  const hashed = await hashPin(cleanPin);
  await prisma.user.update({
    where: { id: session.userId },
    data: { loginPin: hashed },
  });
  // A new PIN signs out every other device; this one gets a fresh session.
  await revokeAllSessions(session.userId);
  await rollSessionForNext6Hours(session.userId);

  revalidatePath("/admin/security");
  return { success: true, message: "Security PIN saved successfully! You can now use it to sign in." };
}

// ── Admin Override: Reset 2FA for an employee who lost their device ───────────
export async function adminResetUser2FA(targetUserId: string) {
  const session = await getSession();
  if (!session || !["ADMIN", "SYSTEM_ADMIN"].includes(session.role)) {
    return { error: "Unauthorized: Only Admins can reset user 2FA." };
  }

  const targetUser = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      ...(session.role !== "SYSTEM_ADMIN" && session.agencyId ? { agencyId: session.agencyId } : {}),
    },
    select: { id: true, name: true, email: true },
  });

  if (!targetUser) {
    return { error: "User not found or does not belong to your agency." };
  }

  await prisma.user.update({
    where: { id: targetUserId },
    data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: [] },
  });

  revalidatePath("/admin/employees");
  revalidatePath("/admin/security");
  return { success: true, message: `Two-Factor Authentication was reset for ${targetUser.name || targetUser.email}.` };
}
