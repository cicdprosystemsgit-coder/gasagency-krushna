"use server";

import { prisma } from "@/lib/prisma";
import { ALL_FEATURE_KEYS } from "@/lib/features";
import { validatePassword } from "@/lib/passwordPolicy";
import {
  createTokenPair,
  setAuthCookies,
  storeRefreshToken,
} from "@/lib/auth";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { logger } from "@/lib/logger";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { headers } from "next/headers";
import { checkRateLimit } from "@/lib/rateLimiter";
import { getClientIp, hmacHex, safeEqual } from "@/lib/server/crypto-utils";
import { verifyTurnstileToken } from "@/lib/server/turnstile";
import { sendSignupOtpEmail } from "@/lib/server/email";
import { z } from "zod";

const SignupSchema = z.object({
  agencyName: z.string().min(2, "Agency name must be at least 2 characters"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
  oilCompany: z.string().min(1, "Please select your oil company"),
  distributorCode: z.string().optional(),
  email: z.string().email("Please enter a valid email address").toLowerCase(),
  phone: z.string().min(10, "Please enter a valid 10-digit mobile number"),
  city: z.string().min(2, "City is required"),
  state: z.string().min(2, "State is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export type SignupState = {
  error?: string;
  success?: boolean;
  requiresVerification?: boolean;
  email?: string;
  agencyId?: string;
};

const MAX_DAILY_SIGNUPS = Number(process.env.SIGNUP_DAILY_CAP) || 50;
const OTP_TTL_MS = 15 * 60_000;
const MAX_OTP_ATTEMPTS = 5;

// M9: keyed with the server secret; a plain SHA-256 of email + 6 digits is reversible
// offline in milliseconds from a leaked row. Codes issued under the old scheme simply
// fail verification and the user requests a new one (15-minute TTL).
function hashSignupOtp(email: string, otp: string): string {
  return hmacHex("signup-otp:v2", `${email.toLowerCase()}:${otp}`);
}

function generateSignupOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function signupAgencyAction(
  _prevState: SignupState,
  formData: FormData
): Promise<SignupState> {
  const reqHeaders = await headers();
  const ip = getClientIp(reqHeaders);

  // Per-IP throttle (3 / hour) + global daily cap to protect against distributed spam signups.
  if (!await checkRateLimit(`signup:${ip}`, 3, 60 * 60_000)) {
    return { error: "Too many signup attempts. Please try again later." };
  }

  if (!await checkRateLimit("signup:global:daily", MAX_DAILY_SIGNUPS, 24 * 60 * 60_000)) {
    logger.error("Global daily agency signup cap reached", { cap: MAX_DAILY_SIGNUPS, ip });
    const sysAdmin = await prisma.user.findFirst({
      where: { role: "SYSTEM_ADMIN", isActive: true },
      select: { id: true },
    });
    if (sysAdmin) {
      await writeAuditLog({
        userId: sysAdmin.id,
        action: AUDIT_ACTIONS.SIGNUP_CAP_ALERT,
        entityType: "System",
        after: { cap: MAX_DAILY_SIGNUPS, ip },
        ipAddress: ip,
      });
    }
    return { error: "Daily signup limit reached. Please try again tomorrow or contact support." };
  }

  const turnstileResult = await verifyTurnstileToken(
    formData.get("cf-turnstile-response") as string | null,
    ip
  );
  if (!turnstileResult.ok) {
    return { error: turnstileResult.error ?? "CAPTCHA verification failed." };
  }

  const raw = {
    agencyName: (formData.get("agencyName") as string)?.trim(),
    ownerName: (formData.get("ownerName") as string)?.trim(),
    oilCompany: (formData.get("oilCompany") as string)?.trim(),
    distributorCode: (formData.get("distributorCode") as string)?.trim() || undefined,
    email: (formData.get("email") as string)?.trim().toLowerCase(),
    phone: (formData.get("phone") as string)?.trim(),
    city: (formData.get("city") as string)?.trim(),
    state: (formData.get("state") as string)?.trim(),
    password: formData.get("password") as string,
  };

  const parsed = SignupSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const {
    agencyName,
    ownerName,
    oilCompany,
    distributorCode,
    email,
    phone,
    city,
    state,
    password,
  } = parsed.data;

  // Password policy check
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) {
    return { error: pwCheck.message };
  }

  // Check for duplicate agency email or user email
  const [existingAgency, existingUser] = await Promise.all([
    prisma.agency.findUnique({ where: { email } }),
    prisma.user.findUnique({ where: { email } }),
  ]);

  if (existingAgency?.status === "PENDING_VERIFICATION") {
    return {
      requiresVerification: true,
      email,
      agencyId: existingAgency.id,
    };
  }

  if (existingAgency || existingUser) {
    return { error: "An agency or user account with this email address already exists. Please sign in instead." };
  }

  // Compute unique slug
  let baseSlug = slugify(agencyName);
  if (!baseSlug) baseSlug = "agency";
  let slug = baseSlug;
  let counter = 1;

  while (await prisma.agency.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  // 14-day free trial expiry date
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + 14);

  const otp = generateSignupOtp();
  const verificationCodeHash = hashSignupOtp(email, otp);
  const verificationExpiresAt = new Date(Date.now() + OTP_TTL_MS);

  try {
    const agency = await prisma.agency.create({
      data: {
        name: agencyName,
        ownerName,
        email,
        phone,
        address: `${city}, ${state}`,
        city,
        state,
        oilCompany,
        distributorCode: distributorCode ?? null,
        slug,
        status: "PENDING_VERIFICATION",
        verificationCodeHash,
        verificationExpiresAt,
        verificationAttempts: 0,
        plan: "professional",
        subscriptionPlan: "professional",
        trialEndsAt,
        enabledFeatures: ALL_FEATURE_KEYS,
        users: {
          create: {
            name: ownerName,
            email,
            phone,
            password: hashedPassword,
            role: "ADMIN",
            isActive: true,
          },
        },
      },
      include: {
        users: true,
      },
    });

    const emailRes = await sendSignupOtpEmail({ to: email, agencyName, otp });
    if (!emailRes.delivered) {
      await prisma.agency.delete({ where: { id: agency.id } }).catch(() => {});
      return { error: emailRes.error ?? "Could not send verification email." };
    }

    const adminUser = agency.users[0];
    await writeAuditLog({
      userId: adminUser.id,
      agencyId: agency.id,
      action: AUDIT_ACTIONS.CREATE_AGENCY,
      entityType: "Agency",
      entityId: agency.id,
      after: { name: agency.name, plan: agency.plan, status: "PENDING_VERIFICATION", trialEndsAt },
      ipAddress: ip,
    });

    return { requiresVerification: true, email, agencyId: agency.id };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to register agency";
    return { error: msg };
  }
}

const VerifyOtpSchema = z.object({
  email: z.string().email().toLowerCase(),
  otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit verification code"),
});

export async function verifyAgencySignupOtpAction(
  email: string,
  otp: string
): Promise<SignupState> {
  const reqHeaders = await headers();
  const ip = getClientIp(reqHeaders);
  const normalizedEmail = (email ?? "").trim().toLowerCase();

  if (
    !await checkRateLimit(`signup-otp:ip:${ip}`, 10, 15 * 60_000) ||
    (normalizedEmail && !await checkRateLimit(`signup-otp:email:${normalizedEmail}`, 10, 15 * 60_000))
  ) {
    return { requiresVerification: true, email: normalizedEmail, error: "Too many verification attempts. Please wait and try again." };
  }

  const parsed = VerifyOtpSchema.safeParse({ email: normalizedEmail, otp: (otp ?? "").trim() });
  if (!parsed.success) {
    return {
      requiresVerification: true,
      email: normalizedEmail,
      error: parsed.error.issues[0]?.message ?? "Invalid verification code",
    };
  }

  const agency = await prisma.agency.findUnique({
    where: { email: parsed.data.email },
    include: {
      users: { where: { role: "ADMIN" }, take: 1 },
    },
  });

  if (!agency || agency.status !== "PENDING_VERIFICATION" || !agency.users[0]) {
    return {
      requiresVerification: true,
      email: parsed.data.email,
      error: "Verification session not found or already verified.",
    };
  }

  if (agency.verificationAttempts >= MAX_OTP_ATTEMPTS) {
    return {
      requiresVerification: true,
      email: parsed.data.email,
      error: "Maximum verification attempts reached. Please request a new code.",
    };
  }

  if (!agency.verificationExpiresAt || agency.verificationExpiresAt < new Date() || !agency.verificationCodeHash) {
    return {
      requiresVerification: true,
      email: parsed.data.email,
      error: "Verification code expired. Please request a new code.",
    };
  }

  const candidateHash = hashSignupOtp(parsed.data.email, parsed.data.otp);
  if (!safeEqual(candidateHash, agency.verificationCodeHash)) {
    await prisma.agency.update({
      where: { id: agency.id },
      data: { verificationAttempts: { increment: 1 } },
    });
    return {
      requiresVerification: true,
      email: parsed.data.email,
      error: "Incorrect verification code. Please check your email and try again.",
    };
  }

  const updated = await prisma.agency.updateMany({
    where: { id: agency.id, status: "PENDING_VERIFICATION" },
    data: {
      status: "ACTIVE",
      verificationCodeHash: null,
      verificationExpiresAt: null,
      verificationAttempts: 0,
    },
  });

  if (updated.count === 0) {
    return { error: "Agency was already verified. Please sign in." };
  }

  const adminUser = agency.users[0];
  const userAgent = reqHeaders.get("user-agent") ?? "Unknown";

  const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
    id: adminUser.id,
    email: adminUser.email,
    name: adminUser.name,
    role: adminUser.role,
    customRole: adminUser.customRole,
    customRoleId: adminUser.customRoleId,
    agencyId: agency.id,
    agencySlug: agency.slug,
  });

  await storeRefreshToken({
    jti: refreshJti,
    userId: adminUser.id,
    rawToken: rawRefreshToken,
    ipAddress: ip,
    userAgent,
  });

  await setAuthCookies(accessToken, rawRefreshToken, adminUser.email);

  await writeAuditLog({
    userId: adminUser.id,
    agencyId: agency.id,
    action: AUDIT_ACTIONS.VERIFY_AGENCY,
    entityType: "Agency",
    entityId: agency.id,
    after: { status: "ACTIVE" },
    ipAddress: ip,
  });

  return { success: true, agencyId: agency.id, email: agency.email ?? parsed.data.email };
}

export async function resendSignupOtpAction(
  email: string
): Promise<{ success?: boolean; error?: string }> {
  const ip = getClientIp(await headers());
  const normalizedEmail = (email ?? "").trim().toLowerCase();
  if (!normalizedEmail) return { error: "Email address is required" };

  if (
    !await checkRateLimit(`signup-resend:ip:${ip}`, 5, 15 * 60_000) ||
    !await checkRateLimit(`signup-resend:email:${normalizedEmail}`, 3, 15 * 60_000)
  ) {
    return { error: "Too many resend requests. Please wait a few minutes." };
  }

  const agency = await prisma.agency.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, name: true, status: true },
  });

  if (!agency || agency.status !== "PENDING_VERIFICATION") {
    return { success: true };
  }

  const otp = generateSignupOtp();
  await prisma.agency.update({
    where: { id: agency.id },
    data: {
      verificationCodeHash: hashSignupOtp(normalizedEmail, otp),
      verificationExpiresAt: new Date(Date.now() + OTP_TTL_MS),
      verificationAttempts: 0,
    },
  });

  const emailRes = await sendSignupOtpEmail({ to: normalizedEmail, agencyName: agency.name, otp });
  if (!emailRes.delivered) {
    return { error: emailRes.error ?? "Failed to resend verification email" };
  }

  return { success: true };
}

