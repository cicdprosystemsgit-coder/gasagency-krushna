"use server";

import { prisma } from "@/lib/prisma";
import { createTokenPair, storeRefreshToken, setAuthCookies, revokeAllUserTokens } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { AgencyStatus } from "@/generated/prisma";
import { validatePassword } from "@/lib/passwordPolicy";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { ALL_FEATURE_KEYS } from "@/lib/features";
import { headers } from "next/headers";
import { authorize } from "@/lib/server/guard";
import { getClientIp } from "@/lib/server/crypto-utils";
import { firstError, formDataToObject, id as idSchema } from "@/lib/validation/common";
import { createAgencySchema, updateAgencySchema, addAgencyUserSchema } from "@/lib/validation/system-admin";

// Role is read from the DB (not the up-to-6h-old token), so a demoted account loses access at once.
async function requireSystemAdmin() {
  const auth = await authorize({ roles: ["SYSTEM_ADMIN"], allowSystemAdmin: true });
  if (!auth.ok) throw new Error("Unauthorized");
  return auth.ctx;
}

async function auditSystem(actorId: string, action: string, entityType: string, entityId: string, after: object) {
  const ip = getClientIp(await headers());
  await writeAuditLog({ userId: actorId, agencyId: null, action, entityType, entityId, after, ipAddress: ip });
}

export async function createAgency(fd: FormData) {
  const actor = await requireSystemAdmin();
  const parsed = createAgencySchema.safeParse(formDataToObject(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };

  const {
    name, ownerName, email, phone, address, city, state, gstin, distributorCode,
    oilCompany, licenseNo, plan, notes, adminName, adminEmail, adminPhone, adminPassword, slug,
  } = parsed.data;

  if (!name || !ownerName || !email || !phone || !address || !city || !state || !slug) {
    return { error: "Agency details are incomplete" };
  }
  if (!adminName || !adminEmail || !adminPassword) {
    return { error: "Admin account details are incomplete" };
  }
  const pwCheck = validatePassword(adminPassword);
  if (!pwCheck.valid) {
    return { error: pwCheck.message };
  }

  const [agencyExists, userExists, slugExists] = await Promise.all([
    prisma.agency.findUnique({ where: { email } }),
    prisma.user.findUnique({ where: { email: adminEmail } }),
    prisma.agency.findUnique({ where: { slug } }),
  ]);
  if (agencyExists) return { error: "An agency with this email already exists" };
  if (userExists)   return { error: "Admin email is already registered" };
  if (slugExists)   return { error: "This subdomain slug is already in use" };

  const hashedPassword = await bcrypt.hash(adminPassword, 12);

  // Parse and validate feature keys
  const rawFeatures = fd.get("enabledFeatures") as string | null;
  let enabledFeatures: string[] = [];
  if (rawFeatures) {
    try {
      const features = JSON.parse(rawFeatures);
      if (Array.isArray(features)) {
        enabledFeatures = features.filter((k) => ALL_FEATURE_KEYS.includes(k));
      }
    } catch (_e) { /* ignore malformed JSON */ }
  }

  const agency = await prisma.agency.create({
    data: {
      name, ownerName, email, phone, address, city, state,
      gstin, distributorCode, oilCompany, licenseNo, plan, notes,
      slug,
      enabledFeatures,
      users: {
        create: {
          name: adminName,
          email: adminEmail,
          phone: adminPhone,
          password: hashedPassword,
          role: "ADMIN",
        },
      },
    },
    include: { users: true },
  });

  await auditSystem(actor.userId, AUDIT_ACTIONS.CREATE_AGENCY, "Agency", agency.id, { name, slug, adminEmail });
  revalidatePath("/system-admin/agencies");
  return { success: true, agencyId: agency.id };
}

export async function updateAgencyFeatures(agencyId: string, features: string[]) {
  const actor = await requireSystemAdmin();
  if (!idSchema.safeParse(agencyId).success || !Array.isArray(features)) return { error: "Invalid request" };
  const enabledFeatures = [...new Set(features.filter((k) => typeof k === "string" && ALL_FEATURE_KEYS.includes(k)))];
  await prisma.agency.update({ where: { id: agencyId }, data: { enabledFeatures } });
  await auditSystem(actor.userId, AUDIT_ACTIONS.UPDATE_AGENCY, "Agency", agencyId, { enabledFeatures });
  revalidatePath(`/system-admin/agencies/${agencyId}`);
  return { success: true };
}

export async function updateAgencyStatus(id: string, status: AgencyStatus) {
  const actor = await requireSystemAdmin();
  if (!idSchema.safeParse(id).success) return { error: "Invalid agency" };
  if (!Object.values(AgencyStatus).includes(status)) return { error: "Invalid status" };
  await prisma.agency.update({ where: { id }, data: { status } });
  await auditSystem(actor.userId, AUDIT_ACTIONS.UPDATE_AGENCY_STATUS, "Agency", id, { status });
  revalidatePath("/system-admin/agencies");
  return { success: true };
}

export async function updateAgency(id: string, fd: FormData) {
  const actor = await requireSystemAdmin();
  if (!idSchema.safeParse(id).success) return { error: "Invalid agency" };
  const parsed = updateAgencySchema.safeParse(formDataToObject(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const slug = parsed.data.slug;

  if (slug) {
    const existing = await prisma.agency.findUnique({ where: { slug } });
    if (existing && existing.id !== id) {
      return { error: "This subdomain slug is already in use" };
    }
  }

  const data = parsed.data;

  await prisma.agency.update({ where: { id }, data });
  await auditSystem(actor.userId, AUDIT_ACTIONS.UPDATE_AGENCY, "Agency", id, { name: data.name, slug: data.slug });
  revalidatePath(`/system-admin/agencies/${id}`);
  revalidatePath("/system-admin/agencies");
  return { success: true };
}

export async function addAgencyUser(agencyId: string, fd: FormData) {
  const actor = await requireSystemAdmin();
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };

  // role is an enum of agency roles: never SYSTEM_ADMIN (would bypass all tenant isolation).
  const parsed = addAgencyUserSchema.safeParse(formDataToObject(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { name, email, phone, role, password } = parsed.data;
  const agencyExists = await prisma.agency.findUnique({ where: { id: agencyId }, select: { id: true } });
  if (!agencyExists) return { error: "Agency not found" };
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) return { error: pwCheck.message };

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return { error: "Email already registered" };

  const hashed = await bcrypt.hash(password, 12);
  const created = await prisma.user.create({
    data: { name, email, phone, password: hashed, role, agencyId },
    select: { id: true },
  });
  await auditSystem(actor.userId, AUDIT_ACTIONS.CREATE_STAFF, "User", created.id, { agencyId, email, role });

  revalidatePath(`/system-admin/agencies/${agencyId}`);
  return { success: true };
}

export async function toggleAgencyUser(userId: string, isActive: boolean, agencyId: string) {
  const actor = await requireSystemAdmin();
  if (typeof isActive !== "boolean") return { error: "Invalid status" };
  if (!idSchema.safeParse(userId).success || !idSchema.safeParse(agencyId).success) return { error: "Invalid request" };
  await prisma.user.update({ where: { id: userId, agencyId }, data: { isActive } });
  await auditSystem(actor.userId, AUDIT_ACTIONS.TOGGLE_STAFF, "User", userId, { agencyId, isActive });
  if (!isActive) await revokeAllUserTokens(userId);
  revalidatePath(`/system-admin/agencies/${agencyId}`);
  return { success: true };
}

export async function getPlatformStats() {
  await requireSystemAdmin();

  const [totalAgencies, activeAgencies, totalUsers, recentAgencies] = await Promise.all([
    prisma.agency.count(),
    prisma.agency.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { role: { not: "SYSTEM_ADMIN" } } }),
    prisma.agency.findMany({
      take: 8,
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { users: true } } },
    }),
  ]);

  return { totalAgencies, activeAgencies, totalUsers, recentAgencies };
}

export async function impersonateAgency(agencyId: string) {
  const actor = await requireSystemAdmin();
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };

  // Find the admin user for this agency
  const targetUser = await prisma.user.findFirst({
    where: { agencyId, role: "ADMIN", isActive: true },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      customRole: true,
      customRoleId: true,
      agencyId: true,
      agency: { select: { slug: true } },
    },
  });

  if (!targetUser) {
    return { error: "No active admin user found for this agency to impersonate." };
  }
  if (!targetUser.agency) {
    return { error: "Agency details not found for the target user." };
  }

  const clientHeaders = await headers();
  // Trusted proxy IP (X-Real-IP from nginx), never the client-controlled first XFF hop.
  const ip = getClientIp(clientHeaders);
  const userAgent = clientHeaders.get("user-agent") || "Impersonation Session";

  const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
    id:         targetUser.id,
    email:      targetUser.email,
    name:       targetUser.name,
    role:       targetUser.role,
    customRole: targetUser.customRole,
    customRoleId: targetUser.customRoleId,
    agencyId:   targetUser.agencyId,
    agencySlug: targetUser.agency.slug,
  });

  await storeRefreshToken({
    jti:       refreshJti,
    userId:    targetUser.id,
    rawToken:  rawRefreshToken,
    ipAddress: ip,
    userAgent: `Impersonator: ${userAgent}`,
  });

  await setAuthCookies(accessToken, rawRefreshToken);

  // Impersonation hands a platform operator a tenant admin's session: always on record.
  await writeAuditLog({
    userId: actor.userId,
    agencyId: targetUser.agencyId,
    action: "IMPERSONATE_AGENCY",
    entityType: "User",
    entityId: targetUser.id,
    after: { impersonatedEmail: targetUser.email, refreshJti },
    ipAddress: ip,
  });

  // Single-domain SaaS: impersonation lands directly on /admin (no subdomain redirect)
  return { success: true, redirectUrl: "/admin" };
}

/**
 * Incident-response action: immediately invalidates all access and refresh tokens
 * for every user in an agency via User.tokensValidAfter and RefreshToken revocation.
 */
export async function emergencyRevokeAgencySessions(agencyId: string) {
  const actor = await requireSystemAdmin();
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };

  const now = new Date();
  const [usersRes, tokensRes] = await prisma.$transaction([
    prisma.user.updateMany({
      where: { agencyId },
      data: { tokensValidAfter: now },
    }),
    prisma.refreshToken.updateMany({
      where: { user: { agencyId }, isRevoked: false },
      data: { isRevoked: true, revokedAt: now },
    }),
  ]);

  await auditSystem(actor.userId, AUDIT_ACTIONS.REVOKE_SESSIONS, "Agency", agencyId, {
    revokedUsers: usersRes.count,
    revokedRefreshTokens: tokensRes.count,
  });

  revalidatePath(`/system-admin/agencies/${agencyId}`);
  return {
    success: true,
    revokedUsers: usersRes.count,
    revokedRefreshTokens: tokensRes.count,
  };
}
