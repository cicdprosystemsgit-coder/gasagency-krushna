"use server";

import { prisma } from "@/lib/prisma";
import { PersonalAccountType } from "@/generated/prisma";
import { revalidatePath } from "next/cache";
import { recalculateAccountBalance } from "@/lib/server/account-balance";
import { requireAuth } from "@/lib/server/guard";
import { decryptAccountPii, encryptIfConfigured } from "@/lib/encryption";
import { firstError } from "@/lib/validation/common";
import { PersonalAccountSchema, PersonalAccountUpdateSchema } from "@/lib/validation/accounts";

async function requireAdmin() {
  const ctx = await requireAuth({ roles: ["ADMIN"], permission: ["personalAccounts", "read"] });
  return { agencyId: ctx.agencyId, userId: ctx.userId };
}

export async function createPersonalAccount(data: {
  name: string;
  accountType: PersonalAccountType;
  bankName?: string;
  accountNo?: string;
  ifscCode?: string;
  openingBalance: number;
  isAgencyAccount?: boolean;
  color?: string;
  notes?: string;
}) {
  try {
    const ctx = await requireAuth({ roles: ["ADMIN"], permission: ["personalAccounts", "create"] });
    const { agencyId, userId } = ctx;

    const parsed = PersonalAccountSchema.safeParse(data);
    if (!parsed.success) return { error: firstError(parsed.error) };
    const input = parsed.data;

    const account = await prisma.personalAccount.create({
      data: {
        agencyId,
        ownerId: userId,
        name: input.name,
        accountType: input.accountType as PersonalAccountType,
        bankName: input.bankName,
        accountNo: encryptIfConfigured(input.accountNo),
        ifscCode: encryptIfConfigured(input.ifscCode),
        openingBalance: input.openingBalance,
        currentBalance: input.openingBalance, // Initial current balance is opening balance
        isAgencyAccount: !!input.isAgencyAccount,
        color: input.color,
        notes: input.notes,
        isActive: true,
      },
    });

    revalidatePath("/admin/accounts");
    revalidatePath("/admin/accounts/agency-account");
    return { success: true, account: decryptAccountPii(account) };
  } catch (error: unknown) {
    console.error("[createPersonalAccount]", error);
    return { error: error instanceof Error && error.name === "AuthError" ? error.message : "Failed to create account" };
  }
}

export async function updatePersonalAccount(
  id: string,
  data: {
    name: string;
    bankName?: string;
    accountNo?: string;
    ifscCode?: string;
    openingBalance: number;
    isAgencyAccount?: boolean;
    color?: string;
    notes?: string;
    isActive?: boolean;
  }
) {
  try {
    const ctx = await requireAuth({ roles: ["ADMIN"], permission: ["personalAccounts", "update"] });
    const { agencyId } = ctx;

    const parsed = PersonalAccountUpdateSchema.safeParse(data);
    if (!parsed.success) return { error: firstError(parsed.error) };
    const input = parsed.data;

    const existingAccount = await prisma.personalAccount.findFirst({
      where: { id, agencyId },
    });
    if (!existingAccount) return { error: "Account not found" };

    const account = await prisma.personalAccount.update({
      where: { id, agencyId },
      data: {
        name: input.name,
        bankName: input.bankName,
        accountNo: encryptIfConfigured(input.accountNo),
        ifscCode: encryptIfConfigured(input.ifscCode),
        openingBalance: input.openingBalance,
        isAgencyAccount: input.isAgencyAccount !== undefined ? !!input.isAgencyAccount : existingAccount.isAgencyAccount,
        color: input.color,
        notes: input.notes,
        isActive: input.isActive !== undefined ? input.isActive : existingAccount.isActive,
      },
    });

    // Recalculate balance if opening balance has changed
    if (input.openingBalance !== existingAccount.openingBalance) {
      await recalculateAccountBalance(id);
    }

    revalidatePath("/admin/accounts");
    revalidatePath("/admin/accounts/agency-account");
    revalidatePath(`/admin/accounts/${id}`);
    return { success: true, account: decryptAccountPii(account) };
  } catch (error: unknown) {
    console.error("[updatePersonalAccount]", error);
    return { error: error instanceof Error && error.name === "AuthError" ? error.message : "Failed to update account" };
  }
}

export async function deletePersonalAccount(id: string) {
  try {
    const ctx = await requireAuth({ roles: ["ADMIN"], permission: ["personalAccounts", "delete"] });
    const { agencyId } = ctx;

    // Soft delete by setting isActive to false
    const account = await prisma.personalAccount.update({
      where: { id, agencyId },
      data: { isActive: false },
    });

    revalidatePath("/admin/accounts");
    return { success: true, account: decryptAccountPii(account) };
  } catch (error: unknown) {
    console.error("[deletePersonalAccount]", error);
    return { error: error instanceof Error && error.name === "AuthError" ? error.message : "Failed to delete account" };
  }
}

export async function getPersonalAccounts() {
  try {
    const { agencyId } = await requireAdmin();

    const accounts = await prisma.personalAccount.findMany({
      where: { agencyId, isActive: true },
      orderBy: { createdAt: "desc" },
    });

    return { accounts: accounts.map(decryptAccountPii) };
  } catch (error: unknown) {
    console.error("[getPersonalAccounts]", error);
    return { error: error instanceof Error && error.name === "AuthError" ? error.message : "Failed to fetch accounts" };
  }
}

export async function getPersonalAccountById(id: string) {
  try {
    const { agencyId } = await requireAdmin();

    const account = await prisma.personalAccount.findFirst({
      where: { id, agencyId },
    });

    if (!account) return { error: "Account not found" };
    return { account: decryptAccountPii(account) };
  } catch (error: unknown) {
    console.error("[getPersonalAccountById]", error);
    return { error: error instanceof Error && error.name === "AuthError" ? error.message : "Failed to fetch account" };
  }
}
