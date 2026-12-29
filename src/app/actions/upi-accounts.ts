"use server";

import { authorize, toSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { firstError, id as idSchema } from "@/lib/validation/common";
import {
  AgencyUpiAccountSchema,
  AssignDeliveryBoyUpiSchema,
  UpdateAgencyUpiAccountSchema,
  UpiGlobalPolicySchema,
} from "@/lib/validation/upi";
import { syncAgencyLegacyUpiFields } from "@/lib/server/upi-accounts";
import { AUDIT_ACTIONS, writeAuditLog } from "@/lib/audit";

function revalidateAllUpiPaths() {
  revalidatePath("/admin/settings");
  revalidatePath("/admin/staff-management");
  revalidatePath("/admin/upi-collections");
  revalidatePath("/cashier/verification");
  revalidatePath("/delivery-boy");
  revalidatePath("/delivery-boy/my-deliveries");
  revalidatePath("/delivery-boy/upi-collect");
}

export async function updateUpiGlobalPolicy(data: {
  upiQrEnabled: boolean;
  upiFallbackToDefault: boolean;
}) {
  const auth = await authorize({ roles: ["ADMIN"], permission: ["branding", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsed = UpiGlobalPolicySchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };

  const before = await db.agency.findUnique({
    where: { id: session.agencyId },
    select: { upiQrEnabled: true, upiFallbackToDefault: true },
  });

  await db.agency.update({
    where: { id: session.agencyId },
    data: {
      upiQrEnabled: parsed.data.upiQrEnabled,
      upiFallbackToDefault: parsed.data.upiFallbackToDefault,
    },
  });

  await writeAuditLog({
    userId: session.userId,
    agencyId: session.agencyId,
    action: AUDIT_ACTIONS.UPDATE_UPI_POLICY,
    entityType: "Agency",
    entityId: session.agencyId,
    before: before ?? undefined,
    after: {
      upiQrEnabled: parsed.data.upiQrEnabled,
      upiFallbackToDefault: parsed.data.upiFallbackToDefault,
    },
  });

  revalidateAllUpiPaths();
  return { success: true };
}

export async function createAgencyUpiAccount(data: {
  label: string;
  upiId: string;
  merchantName: string;
  provider?: string;
  linkedPersonalAccountId?: string | null;
  isDefault?: boolean;
  isActive?: boolean;
  notes?: string | null;
}) {
  const auth = await authorize({ roles: ["ADMIN"], permission: ["branding", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsed = AgencyUpiAccountSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  if (input.linkedPersonalAccountId) {
    const bankAcc = await db.personalAccount.findFirst({
      where: { id: input.linkedPersonalAccountId, isActive: true },
      select: { id: true },
    });
    if (!bankAcc) return { error: "Selected bank/agency account was not found." };
  }

  try {
    const existingCount = await db.agencyUpiAccount.count();
    const shouldBeDefault = input.isDefault || existingCount === 0;

    if (shouldBeDefault) {
      await db.agencyUpiAccount.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    const account = await db.agencyUpiAccount.create({
      data: {
        agencyId: session.agencyId,
        label: input.label,
        upiId: input.upiId,
        merchantName: input.merchantName,
        provider: input.provider,
        linkedPersonalAccountId: input.linkedPersonalAccountId,
        isDefault: shouldBeDefault,
        isActive: input.isActive,
        notes: input.notes,
      },
      include: {
        linkedPersonalAccount: { select: { id: true, name: true, bankName: true } },
      },
    });

    await syncAgencyLegacyUpiFields(db, session.agencyId);

    await writeAuditLog({
      userId: session.userId,
      agencyId: session.agencyId,
      action: AUDIT_ACTIONS.CREATE_UPI_ACCOUNT,
      entityType: "AgencyUpiAccount",
      entityId: account.id,
      after: {
        label: account.label,
        upiId: account.upiId,
        merchantName: account.merchantName,
        provider: account.provider,
        linkedPersonalAccountId: account.linkedPersonalAccountId,
        isDefault: account.isDefault,
        isActive: account.isActive,
      },
    });

    revalidateAllUpiPaths();
    return { account };
  } catch (e) {
    const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
    if (code === "P2002") {
      return { error: "This UPI ID is already added to your agency." };
    }
    console.error("[createAgencyUpiAccount]", e);
    return { error: "Failed to add UPI / Merchant account." };
  }
}

export async function updateAgencyUpiAccount(data: {
  id: string;
  label: string;
  upiId: string;
  merchantName: string;
  provider?: string;
  linkedPersonalAccountId?: string | null;
  isDefault?: boolean;
  isActive?: boolean;
  notes?: string | null;
}) {
  const auth = await authorize({ roles: ["ADMIN"], permission: ["branding", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsed = UpdateAgencyUpiAccountSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;

  const existing = await db.agencyUpiAccount.findFirst({
    where: { id: input.id },
    select: {
      id: true,
      label: true,
      upiId: true,
      merchantName: true,
      provider: true,
      linkedPersonalAccountId: true,
      isDefault: true,
      isActive: true,
    },
  });
  if (!existing) return { error: "UPI account not found." };

  if (input.linkedPersonalAccountId) {
    const bankAcc = await db.personalAccount.findFirst({
      where: { id: input.linkedPersonalAccountId, isActive: true },
      select: { id: true },
    });
    if (!bankAcc) return { error: "Selected bank/agency account was not found." };
  }

  try {
    const makeDefault = input.isDefault && input.isActive;
    if (makeDefault) {
      await db.agencyUpiAccount.updateMany({
        where: { id: { not: input.id }, isDefault: true },
        data: { isDefault: false },
      });
    }

    const account = await db.agencyUpiAccount.update({
      where: { id: input.id },
      data: {
        label: input.label,
        upiId: input.upiId,
        merchantName: input.merchantName,
        provider: input.provider,
        linkedPersonalAccountId: input.linkedPersonalAccountId,
        isDefault: makeDefault,
        isActive: input.isActive,
        notes: input.notes,
      },
      include: {
        linkedPersonalAccount: { select: { id: true, name: true, bankName: true } },
      },
    });

    await syncAgencyLegacyUpiFields(db, session.agencyId);

    await writeAuditLog({
      userId: session.userId,
      agencyId: session.agencyId,
      action: AUDIT_ACTIONS.UPDATE_UPI_ACCOUNT,
      entityType: "AgencyUpiAccount",
      entityId: account.id,
      before: existing,
      after: {
        label: account.label,
        upiId: account.upiId,
        merchantName: account.merchantName,
        provider: account.provider,
        linkedPersonalAccountId: account.linkedPersonalAccountId,
        isDefault: account.isDefault,
        isActive: account.isActive,
      },
    });

    revalidateAllUpiPaths();
    return { account };
  } catch (e) {
    const code = typeof e === "object" && e !== null ? (e as { code?: string }).code : undefined;
    if (code === "P2002") {
      return { error: "Another UPI account in your agency already uses this UPI ID." };
    }
    console.error("[updateAgencyUpiAccount]", e);
    return { error: "Failed to update UPI / Merchant account." };
  }
}

export async function deleteAgencyUpiAccount(accountId: string) {
  const auth = await authorize({ roles: ["ADMIN"], permission: ["branding", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsedId = idSchema.safeParse(accountId);
  if (!parsedId.success) return { error: "Invalid UPI account ID." };

  const existing = await db.agencyUpiAccount.findFirst({
    where: { id: parsedId.data },
    select: {
      id: true,
      label: true,
      upiId: true,
      merchantName: true,
      provider: true,
      isDefault: true,
      isActive: true,
    },
  });
  if (!existing) return { error: "UPI account not found." };

  await db.agencyUpiAccount.delete({ where: { id: existing.id } });
  await syncAgencyLegacyUpiFields(db, session.agencyId);

  await writeAuditLog({
    userId: session.userId,
    agencyId: session.agencyId,
    action: AUDIT_ACTIONS.DELETE_UPI_ACCOUNT,
    entityType: "AgencyUpiAccount",
    entityId: existing.id,
    before: existing,
  });

  revalidateAllUpiPaths();
  return { success: true };
}

export async function assignDeliveryBoyUpiAccounts(data: {
  userId: string;
  upiAccountIds: string[];
  primaryUpiAccountId?: string | null;
}) {
  const auth = await authorize({ roles: ["ADMIN"], permission: ["staff", "update"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);
  const db = auth.ctx.db;

  const parsed = AssignDeliveryBoyUpiSchema.safeParse(data ?? {});
  if (!parsed.success) return { error: firstError(parsed.error) };
  const input = parsed.data;
  const uniqueAccountIds = Array.from(new Set(input.upiAccountIds));

  const driver = await db.user.findFirst({
    where: { id: input.userId, role: "DELIVERY_BOY" },
    select: { id: true, name: true },
  });
  if (!driver) return { error: "Delivery boy not found in your agency." };

  if (uniqueAccountIds.length > 0) {
    const validAccounts = await db.agencyUpiAccount.findMany({
      where: { id: { in: uniqueAccountIds }, isActive: true },
      select: { id: true },
    });
    if (validAccounts.length !== uniqueAccountIds.length) {
      return { error: "One or more selected UPI accounts are inactive or invalid." };
    }
  }

  const beforeAssignments = await db.deliveryBoyUpiAssignment.findMany({
    where: { userId: driver.id },
    select: { upiAccountId: true, isPrimary: true },
  });

  const primaryId =
    input.primaryUpiAccountId && uniqueAccountIds.includes(input.primaryUpiAccountId)
      ? input.primaryUpiAccountId
      : uniqueAccountIds[0] ?? null;

  await db.deliveryBoyUpiAssignment.deleteMany({
    where: { userId: driver.id },
  });

  if (uniqueAccountIds.length > 0) {
    await db.deliveryBoyUpiAssignment.createMany({
      data: uniqueAccountIds.map((upiAccountId) => ({
        agencyId: session.agencyId,
        userId: driver.id,
        upiAccountId,
        isPrimary: upiAccountId === primaryId,
        assignedById: session.userId,
      })),
    });
  }

  await writeAuditLog({
    userId: session.userId,
    agencyId: session.agencyId,
    action: AUDIT_ACTIONS.ASSIGN_UPI_ACCOUNTS,
    entityType: "DeliveryBoyUpiAssignment",
    entityId: driver.id,
    before: {
      driverName: driver.name,
      assignments: beforeAssignments,
    },
    after: {
      driverName: driver.name,
      upiAccountIds: uniqueAccountIds,
      primaryUpiAccountId: primaryId,
    },
  });

  revalidateAllUpiPaths();
  return { success: true };
}
