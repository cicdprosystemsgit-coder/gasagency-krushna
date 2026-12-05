"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { type CompanyPayment } from "@/generated/prisma";
import { revalidatePath } from "next/cache";
import { syncCompanyPaymentToPersonalAccount, removeCompanyPaymentSync } from "@/lib/server/agency-account-sync";
import { formDataToObject, firstError } from "@/lib/validation/common";
import { CompanyPaymentSchema } from "@/lib/validation/transactions";

/** Validates the form and checks the linked product belongs to the agency. */
async function parseCompanyPayment(formData: FormData, agencyId: string) {
  const parsed = CompanyPaymentSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  if (parsed.data.productId && !(await assertOwned({ agencyId }, "product", parsed.data.productId))) {
    return { error: "Product not found" };
  }
  return parsed.data;
}

export async function getCompanyPayments(filters?: {
  from?: string;
  to?: string;
  productId?: string;
  oilCompany?: string;
}) {
  const session = await getAuthorizedSession("companyPayments", "read");
  if (!session || !session.agencyId) return { error: "Unauthorized", payments: [] };

  const where: any = { agencyId: session.agencyId };

  if (filters?.from || filters?.to) {
    where.date = {};
    if (filters.from) where.date.gte = new Date(filters.from);
    if (filters.to) where.date.lte = new Date(filters.to);
  }

  if (filters?.productId && filters.productId !== "ALL") {
    where.productId = filters.productId;
  }

  if (filters?.oilCompany && filters.oilCompany !== "ALL") {
    where.oilCompany = filters.oilCompany;
  }

  const payments = await prisma.companyPayment.findMany({
    where,
    orderBy: { date: "desc" },
    include: {
      product: { select: { name: true } },
      addedBy: { select: { name: true } },
    },
  });

  return { payments };
}

export async function createCompanyPayment(formData: FormData): Promise<{ payment?: CompanyPayment; error?: string }> {
  const session = await getAuthorizedSession("companyPayments", "create");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const input = await parseCompanyPayment(formData, session.agencyId);
  if ("error" in input) return { error: input.error };
  const { date, amount, paymentMode, referenceNo, invoiceNo, productId, qtyCylinders, oilCompany, description } = input;

  try {
    const payment = await prisma.companyPayment.create({
      data: {
        date,
        amount,
        paymentMode,
        referenceNo,
        invoiceNo,
        productId,
        qtyCylinders,
        oilCompany,
        description,
        agencyId: session.agencyId,
        addedById: session.userId,
      },
    });

    // Auto-sync to Agency Personal Account
    await syncCompanyPaymentToPersonalAccount(payment.id);

    revalidatePath("/admin/company-payments");
    revalidatePath("/admin/assets");
    return { payment };
  } catch (err: any) {
    console.error("createCompanyPayment error:", err);
    return { error: "Failed to record payment" };
  }
}

export async function updateCompanyPayment(id: string, formData: FormData): Promise<{ payment?: CompanyPayment; error?: string }> {
  const session = await getAuthorizedSession("companyPayments", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const input = await parseCompanyPayment(formData, session.agencyId);
  if ("error" in input) return { error: input.error };
  const { date, amount, paymentMode, referenceNo, invoiceNo, productId, qtyCylinders, oilCompany, description } = input;

  try {
    const payment = await prisma.companyPayment.update({
      where: { id, agencyId: session.agencyId },
      data: {
        date,
        amount,
        paymentMode,
        referenceNo,
        invoiceNo,
        productId,
        qtyCylinders,
        oilCompany,
        description,
      },
    });

    // Update synced Agency Personal Account Transaction
    await syncCompanyPaymentToPersonalAccount(payment.id);

    revalidatePath("/admin/company-payments");
    revalidatePath("/admin/assets");
    return { payment };
  } catch (err: any) {
    console.error("updateCompanyPayment error:", err);
    return { error: "Failed to update payment" };
  }
}

export async function deleteCompanyPayment(id: string): Promise<{ success: boolean; error?: string }> {
  const session = await getAuthorizedSession("companyPayments", "delete");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    // Remove synced Agency Personal Account transactions first
    await removeCompanyPaymentSync(id);

    await prisma.companyPayment.delete({
      where: { id, agencyId: session.agencyId },
    });

    revalidatePath("/admin/company-payments");
    revalidatePath("/admin/assets");
    return { success: true };
  } catch (err: any) {
    console.error("deleteCompanyPayment error:", err);
    return { success: false, error: "Failed to delete payment" };
  }
}
