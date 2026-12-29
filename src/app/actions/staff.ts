"use server";

import { prisma } from "@/lib/prisma";
import { isMaskedValue } from "@/lib/server/crypto/field-crypto";
import { hashPin } from "@/lib/server/secret-hash";
import { getSession, revokeAllSessions, revokeAllUserTokens } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import bcrypt from "bcryptjs";
import { type Role } from "@/generated/prisma";
import { validatePassword } from "@/lib/passwordPolicy";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_AMOUNT, firstError } from "@/lib/validation/common";
import { AssignDeliveryBoyUpiSchema } from "@/lib/validation/upi";

// ── Select shape shared between create/update responses ──────────────────────
const USER_SELECT = {
  id: true, name: true, email: true, phone: true, role: true,
  customRole: true, customRoleId: true,
  isActive: true, createdAt: true, twoFactorEnabled: true,
  bankAccountNo: true, bankName: true, ifscCode: true,
  aadhaarNo: true, panNo: true, photoBase64: true,
  salaryProfile: {
    select: {
      monthlySalary: true,
      effectiveFrom: true,
      notes: true,
    }
  },
  upiAssignments: {
    select: {
      upiAccountId: true,
      isPrimary: true,
      upiAccount: {
        select: { id: true, label: true, upiId: true, provider: true, isActive: true },
      },
    },
  },
} as const;

// ── Role assignment rules (server-side; the UI dropdown is NOT enforcement) ──
/** Roles an agency ADMIN may assign. Never ADMIN or SYSTEM_ADMIN. */
const ASSIGNABLE_ROLES = ["MANAGER", "GODOWN_KEEPER", "CASHIER", "STAFF", "DELIVERY_BOY"] as const;
function isAssignableRole(r: string): r is (typeof ASSIGNABLE_ROLES)[number] {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(r);
}

/** customRoleId must belong to the caller's agency; returns the canonical name. */
async function resolveCustomRole(agencyId: string, customRoleId: string | null) {
  if (!customRoleId) return { ok: true as const, name: null };
  const cr = await prisma.customRole.findFirst({
    where: { id: customRoleId, agencyId },
    select: { name: true },
  });
  return cr ? { ok: true as const, name: cr.name } : { ok: false as const, name: null };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function str(fd: FormData, key: string): string {
  return ((fd.get(key) as string) ?? "").trim();
}
function optStr(fd: FormData, key: string): string | null {
  const v = str(fd, key);
  return v || null;
}

async function parseUpiAssignments(formData: FormData, agencyId: string) {
  if (formData.get("upiAssignmentSubmitted") !== "true") {
    return { provided: false as const, ids: [] as string[], primaryId: null as string | null };
  }
  let rawIds: unknown = [];
  try {
    rawIds = JSON.parse(String(formData.get("upiAccountIds") ?? "[]"));
  } catch {
    return { error: "Invalid UPI account assignment list." };
  }
  const parsed = AssignDeliveryBoyUpiSchema.safeParse({
    userId: "temp_check",
    upiAccountIds: Array.isArray(rawIds) ? rawIds : [],
    primaryUpiAccountId: optStr(formData, "primaryUpiAccountId"),
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const uniqueIds = Array.from(new Set(parsed.data.upiAccountIds));
  if (uniqueIds.length > 0) {
    const valid = await prisma.agencyUpiAccount.findMany({
      where: { id: { in: uniqueIds }, agencyId, isActive: true },
      select: { id: true },
    });
    if (valid.length !== uniqueIds.length) {
      return { error: "One or more selected UPI accounts are invalid or inactive." };
    }
  }
  const primaryId =
    parsed.data.primaryUpiAccountId && uniqueIds.includes(parsed.data.primaryUpiAccountId)
      ? parsed.data.primaryUpiAccountId
      : uniqueIds[0] ?? null;

  return { provided: true as const, ids: uniqueIds, primaryId };
}

/** Max stored avatar: ~1.5 MB of image bytes as base64. */
const MAX_PHOTO_CHARS = 2_000_000;
const PHOTO_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Bounds the regex checks below don't cover: lengths, salary range/date and
 * the avatar data URL (only raster images, capped size, no SVG/script URLs).
 */
function staffFieldError(fd: FormData): string | null {
  const limits: Array<[string, number, string]> = [
    ["name", 80, "Name"], ["email", 254, "Email"], ["customRole", 60, "Custom role"],
    ["bankName", 80, "Bank name"], ["salaryNotes", 500, "Salary notes"],
  ];
  for (const [key, max, label] of limits) {
    if (str(fd, key).length > max) return `${label} must be at most ${max} characters`;
  }
  const email = str(fd, "email");
  if (email && !z.email().safeParse(email).success) return "Valid email required";

  const rawSalary = str(fd, "monthlySalary");
  if (rawSalary) {
    const n = Number(rawSalary);
    if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return "Salary must be a positive number";
  }
  const eff = str(fd, "effectiveFrom");
  if (eff) {
    const d = new Date(eff);
    if (Number.isNaN(d.getTime())) return "Invalid salary effective date";
    if (Math.abs(d.getTime() - Date.now()) > 10 * 365 * 86_400_000) return "Salary effective date is out of range";
  }

  const photo = str(fd, "photoBase64");
  if (photo && (photo.length > MAX_PHOTO_CHARS || !PHOTO_RE.test(photo))) {
    return "Photo must be a PNG, JPEG, WebP or GIF image under 1.5 MB";
  }
  return null;
}

export async function createStaffUser(formData: FormData) {
  const session = await getAuthorizedSession("staff", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };

  const name     = str(formData, "name");
  const email    = str(formData, "email").toLowerCase();
  const phone    = optStr(formData, "phone");
  const role         = str(formData, "role") as Role;
  const customRole   = optStr(formData, "customRole");
  const customRoleId = optStr(formData, "customRoleId");
  const password     = str(formData, "password");
  const loginPin     = optStr(formData, "loginPin");

  // Extended profile
  const bankAccountNo = optStr(formData, "bankAccountNo");
  const bankName      = optStr(formData, "bankName");
  const ifscCode      = optStr(formData, "ifscCode");
  const aadhaarNo     = optStr(formData, "aadhaarNo");
  const panNo         = optStr(formData, "panNo");
  const photoBase64   = optStr(formData, "photoBase64");

  // Salary profile
  const monthlySalaryVal = formData.get("monthlySalary") ? Number(formData.get("monthlySalary")) : null;
  const effectiveFrom = optStr(formData, "effectiveFrom");
  const salaryNotes   = optStr(formData, "salaryNotes");

  // Validations
  const fieldError = staffFieldError(formData);
  if (fieldError) return { error: fieldError };
  if (!isAssignableRole(role)) return { error: "Invalid role" };
  const customRoleCheck = await resolveCustomRole(session.agencyId, customRoleId);
  if (!customRoleCheck.ok) return { error: "Invalid custom role" };
  if (!name || !/^[a-zA-Z\s]+$/.test(name))  return { error: "Valid name required (alphabets only)" };
  if (!email || !email.includes("@"))          return { error: "Valid email required" };
  if (phone && !/^\d{10}$/.test(phone))        return { error: "Phone must be 10 digits" };
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) return { error: pwCheck.message };
  if (loginPin && !/^\d{4,6}$/.test(loginPin)) return { error: "Security PIN must be 4 to 6 numbers only" };
  if (bankAccountNo && !/^\d{9,18}$/.test(bankAccountNo)) return { error: "Bank account must be 9–18 digits" };
  if (ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode.toUpperCase())) return { error: "Invalid IFSC code (e.g. SBIN0001234)" };
  if (aadhaarNo && !/^\d{12}$/.test(aadhaarNo))           return { error: "Aadhaar must be exactly 12 digits" };
  if (panNo && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNo.toUpperCase())) return { error: "Invalid PAN format (e.g. ABCDE1234F)" };

  if (monthlySalaryVal !== null && monthlySalaryVal <= 0) return { error: "Salary must be a positive number" };
  if (monthlySalaryVal !== null && !effectiveFrom) return { error: "Salary effective date is required when salary is set" };

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return { error: "Email already registered" };

  const upiAssign = await parseUpiAssignments(formData, session.agencyId);
  if ("error" in upiAssign) return { error: upiAssign.error };

  const hashed = await bcrypt.hash(password, 12);
  const hashedPin = loginPin ? await hashPin(loginPin) : null;

  const user = await prisma.user.create({
    data: {
      name, email, phone, role, password: hashed,
      loginPin: hashedPin,
      customRole: customRoleId ? customRoleCheck.name : customRole,
      customRoleId,
      agencyId: session.agencyId,
      bankAccountNo: bankAccountNo || null,
      bankName,
      ifscCode: ifscCode ? ifscCode.toUpperCase() : null,
      aadhaarNo: aadhaarNo || null,
      panNo: panNo ? panNo.toUpperCase() : null,
      photoBase64,
      salaryProfile: monthlySalaryVal !== null && effectiveFrom ? {
        create: {
          monthlySalary: monthlySalaryVal,
          effectiveFrom: new Date(effectiveFrom),
          notes: salaryNotes,
          agencyId: session.agencyId,
        }
      } : undefined,
      upiAssignments:
        role === "DELIVERY_BOY" && upiAssign.provided && upiAssign.ids.length > 0
          ? {
              create: upiAssign.ids.map((upiAccountId) => ({
                agencyId: session.agencyId!,
                upiAccountId,
                isPrimary: upiAccountId === upiAssign.primaryId,
                assignedById: session.userId,
              })),
            }
          : undefined,
    },
    select: USER_SELECT,
  });

  if (role === "DELIVERY_BOY" && upiAssign.provided && upiAssign.ids.length > 0) {
    await writeAuditLog({
      userId: session.userId,
      agencyId: session.agencyId,
      action: AUDIT_ACTIONS.ASSIGN_UPI_ACCOUNTS,
      entityType: "DeliveryBoyUpiAssignment",
      entityId: user.id,
      after: {
        driverName: user.name,
        upiAccountIds: upiAssign.ids,
        primaryUpiAccountId: upiAssign.primaryId,
      },
    });
  }

  return { user: user };
}

export async function updateStaffUser(formData: FormData) {
  const session = await getAuthorizedSession("staff", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };

  const id          = str(formData, "id");
  const name        = str(formData, "name");
  const email       = str(formData, "email").toLowerCase();
  const phone       = optStr(formData, "phone");
  const role        = str(formData, "role") as Role;
  const customRole   = optStr(formData, "customRole");
  const customRoleId = optStr(formData, "customRoleId");
  const newPassword = str(formData, "password");
  const newLoginPin = optStr(formData, "loginPin");

  // Extended profile
  const bankAccountNo = optStr(formData, "bankAccountNo");
  const bankName      = optStr(formData, "bankName");
  const ifscCode      = optStr(formData, "ifscCode");
  const aadhaarNo     = optStr(formData, "aadhaarNo");
  const panNo         = optStr(formData, "panNo");
  const photoBase64   = optStr(formData, "photoBase64");

  // Salary profile
  const monthlySalaryVal = formData.get("monthlySalary") ? Number(formData.get("monthlySalary")) : null;
  const effectiveFrom = optStr(formData, "effectiveFrom");
  const salaryNotes   = optStr(formData, "salaryNotes");

  if (!id)                                      return { error: "Employee ID missing" };
  const fieldError = staffFieldError(formData);
  if (fieldError) return { error: fieldError };
  if (!name || !/^[a-zA-Z\s]+$/.test(name))    return { error: "Valid name required (alphabets only)" };
  if (!email || !email.includes("@"))            return { error: "Valid email required" };
  if (phone && !/^\d{10}$/.test(phone))          return { error: "Phone must be 10 digits" };
  if (newPassword) {
    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.valid) return { error: pwCheck.message };
  }
  if (newLoginPin && !/^\d{4,6}$/.test(newLoginPin)) {
    return { error: "Security PIN must be 4 to 6 numbers only" };
  }
  // Level 4 fields reach the edit form masked ("XXXXXXXX1234"). A value sent back unchanged
  // skips validation here and is dropped by the data layer, so the stored value is kept.
  if (bankAccountNo && !isMaskedValue(bankAccountNo) && !/^\d{9,18}$/.test(bankAccountNo)) return { error: "Bank account must be 9–18 digits" };
  if (ifscCode && !isMaskedValue(ifscCode) && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode.toUpperCase())) return { error: "Invalid IFSC code" };
  if (aadhaarNo && !isMaskedValue(aadhaarNo) && !/^\d{12}$/.test(aadhaarNo))           return { error: "Aadhaar must be exactly 12 digits" };
  if (panNo && !isMaskedValue(panNo.toUpperCase()) && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNo.toUpperCase())) return { error: "Invalid PAN format" };

  if (monthlySalaryVal !== null && monthlySalaryVal <= 0) return { error: "Salary must be a positive number" };
  if (monthlySalaryVal !== null && !effectiveFrom) return { error: "Salary effective date is required when salary is set" };

  const existing = await prisma.user.findFirst({ where: { id, agencyId: session.agencyId } });
  if (!existing) return { error: "Employee not found" };
  // Role may stay as-is, otherwise it must be an assignable agency role.
  if (role !== existing.role && !isAssignableRole(role)) return { error: "Invalid role" };
  const customRoleCheck = await resolveCustomRole(session.agencyId, customRoleId);
  if (!customRoleCheck.ok) return { error: "Invalid custom role" };

  if (email !== existing.email) {
    const conflict = await prisma.user.findUnique({ where: { email } });
    if (conflict) return { error: "Email already in use by another account" };
  }

  const upiAssign = await parseUpiAssignments(formData, session.agencyId);
  if ("error" in upiAssign) return { error: upiAssign.error };

  const data: Record<string, any> = {
    name, email, phone, role,
    customRole: customRoleId ? customRoleCheck.name : customRole,
    customRoleId,
    bankAccountNo: bankAccountNo || null,
    bankName,
    ifscCode: ifscCode ? ifscCode.toUpperCase() : null,
    aadhaarNo: aadhaarNo || null,
    panNo: panNo ? panNo.toUpperCase() : null,
    photoBase64,
  };
  if (newPassword) {
    data.password = await bcrypt.hash(newPassword, 12);
    data.passwordChangedAt = new Date(); // invalidates old sessions
  }
  if (newLoginPin) {
    data.loginPin = await hashPin(newLoginPin);
  }

  // Track whether salary should be cleared (cannot use nested deleteMany on one-to-one)
  const clearSalary = !monthlySalaryVal && formData.get("monthlySalary") === "";

  if (monthlySalaryVal !== null && effectiveFrom) {
    data.salaryProfile = {
      upsert: {
        create: {
          monthlySalary: monthlySalaryVal,
          effectiveFrom: new Date(effectiveFrom),
          notes: salaryNotes,
          agencyId: session.agencyId,
        },
        update: {
          monthlySalary: monthlySalaryVal,
          effectiveFrom: new Date(effectiveFrom),
          notes: salaryNotes,
        }
      }
    };
  }
  // Note: we do NOT set salaryProfile: { delete } here — one-to-one nested delete
  // throws if no record exists. Instead we run a separate deleteMany below.

  if (upiAssign.provided) {
    const beforeAssignments = await prisma.deliveryBoyUpiAssignment.findMany({
      where: { userId: id, agencyId: session.agencyId },
      select: { upiAccountId: true, isPrimary: true },
    });
    await prisma.deliveryBoyUpiAssignment.deleteMany({
      where: { userId: id, agencyId: session.agencyId },
    });
    if (role === "DELIVERY_BOY" && upiAssign.ids.length > 0) {
      await prisma.deliveryBoyUpiAssignment.createMany({
        data: upiAssign.ids.map((upiAccountId) => ({
          agencyId: session.agencyId!,
          userId: id,
          upiAccountId,
          isPrimary: upiAccountId === upiAssign.primaryId,
          assignedById: session.userId,
        })),
      });
    }
    await writeAuditLog({
      userId: session.userId,
      agencyId: session.agencyId,
      action: AUDIT_ACTIONS.ASSIGN_UPI_ACCOUNTS,
      entityType: "DeliveryBoyUpiAssignment",
      entityId: id,
      before: { driverName: existing.name, assignments: beforeAssignments },
      after: {
        driverName: name,
        upiAccountIds: role === "DELIVERY_BOY" ? upiAssign.ids : [],
        primaryUpiAccountId: role === "DELIVERY_BOY" ? upiAssign.primaryId : null,
      },
    });
  } else if (role !== "DELIVERY_BOY" && existing.role === "DELIVERY_BOY") {
    const beforeAssignments = await prisma.deliveryBoyUpiAssignment.findMany({
      where: { userId: id, agencyId: session.agencyId },
      select: { upiAccountId: true, isPrimary: true },
    });
    await prisma.deliveryBoyUpiAssignment.deleteMany({
      where: { userId: id, agencyId: session.agencyId },
    });
    if (beforeAssignments.length > 0) {
      await writeAuditLog({
        userId: session.userId,
        agencyId: session.agencyId,
        action: AUDIT_ACTIONS.ASSIGN_UPI_ACCOUNTS,
        entityType: "DeliveryBoyUpiAssignment",
        entityId: id,
        before: { driverName: existing.name, assignments: beforeAssignments },
        after: { driverName: name, upiAccountIds: [], primaryUpiAccountId: null },
      });
    }
  }

  const user = await prisma.user.update({
    where: { id, agencyId: session.agencyId },
    data,
    select: USER_SELECT,
  });

  // Password/PIN/role/status changed by admin → kill the employee's existing sessions.
  // Access tokens are cut off too (tokensValidAfter), not only refresh tokens.
  if (newPassword || newLoginPin || role !== existing.role) {
    await revokeAllSessions(id);
  }

  // Safely clear salary profile when monthlySalary is blank —
  // deleteMany on the model itself is always safe (no-op when record doesn't exist)
  if (clearSalary) {
    await prisma.employeeSalaryProfile.deleteMany({ where: { employeeId: id } });
  }

  await writeAuditLog({
    userId: session.userId, agencyId: session.agencyId,
    action: AUDIT_ACTIONS.UPDATE_STAFF, entityType: "User", entityId: id,
    after: { name, email, role, passwordChanged: !!newPassword },
  });

  return { user: user };
}

export async function deleteStaffUser(id: string) {
  const session = await getAuthorizedSession("staff", "delete");
  if (!session || session.role !== "ADMIN" || !session.agencyId)
    return { success: false, error: "Unauthorized" };

  const user = await prisma.user.findFirst({ where: { id, agencyId: session.agencyId } });
  if (!user)              return { success: false, error: "Employee not found" };
  if (user.role === "ADMIN") return { success: false, error: "Cannot delete an admin account" };

  try {
    await prisma.user.delete({ where: { id } });
    await writeAuditLog({
      userId: session.userId, agencyId: session.agencyId,
      action: AUDIT_ACTIONS.DELETE_STAFF, entityType: "User", entityId: id,
      before: { name: user.name, email: user.email, role: user.role },
    });
    return { success: true };
  } catch {
    await prisma.user.update({ where: { id }, data: { isActive: false } });
    return { success: true, softDeleted: true };
  }
}

export async function toggleStaffStatus(id: string, isActive: boolean) {
  const session = await getAuthorizedSession("staff", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { success: false };
  if (typeof isActive !== "boolean") return { success: false };
  if (id === session.userId) return { success: false }; // cannot deactivate yourself
  await prisma.user.update({ where: { id, agencyId: session.agencyId }, data: { isActive } });
  if (!isActive) await revokeAllUserTokens(id);
  return { success: true };
}

export async function getCustomRoles() {
  const session = await getAuthorizedSession("staff", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized" };

  try {
    const customRoles = await prisma.customRole.findMany({
      where: { agencyId: session.agencyId },
      orderBy: { name: "asc" },
    });
    return { customRoles };
  } catch (error) {
    console.error("[getCustomRoles] Error:", error);
    return { error: "Failed to fetch custom roles" };
  }
}

export async function createCustomRole(name: string, baseRole: Role) {
  const session = await getAuthorizedSession("staff", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };

  const trimmedName = typeof name === "string" ? name.trim() : "";
  if (!trimmedName) return { error: "Role name cannot be empty" };
  if (trimmedName.length > 50) return { error: "Role name is too long" };
  if (!isAssignableRole(baseRole)) return { error: "Invalid base role" };

  try {
    const customRole = await prisma.customRole.create({
      data: {
        name: trimmedName,
        baseRole,
        agencyId: session.agencyId,
      },
    });
    return { customRole };
  } catch (error: any) {
    console.error("[createCustomRole] Error:", error);
    if (error.code === "P2002") {
      return { error: "A role with this name already exists in your agency" };
    }
    return { error: "Failed to create custom role" };
  }
}

export async function deleteCustomRole(customRoleId: string) {
  const session = await getAuthorizedSession("staff", "delete");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { error: "Unauthorized" };

  try {
    await prisma.$transaction([
      // Reset users assigned to this custom role back to their base role
      prisma.user.updateMany({
        where: { customRoleId, agencyId: session.agencyId },
        data: { customRole: null, customRoleId: null },
      }),
      // Remove all permission overrides for this custom role
      prisma.rolePermission.deleteMany({
        where: { agencyId: session.agencyId, role: customRoleId },
      }),
      // Delete the custom role itself
      prisma.customRole.delete({
        where: { id: customRoleId, agencyId: session.agencyId },
      }),
    ]);

    revalidatePath("/admin/staff-management");
    revalidatePath("/admin/security");
    return { success: true };
  } catch (error) {
    console.error("[deleteCustomRole] Error:", error);
    return { error: "Failed to delete custom role" };
  }
}
