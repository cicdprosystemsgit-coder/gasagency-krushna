"use client";

import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { formatDate } from "@/lib/utils";
import type { CashierVerificationReportDTO } from "@/lib/cashier-verification-types";

export async function exportCashierReportPDF(report: CashierVerificationReportDTO): Promise<void> {
  const agency = await getClientAgencyHeader();
  const dateLabel = formatDate(report.dateKey);

  const checks = report.paymentMethodChecks || {};
  const baseline = report.managerSnapshot;

  const methodRows: (string | number)[][] = [
    [
      "Physical Cash",
      baseline ? pdfCurrency(baseline.cashOnHand) : "-",
      pdfCurrency(report.verifiedCashOnHand),
      checks.cash ? "Verified (OK)" : "Pending Tick",
    ],
  ];

  const baseAppMap = new Map(
    (baseline?.onlineBreakdown ?? []).map((b) => [b.mode.toLowerCase(), b.amount])
  );

  for (const item of report.onlineBreakdown ?? []) {
    const prev = baseAppMap.get(item.mode.toLowerCase()) ?? 0;
    methodRows.push([
      `${item.mode}${item.count > 0 ? ` (${item.count} txns)` : ""}`,
      baseline ? pdfCurrency(prev) : "-",
      pdfCurrency(item.amount),
      checks[item.mode] ? "Verified (OK)" : "Pending Tick",
    ]);
  }

  methodRows.push([
    "Udhari / Credit",
    baseline ? pdfCurrency(baseline.totalUdhari) : "-",
    pdfCurrency(report.verifiedUdhariTotal),
    checks.udhari ? "Verified (OK)" : "Pending Tick",
  ]);
  methodRows.push([
    "Pending Due",
    baseline ? pdfCurrency(baseline.pendingAmount) : "-",
    pdfCurrency(report.verifiedPendingTotal),
    checks.pending ? "Verified (OK)" : "Pending Tick",
  ]);

  const employeeRows = (report.employeeChecks ?? []).map((emp) => [
    `${emp.employeeName}${emp.isOfficeSale ? " (Office)" : ""}`,
    pdfCurrency(emp.actualCashGiven),
    pdfCurrency(emp.onlineAmount),
    pdfCurrency(emp.udhariAmount),
    pdfCurrency(emp.pendingAmount),
    pdfCurrency(emp.shortageAmount),
    emp.edited ? "Edited & Verified" : emp.verified ? "Verified" : "Unchecked",
  ]);

  const denomRows = (report.cashDenominations ?? [])
    .filter((d) => d.count > 0)
    .map((d) => [
      d.label || `Rs ${d.denomination}`,
      d.type,
      pdfInt(d.count),
      pdfCurrency(d.total),
    ]);

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Cashier Cash & Payment Verification Report",
    subtitle: `Closing Date: ${dateLabel} | Cashier: ${report.submittedBy.name} | Status: ${report.status}${report.hadEdits ? " (With Edits)" : ""}`,
    filename: `Cashier_Verification_${report.dateKey}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Verified Cash", value: pdfCurrency(report.verifiedCashOnHand), tone: "positive" },
      { label: "Verified Online / UPI", value: pdfCurrency(report.verifiedOnlineTotal), tone: "info" },
      { label: "Udhari / Credit", value: pdfCurrency(report.verifiedUdhariTotal), tone: "neutral" },
      { label: "Office Counter Total", value: pdfCurrency(report.officeCashTotal + report.officeOnlineTotal + report.officeCreditTotal), tone: "neutral" },
      { label: "Grand Verified Total", value: pdfCurrency(report.grandVerifiedTotal), tone: "positive" },
    ],
    sections: [
      {
        kind: "table",
        heading: "Payment Method Verification (Manager Approved vs Cashier Verified)",
        head: [["Payment Method", "Manager Approved", "Cashier Verified", "Verify Mark"]],
        body: methodRows,
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right", fontStyle: "bold" },
          3: { halign: "center" },
        },
      },
      {
        kind: "table",
        heading: "Delivery Boy / Counter Breakdown",
        head: [["Staff Name", "Cash Given", "Online / UPI", "Udhari", "Pending", "Shortage", "Cashier Status"]],
        body: employeeRows,
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right" },
          6: { halign: "center" },
        },
      },
      ...(denomRows.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "Cash Denomination Count",
              head: [["Denomination", "Type", "Count", "Total"]],
              body: denomRows,
              columnStyles: {
                2: { halign: "right" as const },
                3: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
      ...(report.editReason
        ? [{ kind: "note" as const, text: `Cashier Discrepancy Edit Reason: ${report.editReason}`, tone: "warning" as const }]
        : []),
      ...(report.cashierNotes
        ? [{ kind: "note" as const, text: `Cashier Remarks: ${report.cashierNotes}`, tone: "info" as const }]
        : []),
    ],
    signatures: ["Cashier Verification", "Manager Review", "Admin Final Approval"],
  });
}

export async function exportCashierReportExcel(report: CashierVerificationReportDTO): Promise<void> {
  const dateLabel = formatDate(report.dateKey);
  const checks = report.paymentMethodChecks || {};
  const baseline = report.managerSnapshot;
  const baseAppMap = new Map(
    (baseline?.onlineBreakdown ?? []).map((b) => [b.mode.toLowerCase(), b.amount])
  );

  await exportSheetsToExcel(`Cashier_Verification_${report.dateKey}.xlsx`, [
    {
      name: "Payment Verification",
      title: `Cashier Payment Verification (${dateLabel})`,
      columns: [
        { header: "Payment Method", key: "method", type: "text", width: 26 },
        { header: "Manager Approved", key: "managerAmt", type: "currency", width: 20 },
        { header: "Cashier Verified", key: "cashierAmt", type: "currency", width: 20 },
        { header: "Verified Mark", key: "mark", type: "text", width: 18 },
      ],
      rows: [
        {
          method: "Physical Cash",
          managerAmt: baseline?.cashOnHand ?? 0,
          cashierAmt: report.verifiedCashOnHand,
          mark: checks.cash ? "VERIFIED" : "UNCHECKED",
        },
        ...(report.onlineBreakdown ?? []).map((item) => ({
          method: item.mode,
          managerAmt: baseAppMap.get(item.mode.toLowerCase()) ?? 0,
          cashierAmt: item.amount,
          mark: checks[item.mode] ? "VERIFIED" : "UNCHECKED",
        })),
        {
          method: "Udhari / Credit",
          managerAmt: baseline?.totalUdhari ?? 0,
          cashierAmt: report.verifiedUdhariTotal,
          mark: checks.udhari ? "VERIFIED" : "UNCHECKED",
        },
        {
          method: "Pending Due",
          managerAmt: baseline?.pendingAmount ?? 0,
          cashierAmt: report.verifiedPendingTotal,
          mark: checks.pending ? "VERIFIED" : "UNCHECKED",
        },
        {
          method: "Office Counter Cash",
          managerAmt: 0,
          cashierAmt: report.officeCashTotal,
          mark: "INCLUDED",
        },
        {
          method: "Office Counter Online",
          managerAmt: 0,
          cashierAmt: report.officeOnlineTotal,
          mark: "INCLUDED",
        },
        {
          method: "GRAND VERIFIED TOTAL",
          managerAmt: "",
          cashierAmt: report.grandVerifiedTotal,
          mark: report.status,
        },
      ],
    },
    {
      name: "Staff Breakdown",
      title: `Staff Cash & Payment Verification (${dateLabel})`,
      columns: [
        { header: "Staff Name", key: "name", type: "text", width: 24 },
        { header: "Cash Given", key: "cash", type: "currency", sumTotal: true, width: 16 },
        { header: "Online / UPI", key: "online", type: "currency", sumTotal: true, width: 16 },
        { header: "Udhari", key: "udhari", type: "currency", sumTotal: true, width: 16 },
        { header: "Pending", key: "pending", type: "currency", sumTotal: true, width: 16 },
        { header: "Shortage", key: "shortage", type: "currency", sumTotal: true, width: 16 },
        { header: "Excess", key: "excess", type: "currency", sumTotal: true, width: 16 },
        { header: "Verified", key: "verified", type: "text", width: 12 },
        { header: "Edited", key: "edited", type: "text", width: 12 },
        { header: "Notes", key: "notes", type: "text", wrap: true, width: 28 },
      ],
      rows: (report.employeeChecks ?? []).map((e) => ({
        name: `${e.employeeName}${e.isOfficeSale ? " (Office)" : ""}`,
        cash: e.actualCashGiven,
        online: e.onlineAmount,
        udhari: e.udhariAmount,
        pending: e.pendingAmount,
        shortage: e.shortageAmount,
        excess: e.excessAmount,
        verified: e.verified ? "YES" : "NO",
        edited: e.edited ? "YES" : "NO",
        notes: e.note ?? "",
      })),
    },
  ]);
}

