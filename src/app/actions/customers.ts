"use server";

import { prisma } from "@/lib/prisma";
import { customerEncryptedSearch } from "@/lib/server/crypto/search";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { checkPermission } from "@/lib/rbac";
import { firstError, formDataToObject } from "@/lib/validation/common";
import { CustomerSchema, customerRuleError } from "@/lib/validation/customers";
import { generatePortalToken } from "@/lib/server/crypto-utils";

function uniqueCustomerErrorMessage(e: unknown): string | null {
  const err = e as { code?: string; message?: string; meta?: { target?: string[] | string } };
  const msg = err?.message ?? "";
  const isUnique = err?.code === "P2002" || msg.includes("Unique constraint") || msg.includes("unique");
  if (!isUnique) return null;
  const target = Array.isArray(err?.meta?.target) ? err.meta.target.join(",") : String(err?.meta?.target ?? msg);
  if (target.includes("customerCode")) {
    return "A customer with this consumer / registration number already exists in your agency.";
  }
  if (target.includes("phone")) {
    return "A customer with this phone number already exists.";
  }
  return "A customer with this consumer number or phone already exists.";
}

const REVALIDATE_PATHS = [
  "/admin/customer-management",
  "/manager/customer-management",
  "/staff/customer-management",
];

function revalidateAll() {
  REVALIDATE_PATHS.forEach((p) => revalidatePath(p));
}

export async function createCustomer(formData: FormData) {
  try {
    const session = await getAuthorizedSession("customers", "create");
    if (!session || !session.agencyId)
      return { error: "Unauthorized" };

    const isAllowed = await checkPermission(session.userId, "customers", "create");
    if (!isAllowed) return { error: "Access Denied: You do not have permission to create customers." };

    const parsed = CustomerSchema.safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { name, phone, address, areaRoute, type, customerCode, email, gstNumber, contactPerson, businessType } = parsed.data;
    const ruleError = customerRuleError(type, parsed.data);
    if (ruleError) return { error: ruleError };

    const normalizedCode = customerCode ? customerCode.toUpperCase() : null;

    const customer = await prisma.customer.create({
      data: {
        name,
        phone,
        address,
        areaRoute,
        type,
        customerCode: normalizedCode,
        portalToken: generatePortalToken(),
        email,
        gstNumber,
        contactPerson,
        businessType,
        agencyId: session.agencyId,
        isDeleted: false,
        isActive: true,
      },
    });

    revalidateAll();
    return { customer };
  } catch (e: unknown) {
    console.error("[createCustomer]", e);
    const uniqueMsg = uniqueCustomerErrorMessage(e);
    if (uniqueMsg) return { error: uniqueMsg };
    return { error: "Failed to create customer. Please try again." };
  }
}

export async function updateCustomer(id: string, formData: FormData) {
  try {
    const session = await getAuthorizedSession("customers", "update");
    if (!session || !session.agencyId)
      return { error: "Unauthorized" };

    const isAllowed = await checkPermission(session.userId, "customers", "update");
    if (!isAllowed) return { error: "Access Denied: You do not have permission to update customers." };

    // `type` is not editable here: the stored type decides the required fields.
    const parsed = CustomerSchema.omit({ type: true }).safeParse(formDataToObject(formData));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const { name, phone, address, areaRoute, customerCode, email, gstNumber, contactPerson, businessType } = parsed.data;

    const existing = await prisma.customer.findFirst({
      where: { id, agencyId: session.agencyId },
      select: { type: true },
    });
    if (!existing) return { error: "Customer not found or unauthorized." };

    const ruleError = customerRuleError(existing.type, { ...parsed.data, type: existing.type });
    if (ruleError) return { error: ruleError };

    const normalizedCode = customerCode ? customerCode.toUpperCase() : null;

    const customer = await prisma.customer.update({
      where: { id, agencyId: session.agencyId },
      data: { name, phone, address, areaRoute, customerCode: normalizedCode, email, gstNumber, contactPerson, businessType },
    });

    revalidateAll();
    return { customer };
  } catch (e) {
    console.error("[updateCustomer]", e);
    const uniqueMsg = uniqueCustomerErrorMessage(e);
    if (uniqueMsg) return { error: uniqueMsg };
    return { error: "Failed to update customer." };
  }
}

export async function toggleCustomerStatus(id: string) {
  try {
    const session = await getAuthorizedSession("customers", "update");
    if (!session || !session.agencyId)
      return { error: "Unauthorized" };

    const isAllowed = await checkPermission(session.userId, "customers", "update");
    if (!isAllowed) return { error: "Access Denied: You do not have permission to modify customer status." };

    const existing = await prisma.customer.findFirst({ where: { id, agencyId: session.agencyId } });
    if (!existing) return { error: "Customer not found" };

    const customer = await prisma.customer.update({
      where: { id },
      data: { isActive: !existing.isActive },
    });

    revalidateAll();
    return { customer };
  } catch (e) {
    console.error("[toggleCustomerStatus]", e);
    return { error: "Failed to update customer status." };
  }
}

// ── Soft Delete (1st step delete -> moves to Trash) ───────────────────────────
export async function deleteCustomer(id: string) {
  try {
    const session = await getAuthorizedSession("customers", "delete");
    if (!session || !session.agencyId)
      return { error: "Unauthorized" };

    const isAllowed = session.role === "ADMIN" || (await checkPermission(session.userId, "customers", "delete"));
    if (!isAllowed) return { error: "Access Denied: You do not have permission to delete customers." };

    const existing = await prisma.customer.findFirst({ where: { id, agencyId: session.agencyId } });
    if (!existing) return { error: "Customer not found" };

    const cleanName = existing.name.replace(/\s*\(Deleted\)$/i, "").trim();
    const deletedName = `${cleanName} (Deleted)`;

    await prisma.customer.update({
      where: { id },
      data: {
        name: deletedName,
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    revalidateAll();
    return { success: true };
  } catch (e) {
    console.error("[deleteCustomer]", e);
    return { error: "Failed to delete customer." };
  }
}

export async function deleteSelectedCustomers(ids: string[]) {
  try {
    const session = await getAuthorizedSession("customers", "delete");
    if (!session || !session.agencyId) return { error: "Unauthorized" };

    const isAllowed = session.role === "ADMIN" || (await checkPermission(session.userId, "customers", "delete"));
    if (!isAllowed) return { error: "Access Denied: You do not have permission to delete customers." };

    if (!ids || ids.length === 0) return { error: "No customers selected." };

    const customers = await prisma.customer.findMany({
      where: {
        id: { in: ids },
        agencyId: session.agencyId,
      },
    });

    for (const c of customers) {
      const cleanName = c.name.replace(/\s*\(Deleted\)$/i, "").trim();
      await prisma.customer.update({
        where: { id: c.id },
        data: {
          name: `${cleanName} (Deleted)`,
          isActive: false,
          isDeleted: true,
          deletedAt: new Date(),
        },
      });
    }

    revalidateAll();
    return { success: true, count: customers.length };
  } catch (e: unknown) {
    console.error("[deleteSelectedCustomers]", e);
    return { error: "Failed to delete selected customers." };
  }
}

export async function deleteAllCustomers(type: "DOMESTIC" | "COMMERCIAL" | "ALL" = "ALL") {
  try {
    const session = await getAuthorizedSession("customers", "delete");
    if (!session || !session.agencyId) return { error: "Unauthorized" };

    const isAllowed = session.role === "ADMIN" || (await checkPermission(session.userId, "customers", "delete"));
    if (!isAllowed) return { error: "Access Denied: You do not have permission to delete customers." };

    const where: any = {
      agencyId: session.agencyId,
      isDeleted: false,
    };
    if (type !== "ALL") {
      where.type = type;
    }

    const customers = await prisma.customer.findMany({ where, select: { id: true, name: true } });

    for (const c of customers) {
      const cleanName = c.name.replace(/\s*\(Deleted\)$/i, "").trim();
      await prisma.customer.update({
        where: { id: c.id },
        data: {
          name: `${cleanName} (Deleted)`,
          isActive: false,
          isDeleted: true,
          deletedAt: new Date(),
        },
      });
    }

    revalidateAll();
    return { success: true, count: customers.length };
  } catch (e: unknown) {
    console.error("[deleteAllCustomers]", e);
    return { error: "Failed to delete customers." };
  }
}

// ── Restore / Recover Customer ────────────────────────────────────────────────
export async function recoverCustomer(id: string) {
  try {
    const session = await getAuthorizedSession("customers", "update");
    if (!session || !session.agencyId) return { error: "Unauthorized" };

    const isAllowed = session.role === "ADMIN" || (await checkPermission(session.userId, "customers", "update"));
    if (!isAllowed) return { error: "Access Denied" };

    const existing = await prisma.customer.findFirst({
      where: { id, agencyId: session.agencyId },
    });
    if (!existing) return { error: "Customer not found." };

    const cleanName = existing.name.replace(/\s*\(Deleted\)$/i, "").trim();

    const customer = await prisma.customer.update({
      where: { id },
      data: {
        name: cleanName,
        isActive: true,
        isDeleted: false,
        deletedAt: null,
      },
    });

    revalidateAll();
    return { success: true, customer };
  } catch (e) {
    console.error("[recoverCustomer]", e);
    return { error: "Failed to restore customer." };
  }
}

export async function recoverSelectedCustomers(ids: string[]) {
  try {
    const session = await getAuthorizedSession("customers", "update");
    if (!session || !session.agencyId) return { error: "Unauthorized" };

    const isAllowed = session.role === "ADMIN" || (await checkPermission(session.userId, "customers", "update"));
    if (!isAllowed) return { error: "Access Denied" };

    if (!ids || ids.length === 0) return { error: "No customers selected." };

    const customers = await prisma.customer.findMany({
      where: { id: { in: ids }, agencyId: session.agencyId },
    });

    for (const c of customers) {
      const cleanName = c.name.replace(/\s*\(Deleted\)$/i, "").trim();
      await prisma.customer.update({
        where: { id: c.id },
        data: {
          name: cleanName,
          isActive: true,
          isDeleted: false,
          deletedAt: null,
        },
      });
    }

    revalidateAll();
    return { success: true, count: customers.length };
  } catch (e) {
    console.error("[recoverSelectedCustomers]", e);
    return { error: "Failed to restore selected customers." };
  }
}

// ── Linked History & Unlink System ───────────────────────────────────────────
export async function getCustomerLinkedHistory(customerId: string) {
  try {
    // Server-side authorization (fresh DB role/agency + RBAC overrides).
    const auth = await authorize({ permission: ["customers", "read"] });
    if (!auth.ok) return { error: auth.error, records: [], totalCount: 0 };
    const session = toSession(auth.ctx);
    if (!customerId) return { error: "Customer ID is required", records: [], totalCount: 0 };

    const customer = await prisma.customer.findFirst({
      where: { id: customerId, agencyId: session.agencyId },
      select: { id: true, name: true, phone: true, type: true },
    });
    if (!customer) return { error: "Customer not found", records: [], totalCount: 0 };

    const [deliveries, sales, creditEntries, officeTransactions, receipts, complaints, regulators, gstInvoices] =
      await Promise.all([
        prisma.deliveryRecord.findMany({
          where: { customerId, agencyId: session.agencyId },
          include: { product: { select: { name: true } } },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.commercialSale.findMany({
          where: { customerId, agencyId: session.agencyId },
          include: { product: { select: { name: true } } },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.creditLedgerEntry.findMany({
          where: { customerId, agencyId: session.agencyId },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.officeTransaction.findMany({
          where: { customerId, agencyId: session.agencyId },
          include: { product: { select: { name: true } } },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.paymentReceipt.findMany({
          where: { customerId, agencyId: session.agencyId },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.customerComplaint.findMany({
          where: { customerId, agencyId: session.agencyId },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.regulatorRecord.findMany({
          where: { customerId, agencyId: session.agencyId },
          orderBy: { issuedAt: "desc" },
          take: 50,
        }),
        prisma.gstInvoice.findMany({
          where: { customerId, agencyId: session.agencyId },
          orderBy: { date: "desc" },
          take: 50,
        }),
      ]);

    const records = [
      ...deliveries.map((d) => ({
        id: d.id,
        type: "delivery" as const,
        typeName: "Delivery Record",
        date: d.date.toISOString(),
        details: `Product: ${d.product?.name || d.productName || "Cylinder"} · Mode: ${d.paymentMode} · Status: ${d.status}`,
        amountOrQty: `Delivered: ${d.deliveredQty} pcs · Cash: ₹${d.cashCollected}`,
      })),
      ...sales.map((s) => ({
        id: s.id,
        type: "sale" as const,
        typeName: "Commercial Sale",
        date: s.date.toISOString(),
        details: `Product: ${s.product?.name || s.productName || "Cylinder"} · Rate: ₹${s.rate}`,
        amountOrQty: `Qty: ${s.qty} · Total: ₹${s.amount}`,
      })),
      ...creditEntries.map((ce) => ({
        id: ce.id,
        type: "credit" as const,
        typeName: "Credit / Udhaari Ledger",
        date: ce.date.toISOString(),
        details: `${ce.type}: ${ce.description || "Credit ledger entry"}`,
        amountOrQty: `₹${ce.amount}`,
      })),
      ...officeTransactions.map((ot) => ({
        id: ot.id,
        type: "office" as const,
        typeName: "Office Transaction",
        date: ot.date.toISOString(),
        details: `${ot.type}: ${ot.description || "Office counter entry"} ${ot.product?.name ? `(${ot.product.name})` : ""}`,
        amountOrQty: `Qty: ${ot.qty} · ₹${ot.amount}`,
      })),
      ...receipts.map((r) => ({
        id: r.id,
        type: "receipt" as const,
        typeName: "Payment Receipt",
        date: r.date.toISOString(),
        details: `Receipt #${r.receiptNo} · Mode: ${r.paymentMode} ${r.utrNo ? `· Ref: ${r.utrNo}` : ""}`,
        amountOrQty: `₹${r.amount}`,
      })),
      ...complaints.map((c) => ({
        id: c.id,
        type: "complaint" as const,
        typeName: "Customer Complaint",
        date: c.createdAt.toISOString(),
        details: `Category: ${c.category} · Status: ${c.status} · ${c.description.substring(0, 40)}...`,
        amountOrQty: c.status,
      })),
      ...regulators.map((rg) => ({
        id: rg.id,
        type: "regulator" as const,
        typeName: "Regulator Record",
        date: rg.issuedAt.toISOString(),
        details: `Regulator #${rg.regulatorNo} · Status: ${rg.status}`,
        amountOrQty: rg.status,
      })),
      ...gstInvoices.map((inv) => ({
        id: inv.id,
        type: "invoice" as const,
        typeName: "GST Invoice",
        date: inv.date.toISOString(),
        details: `Invoice #${inv.invoiceNo} · Status: ${inv.status}`,
        amountOrQty: `₹${inv.total}`,
      })),
    ];

    records.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      customerId: customer.id,
      customerName: customer.name,
      totalCount: records.length,
      records,
    };
  } catch (err: any) {
    console.error("[getCustomerLinkedHistory]", err);
    return { error: err?.message || "Failed to fetch linked records", records: [], totalCount: 0 };
  }
}

async function getOrCreateArchivedCustomer(agencyId: string, baseName: string, baseCustomer?: any) {
  const clean = baseName.replace(/\s*\(Deleted\)$/i, "").replace(/\s*\(Permanently Deleted\)$/i, "").trim();
  const archivedName = `${clean} (Permanently Deleted)`;

  let archived = await prisma.customer.findFirst({
    where: {
      agencyId,
      name: archivedName,
    },
  });

  if (!archived) {
    archived = await prisma.customer.create({
      data: {
        agencyId,
        name: archivedName,
        phone: baseCustomer?.phone ? `${baseCustomer.phone}-ARCHIVED-${Date.now()}` : `ARCHIVED-${Date.now()}`,
        address: baseCustomer?.address ?? null,
        type: baseCustomer?.type ?? "DOMESTIC",
        customerCode: baseCustomer?.customerCode ? `${baseCustomer.customerCode}-DEL-${Date.now()}` : null,
        portalToken: generatePortalToken(),
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
      },
    });
  }

  return archived;
}

export async function unlinkCustomerRecord(
  type: "delivery" | "sale" | "credit" | "office" | "receipt" | "complaint" | "regulator" | "invoice",
  id: string
): Promise<{ success: boolean; error?: string }> {
  const session = await getAuthorizedSession("customers", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    if (type === "delivery") {
      const rec = await prisma.deliveryRecord.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.deliveryRecord.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "sale") {
      const rec = await prisma.commercialSale.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.commercialSale.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "credit") {
      const rec = await prisma.creditLedgerEntry.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.creditLedgerEntry.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "office") {
      const rec = await prisma.officeTransaction.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.officeTransaction.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "receipt") {
      const rec = await prisma.paymentReceipt.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.paymentReceipt.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "complaint") {
      const rec = await prisma.customerComplaint.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.customerComplaint.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "regulator") {
      const rec = await prisma.regulatorRecord.findFirst({ where: { id, agencyId: session.agencyId }, include: { customer: true } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const archived = await getOrCreateArchivedCustomer(session.agencyId, rec.customer?.name || "Customer", rec.customer);
      await prisma.regulatorRecord.update({ where: { id }, data: { customerId: archived.id } });
    } else if (type === "invoice") {
      const rec = await prisma.gstInvoice.findFirst({ where: { id, agencyId: session.agencyId } });
      if (!rec) return { success: false, error: "Record not found or unauthorized" };
      const customer = await prisma.customer.findFirst({ where: { id: rec.customerId, agencyId: session.agencyId } });
      const archived = await getOrCreateArchivedCustomer(session.agencyId, customer?.name || "Customer", customer);
      await prisma.gstInvoice.update({ where: { id }, data: { customerId: archived.id } });
    }

    revalidateAll();
    return { success: true };
  } catch (err: any) {
    console.error("[unlinkCustomerRecord]", err);
    return { success: false, error: err?.message || "Failed to unlink record" };
  }
}

export async function unlinkAllCustomerRecords(
  customerId: string
): Promise<{ success: boolean; unlinkedCount?: number; error?: string }> {
  const session = await getAuthorizedSession("customers", "update");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { success: false, error: "Unauthorized" };
  }
  if (!customerId) return { success: false, error: "Customer ID is required" };

  try {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId, agencyId: session.agencyId },
    });
    if (!customer) return { success: false, error: "Customer not found" };

    const archived = await getOrCreateArchivedCustomer(session.agencyId, customer.name, customer);

    const [dRes, sRes, cRes, oRes, rRes, cpRes, rgRes, invRes] = await prisma.$transaction([
      prisma.deliveryRecord.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.commercialSale.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.creditLedgerEntry.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.officeTransaction.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.paymentReceipt.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.customerComplaint.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.regulatorRecord.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
      prisma.gstInvoice.updateMany({
        where: { customerId, agencyId: session.agencyId },
        data: { customerId: archived.id },
      }),
    ]);

    const total =
      dRes.count + sRes.count + cRes.count + oRes.count + rRes.count + cpRes.count + rgRes.count + invRes.count;

    revalidateAll();
    return { success: true, unlinkedCount: total };
  } catch (err: any) {
    console.error("[unlinkAllCustomerRecords]", err);
    return { success: false, error: err?.message || "Failed to unlink records" };
  }
}

export async function permanentDeleteCustomer(id: string): Promise<{ success: boolean; error?: string }> {
  const session = await getAuthorizedSession("customers", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { success: false, error: "Unauthorized" };
  if (!id) return { success: false, error: "Customer ID is required" };

  try {
    const customer = await prisma.customer.findUnique({
      where: { id, agencyId: session.agencyId },
      include: {
        _count: {
          select: {
            deliveries: true,
            creditEntries: true,
            commercialSales: true,
            complaints: true,
            paymentReceipts: true,
            officeTransactions: true,
            regulators: true,
          },
        },
      },
    });

    if (!customer) return { success: false, error: "Customer not found" };

    const invoiceCount = await prisma.gstInvoice.count({
      where: { customerId: id, agencyId: session.agencyId },
    });

    const linkCount =
      (customer._count?.deliveries ?? 0) +
      (customer._count?.creditEntries ?? 0) +
      (customer._count?.commercialSales ?? 0) +
      (customer._count?.complaints ?? 0) +
      (customer._count?.paymentReceipts ?? 0) +
      (customer._count?.officeTransactions ?? 0) +
      (customer._count?.regulators ?? 0) +
      invoiceCount;

    if (linkCount > 0) {
      const details = [];
      if (customer._count?.deliveries) details.push(`${customer._count.deliveries} deliveries`);
      if (customer._count?.commercialSales) details.push(`${customer._count.commercialSales} commercial sales`);
      if (customer._count?.creditEntries) details.push(`${customer._count.creditEntries} credit entries`);
      if (customer._count?.officeTransactions) details.push(`${customer._count.officeTransactions} office transactions`);
      if (customer._count?.paymentReceipts) details.push(`${customer._count.paymentReceipts} payment receipts`);
      if (customer._count?.complaints) details.push(`${customer._count.complaints} complaints`);
      if (customer._count?.regulators) details.push(`${customer._count.regulators} regulators`);
      if (invoiceCount) details.push(`${invoiceCount} GST invoices`);

      return {
        success: false,
        error: `Cannot permanently delete: this customer is linked to ${details.join(", ")}. Please use "Unlink All Records" to preserve transaction history as [Customer Name] (Permanently Deleted) before deleting.`,
      };
    }

    await prisma.customer.delete({
      where: { id: customer.id },
    });

    revalidateAll();
    return { success: true };
  } catch (err: any) {
    console.error("[permanentDeleteCustomer]", err);
    return { success: false, error: err?.message || "Failed to permanently delete customer." };
  }
}

export async function permanentDeleteSelectedCustomers(ids: string[]): Promise<{ success: boolean; count?: number; error?: string }> {
  const session = await getAuthorizedSession("customers", "update");
  if (!session || session.role !== "ADMIN" || !session.agencyId) return { success: false, error: "Unauthorized" };
  if (!ids.length) return { success: false, error: "No customers selected" };

  try {
    let deletedCount = 0;
    for (const id of ids) {
      const res = await permanentDeleteCustomer(id);
      if (res.success) deletedCount++;
    }
    revalidateAll();
    return { success: true, count: deletedCount };
  } catch (err: any) {
    console.error("[permanentDeleteSelectedCustomers]", err);
    return { success: false, error: err?.message || "Failed to permanently delete selected customers." };
  }
}

// ── Paginated Query ───────────────────────────────────────────────────────────
export async function getCustomersPaginated({
  page = 1,
  limit = 50,
  search = "",
  type = "DOMESTIC",
  status = "ALL",
  isDeleted = false,
}: {
  page?: number;
  limit?: number;
  search?: string;
  type?: "DOMESTIC" | "COMMERCIAL" | "ALL";
  status?: "ALL" | "ACTIVE" | "INACTIVE";
  isDeleted?: boolean;
}) {
  try {
    const session = await getAuthorizedSession("customers", "read");
    if (!session || !session.agencyId) return { error: "Unauthorized" };

    const isAllowed = await checkPermission(session.userId, "customers", "read");
    if (!isAllowed && !["ADMIN", "MANAGER", "STAFF"].includes(session.role)) {
      return { error: "Access Denied" };
    }

    const where: any = {
      agencyId: session.agencyId,
      isDeleted,
    };

    if (type !== "ALL") {
      where.type = type;
    }

    if (!isDeleted) {
      if (status === "ACTIVE") where.isActive = true;
      if (status === "INACTIVE") where.isActive = false;
    }

    if (search.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { customerCode: { contains: q, mode: "insensitive" } },
        { areaRoute: { contains: q, mode: "insensitive" } },
        // phone and address are encrypted (Level 3): searched through their blind indexes
        ...(await customerEncryptedSearch(session.agencyId, q)),
      ];
    }

    const isSearching = Boolean(search.trim());
    const [total, customers, deletedCount, domesticCount, commercialCount] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        orderBy: { name: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      isSearching ? Promise.resolve(0) : prisma.customer.count({ where: { agencyId: session.agencyId, isDeleted: true } }),
      isSearching ? Promise.resolve(0) : prisma.customer.count({ where: { agencyId: session.agencyId, isDeleted: false, type: "DOMESTIC" } }),
      isSearching ? Promise.resolve(0) : prisma.customer.count({ where: { agencyId: session.agencyId, isDeleted: false, type: "COMMERCIAL" } }),
    ]);

    return {
      customers: customers.map((c) => ({
        ...c,
        createdAt: c.createdAt.toISOString(),
        deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
        updatedAt: undefined,
      })),
      total,
      totalPages: Math.ceil(total / limit) || 1,
      page,
      counts: {
        domestic: domesticCount,
        commercial: commercialCount,
        deleted: deletedCount,
      },
    };
  } catch (err) {
    console.error("[getCustomersPaginated]", err);
    return { error: "Failed to fetch customers" };
  }
}

export async function regenerateCustomerPortalToken(customerId: string): Promise<{
  portalToken?: string;
  error?: string;
}> {
  try {
    const session = await getAuthorizedSession("customers", "update");
    if (!session || !session.agencyId) return { error: "Unauthorized" };

    const isAllowed = await checkPermission(session.userId, "customers", "update");
    if (!isAllowed) return { error: "Access Denied: You do not have permission to update customers." };

    const existing = await prisma.customer.findFirst({
      where: { id: customerId, agencyId: session.agencyId, isDeleted: false },
      select: { id: true },
    });
    if (!existing) return { error: "Customer not found" };

    const portalToken = generatePortalToken();
    await prisma.customer.update({
      where: { id: existing.id },
      data: { portalToken },
    });

    revalidateAll();
    return { portalToken };
  } catch (e) {
    console.error("[regenerateCustomerPortalToken]", e);
    return { error: "Failed to regenerate portal link." };
  }
}
