"use server";

import { prisma } from "@/lib/prisma";
import {
  getSession,
  verifyRefreshToken,
  revokeAllSessions,
  rollSessionForNext6Hours,
} from "@/lib/auth";
import { cookies, headers } from "next/headers";
import { getClientIp } from "@/lib/server/crypto-utils";
import { writeAuditLog } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkUpload, MB } from "@/lib/server/uploads";
import { withPiiReveal } from "@/lib/server/crypto/pii-scope";
import {
  uploadProfilePhotoToCloudinary,
  extractCloudinaryPublicId,
  deleteFromCloudinary,
} from "@/lib/cloudinary";

export interface UserProfileData {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  customRole: string | null;
  avatarUrl: string | null;
  photoBase64: string | null;
  createdAt: string;
  passwordChangedAt: string | null;
  hasPin: boolean;
  twoFactorEnabled: boolean;
  bankAccountNo: string | null;
  bankName: string | null;
  ifscCode: string | null;
  agency: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    address: string | null;
  } | null;
  activeRequest: {
    id: string;
    type: "CHANGE_PASSWORD" | "CHANGE_PIN";
    status: "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | "EXPIRED";
    userNote: string | null;
    adminResponseNote: string | null;
    approvalToken: string | null;
    expiresAt: string | null;
    createdAt: string;
  } | null;
  requestHistory: Array<{
    id: string;
    type: "CHANGE_PASSWORD" | "CHANGE_PIN";
    status: "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | "EXPIRED";
    userNote: string | null;
    adminResponseNote: string | null;
    reviewedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  }>;
  activeSessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    lastUsedAt: string;
    createdAt: string;
    isCurrent: boolean;
  }>;
}

export async function getUserProfileData(): Promise<{ profile?: UserProfileData; error?: string }> {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  // Own profile: a user sees their own Level 4 data (bank details) unmasked.
  const user = await withPiiReveal(() => prisma.user.findUnique({
    where: { id: session.userId },
    include: {
      agency: {
        select: { id: true, name: true, email: true, phone: true, address: true },
      },
      securityRequests: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  }));

  if (!user) return { error: "User not found" };

  const now = new Date();
  const cookieStore = await cookies();
  const rawRt = cookieStore.get("rt")?.value;
  const currentRtPayload = rawRt ? await verifyRefreshToken(rawRt) : null;
  const currentJti = currentRtPayload?.sub === session.userId ? currentRtPayload.jti : null;

  const activeRefreshTokens = await prisma.refreshToken.findMany({
    where: {
      userId: session.userId,
      isRevoked: false,
      expiresAt: { gt: now },
    },
    orderBy: { lastUsedAt: "desc" },
    take: 25,
    select: {
      id: true,
      jti: true,
      ipAddress: true,
      userAgent: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });

  const activeRequest = user.securityRequests.find(
    (r) =>
      r.status === "PENDING" ||
      (r.status === "APPROVED" && (!r.expiresAt || r.expiresAt > now)) ||
      (r.status === "REJECTED" && (now.getTime() - r.updatedAt.getTime()) < 3 * 24 * 60 * 60 * 1000)
  ) || null;

  return {
    profile: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      customRole: user.customRole,
      avatarUrl: user.avatarUrl,
      photoBase64: user.photoBase64,
      createdAt: user.createdAt.toISOString(),
      passwordChangedAt: user.passwordChangedAt ? user.passwordChangedAt.toISOString() : null,
      hasPin: Boolean(user.loginPin),
      twoFactorEnabled: user.twoFactorEnabled,
      bankAccountNo: user.bankAccountNo,
      bankName: user.bankName,
      ifscCode: user.ifscCode,
      agency: user.agency
        ? {
            id: user.agency.id,
            name: user.agency.name,
            email: user.agency.email,
            phone: user.agency.phone,
            address: user.agency.address,
          }
        : null,
      activeRequest: activeRequest
        ? {
            id: activeRequest.id,
            type: activeRequest.type,
            status: activeRequest.status,
            userNote: activeRequest.userNote,
            adminResponseNote: activeRequest.adminResponseNote,
            approvalToken: activeRequest.status === "APPROVED" ? activeRequest.approvalToken : null,
            expiresAt: activeRequest.expiresAt ? activeRequest.expiresAt.toISOString() : null,
            createdAt: activeRequest.createdAt.toISOString(),
          }
        : null,
      requestHistory: user.securityRequests.map((r) => ({
        id: r.id,
        type: r.type,
        status: r.status,
        userNote: r.userNote,
        adminResponseNote: r.adminResponseNote,
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      activeSessions: activeRefreshTokens.map((t) => ({
        id: t.id,
        ipAddress: t.ipAddress,
        userAgent: t.userAgent,
        lastUsedAt: t.lastUsedAt.toISOString(),
        createdAt: t.createdAt.toISOString(),
        isCurrent: Boolean(currentJti && t.jti === currentJti),
      })),
    },
  };
}

export async function signOutOtherDevicesAction(): Promise<{
  success?: boolean;
  activeSessions?: UserProfileData["activeSessions"];
  error?: string;
}> {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const reqHeaders = await headers();
    const ipAddress = getClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") ?? "unknown";

    await revokeAllSessions(session.userId);
    const rolled = await rollSessionForNext6Hours(session.userId, {
      ipAddress,
      userAgent,
      newFamily: true,
    });

    await writeAuditLog({
      agencyId: session.agencyId,
      userId: session.userId,
      action: "REVOKE_SESSIONS",
      entityType: "User",
      entityId: session.userId,
      after: { reason: "sign_out_other_devices", keptCurrentSession: Boolean(rolled) },
      ipAddress,
    });

    const refreshed = await getUserProfileData();
    revalidatePath("/");
    return {
      success: true,
      activeSessions: refreshed.profile?.activeSessions ?? [],
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to sign out other devices" };
  }
}

const updateProfileSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(80),
  phone: z.string().regex(/^\+?[0-9][0-9 -]{5,18}$/, "Enter a valid phone number").optional().nullable(),
  bankAccountNo: z.string().regex(/^\d{9,18}$/, "Bank account must be 9–18 digits").optional().nullable(),
  bankName: z.string().max(80, "Bank name is too long").optional().nullable(),
  ifscCode: z.string().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, "Invalid IFSC code").optional().nullable(),
});

export async function updateUserProfile(formData: FormData): Promise<{ success?: boolean; error?: string }> {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const raw = {
    name: (formData.get("name") as string)?.trim(),
    phone: (formData.get("phone") as string)?.trim() || null,
    bankAccountNo: (formData.get("bankAccountNo") as string)?.trim() || null,
    bankName: (formData.get("bankName") as string)?.trim() || null,
    ifscCode: (formData.get("ifscCode") as string)?.trim() || null,
  };

  const parsed = updateProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid form input" };
  }

  try {
    await prisma.user.update({
      where: { id: session.userId },
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone,
        bankAccountNo: parsed.data.bankAccountNo || null, // encrypted by the data layer (Level 4)
        bankName: parsed.data.bankName,
        ifscCode: parsed.data.ifscCode ? parsed.data.ifscCode.toUpperCase() : null,
      },
    });

    revalidatePath("/admin/profile");
    revalidatePath("/manager/profile");
    revalidatePath("/godown-keeper/profile");
    revalidatePath("/staff/profile");
    revalidatePath("/delivery-boy/profile");
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update profile";
    return { error: msg };
  }
}

export async function uploadProfileAvatarAction(formData: FormData): Promise<{ url?: string; error?: string }> {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const file = formData.get("avatar") as File | null;
  if (!file || !(file instanceof File) || file.size === 0) {
    return { error: "Please choose an image file to upload." };
  }

  // Max 5MB
  if (file.size > 5 * 1024 * 1024) {
    return { error: "Image file size exceeds the 5MB limit." };
  }

  try {
    // Real type from the bytes (client MIME is not trusted); re-encoded, metadata stripped.
    const checked = await checkUpload(Buffer.from(await file.arrayBuffer()), {
      allow: ["image/jpeg", "image/png", "image/webp"],
      maxBytes: 5 * MB,
      maxPx: 800,
    });
    if (!checked.ok) return { error: "Only JPG, PNG, and WebP images are allowed." };
    const buffer = checked.buffer;

    // Upload to Cloudinary
    const uploadResult = await uploadProfilePhotoToCloudinary(buffer, session.userId);

    // Fetch user to clean up previous Cloudinary asset if one exists
    const currentUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { avatarUrl: true },
    });

    if (currentUser?.avatarUrl && currentUser.avatarUrl.includes("cloudinary.com")) {
      const oldPublicId = extractCloudinaryPublicId(currentUser.avatarUrl);
      if (oldPublicId) {
        deleteFromCloudinary(oldPublicId).catch(() => {});
      }
    }

    // Update in database
    await prisma.user.update({
      where: { id: session.userId },
      data: { avatarUrl: uploadResult.url },
    });

    revalidatePath("/admin/profile");
    revalidatePath("/manager/profile");
    revalidatePath("/godown-keeper/profile");
    revalidatePath("/staff/profile");
    revalidatePath("/delivery-boy/profile");

    return { url: uploadResult.url };
  } catch (err: unknown) {
    console.error("[uploadProfileAvatarAction] Error:", err);
    return { error: "Failed to upload profile photo. Please try again." };
  }
}

export async function removeProfileAvatarAction(): Promise<{ success?: boolean; error?: string }> {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { avatarUrl: true },
    });

    if (user?.avatarUrl && user.avatarUrl.includes("cloudinary.com")) {
      const publicId = extractCloudinaryPublicId(user.avatarUrl);
      if (publicId) {
        await deleteFromCloudinary(publicId);
      }
    }

    await prisma.user.update({
      where: { id: session.userId },
      data: { avatarUrl: null, photoBase64: null },
    });

    revalidatePath("/admin/profile");
    revalidatePath("/manager/profile");
    revalidatePath("/godown-keeper/profile");
    revalidatePath("/staff/profile");
    revalidatePath("/delivery-boy/profile");

    return { success: true };
  } catch (err: unknown) {
    console.error("[removeProfileAvatarAction] Error:", err);
    return { error: "Failed to remove avatar photo" };
  }
}
