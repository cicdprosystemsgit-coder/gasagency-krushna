"use server";

import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { generatePortalToken } from "@/lib/server/crypto-utils";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { decryptField } from "@/lib/encryption";

function auditExport(session: { userId: string; agencyId?: string | null }, format: string, type: string, filters: { from?: string; to?: string } | undefined) {
  const range = { from: String(filters?.from ?? "").slice(0, 30), to: String(filters?.to ?? "").slice(0, 30) };
  void writeAuditLog({
    userId: session.userId,
    agencyId: session.agencyId ?? null,
    action: AUDIT_ACTIONS.DATA_EXPORT,
    entityType: "Export",
    after: { format, type: String(type).slice(0, 60), range },
  });
}
import { prisma } from "@/lib/prisma";
import ExcelJS from "exceljs";
import { CustomerType } from "@/generated/prisma";
import { buildExcelWorkbookBase64, type ExcelSheetSpec } from "@/lib/excel-builder";
import { buildPdfReport, pdfCurrency, pdfInt, type PdfSection } from "@/lib/pdf-builder";

export type ExportType =
  | "customers"
  | "employees"
  | "deliveries"
  | "expenses"
  | "credit-ledger"
  | "company-payments"
  | "commercial-sales"
  | "payment-receipts"
  | "salaries";

export type PdfExportType =
  | "deliveries"
  | "expenses"
  | "credit-ledger"
  | "company-payments"
  | "commercial-sales"
  | "payment-receipts";

function buildDateFilter(filters: { from?: string; to?: string }) {
  if (!filters.from && !filters.to) return undefined;
  const gte = filters.from ? new Date(filters.from) : undefined;
  const lte = filters.to ? new Date(filters.to) : undefined;
  if (lte) lte.setHours(23, 59, 59, 999);
  return { gte, lte };
}

async function getAgencyHeader(agencyId: string) {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { name: true, city: true, state: true, phone: true, gstin: true },
  });
  const subParts = [
    agency?.city || agency?.state ? [agency.city, agency.state].filter(Boolean).join(", ") : "",
    agency?.phone ? `Ph: ${agency.phone}` : "",
    agency?.gstin ? `GSTIN: ${agency.gstin}` : "",
  ].filter(Boolean);
  return { name: agency?.name ?? "Gas Agency", subtitle: subParts.join(" | ") };
}

// ── Master Print-Ready Excel Spec & Export ────────────────────────────────────
export async function getExportExcelSpec(
  type: ExportType,
  filters: { from?: string; to?: string } = {}
): Promise<{ filename: string; agencyName: string; agencySubtitle: string; sheets: ExcelSheetSpec[] } | { error: string }> {
  const session = await getAuthorizedSession("export", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  auditExport(session, "excel", type, filters);

  const agencyId = session.agencyId;
  const agencyMeta = await getAgencyHeader(agencyId);
  const dateFilter = buildDateFilter(filters);
  const dateLabel = [filters.from, filters.to].filter(Boolean).join(" to ") || "All Time";
  const sheets: ExcelSheetSpec[] = [];

  switch (type) {
    case "customers": {
      const customers = await prisma.customer.findMany({
        where: { agencyId, isActive: true, isDeleted: false },
        include: { creditEntries: { select: { type: true, amount: true } } },
        orderBy: { name: "asc" },
      });
      sheets.push({
        name: "Customers",
        title: "Customer Directory & Outstanding Balances",
        subtitle: `Active Customers: ${customers.length}`,
        orientation: "landscape",
        columns: [
          { header: "Code", key: "code", type: "text" },
          { header: "Name", key: "name", type: "text", width: 25 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Type", key: "type", type: "text" },
          { header: "Area / Route", key: "area", type: "text" },
          { header: "Address", key: "address", type: "text", wrap: true, width: 32 },
          { header: "Outstanding", key: "outstanding", type: "currency", sumTotal: true },
          { header: "Created", key: "created", type: "date" },
        ],
        rows: customers.map((c) => ({
          code: c.customerCode ?? "",
          name: c.name,
          phone: c.phone ?? "",
          type: c.type,
          area: c.areaRoute ?? "",
          address: c.address ?? "",
          outstanding: c.creditEntries.reduce((sum, e) => sum + (e.type === "CREDIT" ? e.amount : -e.amount), 0),
          created: c.createdAt.toLocaleDateString("en-IN"),
        })),
      });
      break;
    }

    case "employees": {
      const users = await prisma.user.findMany({
        where: { agencyId, isActive: true },
        orderBy: { name: "asc" },
      });
      sheets.push({
        name: "Employees",
        title: "Agency Staff & Bank Details",
        subtitle: `Total Staff: ${users.length}`,
        orientation: "landscape",
        columns: [
          { header: "Name", key: "name", type: "text", width: 24 },
          { header: "Role", key: "role", type: "text" },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Email", key: "email", type: "text", width: 26 },
          { header: "Bank", key: "bank", type: "text" },
          { header: "IFSC", key: "ifsc", type: "text" },
          { header: "Joined", key: "joined", type: "date" },
        ],
        rows: users.map((u) => ({
          name: u.name,
          role: u.role.replace(/_/g, " "),
          phone: u.phone ?? "",
          email: u.email,
          bank: u.bankName ?? "",
          ifsc: decryptField(u.ifscCode) ?? "",
          joined: u.createdAt.toLocaleDateString("en-IN"),
        })),
      });
      break;
    }

    case "deliveries": {
      const deliveries = await prisma.deliveryRecord.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: {
          customer: { select: { name: true, phone: true } },
          product: { select: { name: true } },
          deliveredBy: { select: { name: true } },
        },
        orderBy: { date: "desc" },
      });
      sheets.push({
        name: "Deliveries",
        title: "Customer Deliveries Register",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Customer", key: "customer", type: "text", width: 24 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Product", key: "product", type: "text" },
          { header: "Delivered", key: "delivered", type: "int", sumTotal: true },
          { header: "Returned", key: "returned", type: "int", sumTotal: true },
          { header: "Pending", key: "pending", type: "int", sumTotal: true },
          { header: "Cash Collected", key: "cash", type: "currency", sumTotal: true },
          { header: "Credit / Online", key: "credit", type: "currency", sumTotal: true },
          { header: "Payment Mode", key: "mode", type: "text" },
          { header: "Delivery Boy", key: "boy", type: "text" },
        ],
        rows: deliveries.map((d) => ({
          date: d.date.toLocaleDateString("en-IN"),
          customer: d.customer.name,
          phone: d.customer.phone ?? "",
          product: d.product.name,
          delivered: d.deliveredQty,
          returned: d.returnedQty,
          pending: d.pendingQty,
          cash: d.cashCollected,
          credit: d.creditAmount ?? 0,
          mode: d.paymentMode,
          boy: d.deliveredBy.name,
        })),
      });
      break;
    }

    case "expenses": {
      const expenses = await prisma.expense.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: { addedBy: { select: { name: true } } },
        orderBy: { date: "desc" },
      });
      sheets.push({
        name: "Expenses",
        title: "Operating Expenses Ledger",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Description", key: "desc", type: "text", wrap: true, width: 32 },
          { header: "Category", key: "cat", type: "text" },
          { header: "Added By", key: "by", type: "text" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
        ],
        rows: expenses.map((e) => ({
          date: e.date.toLocaleDateString("en-IN"),
          desc: e.description,
          cat: e.category,
          by: e.addedBy.name,
          amount: e.amount,
        })),
      });
      break;
    }

    case "credit-ledger": {
      const entries = await prisma.creditLedgerEntry.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: {
          customer: { select: { name: true, phone: true } },
          addedBy: { select: { name: true } },
        },
        orderBy: { date: "desc" },
        take: 5000,
      });
      sheets.push({
        name: "Credit Ledger",
        title: "Credit & Udhari Ledger",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Customer", key: "customer", type: "text", width: 24 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Date", key: "date", type: "date" },
          { header: "Type", key: "type", type: "text" },
          { header: "Credit (+)", key: "credit", type: "currency", sumTotal: true },
          { header: "Payment (-)", key: "payment", type: "currency", sumTotal: true },
          { header: "Description", key: "desc", type: "text", wrap: true, width: 30 },
          { header: "Added By", key: "by", type: "text" },
        ],
        rows: entries.map((e) => ({
          customer: e.customer.name,
          phone: e.customer.phone ?? "",
          date: e.date.toLocaleDateString("en-IN"),
          type: e.type,
          credit: e.type === "CREDIT" ? e.amount : 0,
          payment: e.type !== "CREDIT" ? e.amount : 0,
          desc: e.description ?? "",
          by: e.addedBy.name,
        })),
      });
      break;
    }

    case "company-payments": {
      const payments = await prisma.companyPayment.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: { product: { select: { name: true } }, addedBy: { select: { name: true } } },
        orderBy: { date: "desc" },
      });
      sheets.push({
        name: "Company Payments",
        title: "Oil Company Payments (COGS)",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Oil Company", key: "oilCompany", type: "text" },
          { header: "Invoice No", key: "invoiceNo", type: "text" },
          { header: "UTR / Ref", key: "refNo", type: "text" },
          { header: "Product", key: "product", type: "text" },
          { header: "Qty Cylinders", key: "qty", type: "int", sumTotal: true },
          { header: "Mode", key: "mode", type: "text" },
          { header: "Recorded By", key: "addedBy", type: "text" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
        ],
        rows: payments.map((p) => ({
          date: p.date.toLocaleDateString("en-IN"),
          oilCompany: p.oilCompany ?? "",
          invoiceNo: p.invoiceNo ?? "",
          refNo: p.referenceNo ?? "",
          product: p.product?.name ?? "Mixed",
          qty: p.qtyCylinders ?? 0,
          mode: p.paymentMode,
          addedBy: p.addedBy.name,
          amount: p.amount,
        })),
      });
      break;
    }

    case "commercial-sales": {
      const sales = await prisma.commercialSale.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: { customer: { select: { name: true } }, product: { select: { name: true } } },
        orderBy: { date: "desc" },
      });
      sheets.push({
        name: "Commercial Sales",
        title: "Commercial Cylinder Sales Ledger",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Customer", key: "customer", type: "text", width: 24 },
          { header: "Product", key: "product", type: "text" },
          { header: "Qty", key: "qty", type: "int", sumTotal: true },
          { header: "Rate", key: "rate", type: "currency" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          { header: "Cash Collected", key: "cash", type: "currency", sumTotal: true },
          { header: "New Udhari", key: "udhari", type: "currency", sumTotal: true },
          { header: "Balance", key: "balance", type: "currency", sumTotal: true },
        ],
        rows: sales.map((s) => ({
          date: s.date.toLocaleDateString("en-IN"),
          customer: s.customer.name,
          product: s.product.name,
          qty: s.qty,
          rate: s.rate,
          amount: s.amount,
          cash: s.cashCollected,
          udhari: s.udhariNew,
          balance: s.balance,
        })),
      });
      break;
    }

    case "payment-receipts": {
      const receipts = await prisma.paymentReceipt.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: { customer: { select: { name: true, phone: true } }, collectedBy: { select: { name: true } } },
        orderBy: { date: "desc" },
      });
      sheets.push({
        name: "Payment Receipts",
        title: "Customer Payment Receipts Register",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Receipt No", key: "receiptNo", type: "text" },
          { header: "Date", key: "date", type: "date" },
          { header: "Customer", key: "customer", type: "text", width: 24 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Mode", key: "mode", type: "text" },
          { header: "UTR / Ref", key: "utr", type: "text" },
          { header: "Collected By", key: "collectedBy", type: "text" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
        ],
        rows: receipts.map((r) => ({
          receiptNo: r.receiptNo,
          date: r.date.toLocaleDateString("en-IN"),
          customer: r.customer.name,
          phone: r.customer.phone ?? "",
          mode: r.paymentMode,
          utr: r.utrNo ?? "",
          collectedBy: r.collectedBy.name,
          amount: r.amount,
        })),
      });
      break;
    }

    case "salaries": {
      const drawings = await prisma.salaryDrawing.findMany({
        where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
        include: { employee: { select: { name: true, role: true } } },
        orderBy: { date: "desc" },
      });
      sheets.push({
        name: "Salary Drawings",
        title: "Staff Salary & Advance Drawings",
        subtitle: `Period: ${dateLabel}`,
        orientation: "landscape",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Employee", key: "employee", type: "text", width: 24 },
          { header: "Role", key: "role", type: "text" },
          { header: "Type", key: "type", type: "text" },
          { header: "Month", key: "month", type: "int" },
          { header: "Year", key: "year", type: "int" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          { header: "Remarks", key: "remarks", type: "text", wrap: true, width: 26 },
        ],
        rows: drawings.map((d) => ({
          date: d.date.toLocaleDateString("en-IN"),
          employee: d.employee.name,
          role: d.employee.role.replace(/_/g, " "),
          type: d.type,
          month: d.month,
          year: d.year,
          amount: d.amount,
          remarks: d.remarks ?? "",
        })),
      });
      break;
    }

    default:
      return { error: "Unknown export type" };
  }

  return {
    filename: `gas-agency-${type}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    agencyName: agencyMeta.name,
    agencySubtitle: agencyMeta.subtitle,
    sheets,
  };
}

export async function exportToExcel(
  type: ExportType,
  filters: { from?: string; to?: string } = {}
): Promise<{ base64: string; filename: string } | { error: string }> {
  const spec = await getExportExcelSpec(type, filters);
  if ("error" in spec) return spec;
  return buildExcelWorkbookBase64(spec);
}

// ── Customer import from Excel ────────────────────────────────────────────────
export async function importCustomersFromExcel(
  base64: string
): Promise<{ imported: number; errors: string[] } | { error: string }> {
  const session = await getAuthorizedSession("export", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  const workbook = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(bytes as any);

  const ws = workbook.worksheets[0];
  if (!ws) return { error: "No worksheet found in file" };

  const errors: string[] = [];
  let imported = 0;
  const agencyId = session.agencyId;

  const rows: ExcelJS.Row[] = [];
  ws.eachRow((row, idx) => {
    if (idx === 1) return;
    rows.push(row);
  });

  for (const row of rows) {
    const name = String(row.getCell(1).value ?? "").trim();
    const phone = String(row.getCell(2).value ?? "").trim();
    const type = String(row.getCell(3).value ?? "DOMESTIC").trim().toUpperCase();
    const address = String(row.getCell(4).value ?? "").trim();

    if (!name) { errors.push(`Row ${row.number}: name is required`); continue; }
    if (!["DOMESTIC", "COMMERCIAL"].includes(type)) {
      errors.push(`Row ${row.number}: type must be DOMESTIC or COMMERCIAL`); continue;
    }

    try {
      await prisma.customer.create({
        data: { agencyId, name, phone: phone || "", type: type as CustomerType, address: address || undefined, portalToken: generatePortalToken(), isActive: true },
      });
      imported++;
    } catch {
      errors.push(`Row ${row.number}: duplicate or DB error for "${name}"`);
    }
  }

  return { imported, errors };
}

// ── Master Designed PDF Export ────────────────────────────────────────────────
export async function exportToPDF(
  type: PdfExportType,
  filters: { from?: string; to?: string } = {}
): Promise<{ base64: string; filename: string } | { error: string }> {
  const session = await getAuthorizedSession("export", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }
  auditExport(session, "pdf", type, filters);

  const agencyId = session.agencyId;
  const agencyMeta = await getAgencyHeader(agencyId);
  const dateFilter = buildDateFilter(filters);
  const dateLabel = [filters.from, filters.to].filter(Boolean).join(" to ") || "All Time";

  let title = "Report";
  const sections: PdfSection[] = [];
  const kpis: { label: string; value: string; tone?: "neutral" | "positive" | "negative" | "warning" | "info" }[] = [];

  if (type === "deliveries") {
    title = "Deliveries Register Report";
    const rows = await prisma.deliveryRecord.findMany({
      where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
      include: {
        customer: { select: { name: true, phone: true } },
        product: { select: { name: true } },
        deliveredBy: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    });
    const totalCash = rows.reduce((s, d) => s + d.cashCollected, 0);
    const totalQty = rows.reduce((s, d) => s + d.deliveredQty, 0);
    kpis.push(
      { label: "Total Deliveries", value: pdfInt(rows.length), tone: "info" },
      { label: "Cylinders Delivered", value: pdfInt(totalQty), tone: "neutral" },
      { label: "Total Cash Collected", value: pdfCurrency(totalCash), tone: "positive" }
    );
    sections.push({
      kind: "table",
      head: [["Date", "Customer", "Phone", "Product", "Delivered", "Pending", "Cash (Rs.)", "Delivery Boy"]],
      body: rows.map((d) => [
        d.date.toLocaleDateString("en-IN"),
        d.customer.name,
        d.customer.phone ?? "",
        d.product.name,
        pdfInt(d.deliveredQty),
        pdfInt(d.pendingQty),
        pdfCurrency(d.cashCollected),
        d.deliveredBy.name,
      ]),
      foot: [["TOTAL", `${pdfInt(rows.length)} drops`, "", "", pdfInt(totalQty), "", pdfCurrency(totalCash), ""]],
      columnStyles: { 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right", fontStyle: "bold" } },
    });
  } else if (type === "expenses") {
    title = "Operating Expenses Report";
    const rows = await prisma.expense.findMany({
      where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
      include: { addedBy: { select: { name: true } } },
      orderBy: { date: "desc" },
    });
    const total = rows.reduce((s, e) => s + e.amount, 0);
    kpis.push(
      { label: "Expense Entries", value: pdfInt(rows.length), tone: "info" },
      { label: "Total Expenses", value: pdfCurrency(total), tone: "negative" }
    );
    sections.push({
      kind: "table",
      head: [["Date", "Description", "Category", "Added By", "Amount (Rs.)"]],
      body: rows.map((e) => [
        e.date.toLocaleDateString("en-IN"),
        e.description,
        e.category,
        e.addedBy.name,
        pdfCurrency(e.amount),
      ]),
      foot: [["TOTAL", `${pdfInt(rows.length)} entries`, "", "", pdfCurrency(total)]],
      columnStyles: { 4: { halign: "right", fontStyle: "bold" } },
    });
  } else if (type === "credit-ledger") {
    title = "Credit & Udhari Ledger Report";
    const rows = await prisma.creditLedgerEntry.findMany({
      where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
      include: { customer: { select: { name: true } }, addedBy: { select: { name: true } } },
      orderBy: { date: "desc" },
      take: 2000,
    });
    const totCred = rows.filter((r) => r.type === "CREDIT").reduce((s, r) => s + r.amount, 0);
    const totPaid = rows.filter((r) => r.type !== "CREDIT").reduce((s, r) => s + r.amount, 0);
    kpis.push(
      { label: "Total Credit Given", value: pdfCurrency(totCred), tone: "warning" },
      { label: "Total Paid Received", value: pdfCurrency(totPaid), tone: "positive" }
    );
    sections.push({
      kind: "table",
      head: [["Date", "Customer", "Type", "Description", "Added By", "Amount (Rs.)"]],
      body: rows.map((r) => [
        r.date.toLocaleDateString("en-IN"),
        r.customer.name,
        r.type,
        r.description ?? "-",
        r.addedBy.name,
        pdfCurrency(r.amount),
      ]),
      columnStyles: { 5: { halign: "right", fontStyle: "bold" } },
    });
  } else if (type === "company-payments") {
    title = "Oil Company Payments (COGS) Report";
    const rows = await prisma.companyPayment.findMany({
      where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
      include: { product: { select: { name: true } }, addedBy: { select: { name: true } } },
      orderBy: { date: "desc" },
    });
    const total = rows.reduce((s, p) => s + p.amount, 0);
    kpis.push(
      { label: "Total Payments", value: pdfInt(rows.length), tone: "info" },
      { label: "Total Paid", value: pdfCurrency(total), tone: "negative" }
    );
    sections.push({
      kind: "table",
      head: [["Date", "Oil Company", "Invoice No", "UTR/Ref", "Product", "Qty", "Mode", "Amount (Rs.)"]],
      body: rows.map((p) => [
        p.date.toLocaleDateString("en-IN"),
        p.oilCompany ?? "-",
        p.invoiceNo ?? "-",
        p.referenceNo ?? "-",
        p.product?.name ?? "Mixed",
        pdfInt(p.qtyCylinders ?? 0),
        p.paymentMode,
        pdfCurrency(p.amount),
      ]),
      foot: [["TOTAL", "", "", "", "", pdfInt(rows.reduce((s, p) => s + (p.qtyCylinders ?? 0), 0)), "", pdfCurrency(total)]],
      columnStyles: { 5: { halign: "right" }, 7: { halign: "right", fontStyle: "bold" } },
    });
  } else if (type === "commercial-sales") {
    title = "Commercial Cylinder Sales Report";
    const rows = await prisma.commercialSale.findMany({
      where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
      include: { customer: { select: { name: true } }, product: { select: { name: true } } },
      orderBy: { date: "desc" },
    });
    const totAmt = rows.reduce((s, r) => s + r.amount, 0);
    const totCash = rows.reduce((s, r) => s + r.cashCollected, 0);
    kpis.push(
      { label: "Total Sales", value: pdfCurrency(totAmt), tone: "info" },
      { label: "Cash Collected", value: pdfCurrency(totCash), tone: "positive" }
    );
    sections.push({
      kind: "table",
      head: [["Date", "Customer", "Product", "Qty", "Rate", "Amount", "Cash", "New Udhari", "Balance"]],
      body: rows.map((s) => [
        s.date.toLocaleDateString("en-IN"),
        s.customer.name,
        s.product.name,
        pdfInt(s.qty),
        pdfCurrency(s.rate),
        pdfCurrency(s.amount),
        pdfCurrency(s.cashCollected),
        pdfCurrency(s.udhariNew),
        pdfCurrency(s.balance),
      ]),
      foot: [["TOTAL", "", "", pdfInt(rows.reduce((sum, s) => sum + s.qty, 0)), "", pdfCurrency(totAmt), pdfCurrency(totCash), pdfCurrency(rows.reduce((sum, s) => sum + s.udhariNew, 0)), ""]],
      columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" } },
    });
  } else {
    title = "Customer Payment Receipts Report";
    const rows = await prisma.paymentReceipt.findMany({
      where: { agencyId, ...(dateFilter ? { date: dateFilter } : {}) },
      include: { customer: { select: { name: true } }, collectedBy: { select: { name: true } } },
      orderBy: { date: "desc" },
    });
    const total = rows.reduce((s, r) => s + r.amount, 0);
    kpis.push(
      { label: "Receipts Count", value: pdfInt(rows.length), tone: "info" },
      { label: "Total Collected", value: pdfCurrency(total), tone: "positive" }
    );
    sections.push({
      kind: "table",
      head: [["Receipt No", "Date", "Customer", "Mode", "UTR / Ref", "Collected By", "Amount (Rs.)"]],
      body: rows.map((r) => [
        r.receiptNo,
        r.date.toLocaleDateString("en-IN"),
        r.customer.name,
        r.paymentMode,
        r.utrNo ?? "-",
        r.collectedBy.name,
        pdfCurrency(r.amount),
      ]),
      foot: [["TOTAL", `${pdfInt(rows.length)} receipts`, "", "", "", "", pdfCurrency(total)]],
      columnStyles: { 6: { halign: "right", fontStyle: "bold" } },
    });
  }

  const res = await buildPdfReport({
    agencyName: agencyMeta.name,
    agencySubtitle: agencyMeta.subtitle,
    title,
    subtitle: `Period: ${dateLabel}`,
    filename: `gas-agency-${type}-${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: "landscape",
    kpis,
    sections,
    outputMode: "base64",
    signatures: ["Prepared By", "Verified By / Manager"],
  });

  return { base64: res.base64!, filename: res.filename };
}

// ── Opening stock import from Excel ──────────────────────────────────────────
export async function importOpeningStockFromExcel(
  base64: string
): Promise<{ imported: number; errors: string[] } | { error: string }> {
  const session = await getAuthorizedSession("export", "create");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  const workbook = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(bytes as any);

  const ws = workbook.worksheets[0];
  if (!ws) return { error: "No worksheet found in file" };

  const errors: string[] = [];
  let imported = 0;
  const agencyId = session.agencyId;

  const products = await prisma.product.findMany({
    where: { agencyId, isActive: true },
    select: { id: true, name: true },
  });
  const productByName = new Map(products.map((p) => [p.name.toLowerCase(), p.id]));

  const rows: ExcelJS.Row[] = [];
  ws.eachRow((row, idx) => {
    if (idx === 1) return;
    rows.push(row);
  });

  for (const row of rows) {
    const productName = String(row.getCell(1).value ?? "").trim();
    const qtyRaw = row.getCell(2).value;
    const dateRaw = row.getCell(3).value;
    const notes = String(row.getCell(4).value ?? "Opening stock").trim();

    if (!productName) { errors.push(`Row ${row.number}: product name is required`); continue; }

    const productId = productByName.get(productName.toLowerCase());
    if (!productId) {
      errors.push(`Row ${row.number}: product "${productName}" not found — check spelling`); continue;
    }

    const qty = typeof qtyRaw === "number" ? Math.round(qtyRaw) : parseInt(String(qtyRaw ?? ""));
    if (!qty || qty < 1) { errors.push(`Row ${row.number}: invalid quantity`); continue; }

    let date = new Date();
    if (dateRaw instanceof Date) date = dateRaw;
    else if (typeof dateRaw === "string" && dateRaw) {
      const parsed = new Date(dateRaw);
      if (!isNaN(parsed.getTime())) date = parsed;
    }

    try {
      const admin = await prisma.user.findFirst({
        where: { agencyId, role: "ADMIN", isActive: true },
        select: { id: true },
      });
      if (!admin) { errors.push(`Row ${row.number}: no admin user found for agency`); continue; }

      await prisma.godownInventory.create({
        data: {
          date,
          moveType: "RECEIVED",
          productId,
          qty,
          notes: notes || "Opening stock import",
          batchNo: "OPENING",
          recordedById: admin.id,
          agencyId,
        },
      });
      imported++;
    } catch {
      errors.push(`Row ${row.number}: DB error for "${productName}"`);
    }
  }

  return { imported, errors };
}
