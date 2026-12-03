"use client";

import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { formatDate } from "@/lib/utils";
import type { CashDenominationItem } from "@/components/daily-closing/CashDenominationCounter";
import type { OnlinePaymentBreakdownItem } from "@/lib/daily-closing-helpers";

export interface ExportableClosingEmployee {
  id: string;
  deliveryBoy: { id: string; name: string };
  totalDelivered: number;
  pendingQty: number;
  pendingAmount?: number;
  returnedQty: number;
  udhariAmount: number;
  cashCollected: number;
  onlineAmount: number;
  onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
  kmBasedExtra: number;
  expectedTotal: number;
  actualCashGiven: number;
  cashDenominations?: CashDenominationItem[] | null;
  shortageAmount: number;
  excessAmount: number;
  notes: string | null;
  cylinderBreakdown: unknown[];
}

export interface ExportableClosing {
  id: string;
  date: string;
  totalDeliveries: number;
  totalCashCollected: number;
  totalOnlinePayment: number;
  onlineBreakdown?: OnlinePaymentBreakdownItem[] | null;
  totalUdhari: number;
  totalCollection: number;
  pendingDeliveries: number;
  pendingAmount?: number;
  returnedCylinders: number;
  grandExpected: number;
  cashOnHand: number;
  shortageAmount: number;
  excessAmount: number;
  cashVerified: boolean;
  status: string;
  notes: string | null;
  managerApprovedAt: string | null;
  adminApprovedAt: string | null;
  employeeClosings: ExportableClosingEmployee[];
}

function formatExportPaymentMode(item: Record<string, any>): string {
  const mode = typeof item.paymentMode === "string" && item.paymentMode ? item.paymentMode : "-";
  const modeKey = typeof item.modeKey === "string" ? item.modeKey.toUpperCase() : mode.toUpperCase();
  if (modeKey.startsWith("PARTIAL")) {
    const parts: string[] = [];
    if (Number(item.cashAmt) > 0) parts.push(`Cash ${pdfCurrency(Number(item.cashAmt))}`);
    if (Number(item.onlineAmt) > 0) parts.push(`Online ${pdfCurrency(Number(item.onlineAmt))}`);
    if (Number(item.creditAmt) > 0) parts.push(`Credit ${pdfCurrency(Number(item.creditAmt))}`);
    return parts.length > 0 ? `${mode} (${parts.join(", ")})` : mode;
  }
  return mode;
}

function collectCylinderBreakdownRows(closing: ExportableClosing) {
  const rows: Array<{
    employee: string;
    productName: string;
    paymentMode: string;
    soldQty: number;
    rate: number;
    totalAmt: number;
  }> = [];

  for (const emp of closing.employeeClosings) {
    for (const raw of emp.cylinderBreakdown ?? []) {
      const item = raw as Record<string, any>;
      if (typeof item?.productName !== "string") continue;
      rows.push({
        employee: emp.deliveryBoy.name,
        productName: item.productName,
        paymentMode: formatExportPaymentMode(item),
        soldQty: Number(item.soldQty) || 0,
        rate: Number(item.kmRate || item.baseRate) || 0,
        totalAmt: Number(item.totalAmt) || 0,
      });
    }
  }
  return rows;
}

export async function exportSingleClosingPDF(closing: ExportableClosing): Promise<void> {
  const agency = await getClientAgencyHeader();
  const dateLabel = formatDate(closing.date);
  const varianceText =
    closing.shortageAmount > 0
      ? `Short -${pdfCurrency(closing.shortageAmount)}`
      : closing.excessAmount > 0
      ? `Excess +${pdfCurrency(closing.excessAmount)}`
      : "Balanced";

  const empBody = closing.employeeClosings.map((emp) => {
    const varVal =
      emp.shortageAmount > 0
        ? `-${pdfCurrency(emp.shortageAmount)}`
        : emp.excessAmount > 0
        ? `+${pdfCurrency(emp.excessAmount)}`
        : "Balanced";
    return [
      emp.deliveryBoy.name,
      pdfInt(emp.totalDelivered),
      pdfInt(emp.returnedQty),
      pdfInt(emp.pendingQty),
      pdfCurrency(emp.expectedTotal),
      pdfCurrency(emp.cashCollected),
      pdfCurrency(emp.onlineAmount),
      pdfCurrency(emp.udhariAmount),
      pdfCurrency(emp.actualCashGiven),
      varVal,
    ];
  });

  // Aggregate cash denominations across employees
  const denomMap = new Map<number, number>();
  closing.employeeClosings.forEach((emp) => {
    (emp.cashDenominations ?? []).forEach((d) => {
      if (d.count > 0) {
        denomMap.set(d.denomination, (denomMap.get(d.denomination) ?? 0) + d.count);
      }
    });
  });
  const denomRows = Array.from(denomMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([note, qty]) => [`Rs. ${note}`, pdfInt(qty), pdfCurrency(note * qty)]);

  // Aggregate online payment breakdown across closing or employees
  const onlineModeMap = new Map<string, { count: number; amount: number }>();
  if (closing.onlineBreakdown && closing.onlineBreakdown.length > 0) {
    closing.onlineBreakdown.forEach((o) => {
      if (o.amount > 0) onlineModeMap.set(o.mode, { count: o.count, amount: o.amount });
    });
  } else {
    closing.employeeClosings.forEach((emp) => {
      (emp.onlineBreakdown ?? []).forEach((o) => {
        if (o.amount > 0) {
          const prev = onlineModeMap.get(o.mode) ?? { count: 0, amount: 0 };
          onlineModeMap.set(o.mode, { count: prev.count + o.count, amount: prev.amount + o.amount });
        }
      });
    });
  }
  const onlineRows = Array.from(onlineModeMap.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([mode, v]) => [mode, v.count > 0 ? pdfInt(v.count) : "-", pdfCurrency(v.amount)]);

  const cylinderRows = collectCylinderBreakdownRows(closing);

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Daily Closing Audit Report",
    subtitle: `Closing Date: ${dateLabel} | Status: ${closing.status}`,
    filename: `Daily_Closing_${closing.date.slice(0, 10)}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Total Deliveries", value: `${pdfInt(closing.totalDeliveries)} cyl`, tone: "info" },
      { label: "Cash Handover", value: pdfCurrency(closing.cashOnHand), tone: "positive" },
      { label: "Online Payments", value: pdfCurrency(closing.totalOnlinePayment), tone: "neutral" },
      { label: "Udhari (Credit)", value: pdfCurrency(closing.totalUdhari), tone: "warning" },
      ...((closing.pendingAmount || 0) > 0
        ? [{ label: "Pending Payment", value: pdfCurrency(closing.pendingAmount || 0), tone: "warning" as const }]
        : []),
      {
        label: "Cash Variance",
        value: varianceText,
        tone: closing.shortageAmount > 0 ? "negative" : closing.excessAmount > 0 ? "positive" : "neutral",
      },
    ],
    sections: [
      {
        kind: "table",
        heading: "Staff & Delivery Boy Closing Breakdown",
        head: [[
          "Employee / Office",
          "Deliv.",
          "Ret.",
          "Pend.",
          "Expected",
          "Cash Coll.",
          "Online",
          "Udhari",
          "Actual Cash",
          "Short / Excess",
        ]],
        body: empBody,
        foot: [[
          "TOTAL",
          pdfInt(closing.totalDeliveries),
          pdfInt(closing.returnedCylinders),
          pdfInt(closing.pendingDeliveries),
          pdfCurrency(closing.grandExpected),
          pdfCurrency(closing.totalCashCollected),
          pdfCurrency(closing.totalOnlinePayment),
          pdfCurrency(closing.totalUdhari),
          pdfCurrency(closing.cashOnHand),
          varianceText,
        ]],
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right" },
          6: { halign: "right" },
          7: { halign: "right" },
          8: { halign: "right", fontStyle: "bold" },
          9: { halign: "right" },
        },
      },
      ...(onlineRows.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "Online Payment Types Breakdown",
              head: [["Online Payment Type", "Transactions", "Total Amount"]],
              body: onlineRows,
              foot: [[
                "TOTAL ONLINE PAYMENTS",
                pdfInt(Array.from(onlineModeMap.values()).reduce((s, v) => s + v.count, 0)),
                pdfCurrency(closing.totalOnlinePayment),
              ]],
              columnStyles: {
                1: { halign: "right" as const },
                2: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
      ...(cylinderRows.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "Cylinder & Payment Mode Breakdown",
              head: [["Employee", "Cylinder Type", "Payment Mode", "Qty", "Rate", "Total Amount"]],
              body: cylinderRows.map((r) => [
                r.employee,
                r.productName,
                r.paymentMode,
                pdfInt(r.soldQty),
                pdfCurrency(r.rate),
                pdfCurrency(r.totalAmt),
              ]),
              columnStyles: {
                3: { halign: "right" as const },
                4: { halign: "right" as const },
                5: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
      ...(denomRows.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "Combined Cash Denomination Count",
              head: [["Denomination", "Note / Coin Count", "Total Value"]],
              body: denomRows,
              foot: [[
                "TOTAL COUNTED",
                "",
                pdfCurrency(
                  Array.from(denomMap.entries()).reduce((s, [n, q]) => s + n * q, 0)
                ),
              ]],
              columnStyles: {
                1: { halign: "right" as const },
                2: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
      ...(closing.notes
        ? [{ kind: "note" as const, text: `Closing Notes: ${closing.notes}`, tone: "info" as const }]
        : []),
    ],
    signatures: ["Cashier / Prepared By", "Manager Verification", "Admin Approval"],
  });
}

export async function exportSingleClosingExcel(closing: ExportableClosing): Promise<void> {
  const dateLabel = formatDate(closing.date);
  const denomMap = new Map<number, number>();
  closing.employeeClosings.forEach((emp) => {
    (emp.cashDenominations ?? []).forEach((d) => {
      if (d.count > 0) denomMap.set(d.denomination, (denomMap.get(d.denomination) ?? 0) + d.count);
    });
  });

  const onlineExcelMap = new Map<string, { count: number; amount: number }>();
  if (closing.onlineBreakdown && closing.onlineBreakdown.length > 0) {
    closing.onlineBreakdown.forEach((o) => {
      if (o.amount > 0) onlineExcelMap.set(o.mode, { count: o.count, amount: o.amount });
    });
  } else {
    closing.employeeClosings.forEach((emp) => {
      (emp.onlineBreakdown ?? []).forEach((o) => {
        if (o.amount > 0) {
          const prev = onlineExcelMap.get(o.mode) ?? { count: 0, amount: 0 };
          onlineExcelMap.set(o.mode, { count: prev.count + o.count, amount: prev.amount + o.amount });
        }
      });
    });
  }

  await exportSheetsToExcel(`Daily_Closing_${closing.date.slice(0, 10)}.xlsx`, [
    {
      name: "Employee Breakdown",
      title: `Daily Closing Audit (${dateLabel})`,
      subtitle: `Status: ${closing.status}`,
      orientation: "landscape",
      kpis: [
        { label: "Total Deliveries", value: closing.totalDeliveries, type: "int" },
        { label: "Cash Handover", value: closing.cashOnHand, type: "currency" },
        { label: "Online Payments", value: closing.totalOnlinePayment, type: "currency" },
        { label: "Udhari (Credit)", value: closing.totalUdhari, type: "currency" },
        { label: "Shortage", value: closing.shortageAmount, type: "currency" },
      ],
      columns: [
        { header: "Employee / Office", key: "name", type: "text", width: 24 },
        { header: "Delivered", key: "delivered", type: "int", sumTotal: true },
        { header: "Returned", key: "returned", type: "int", sumTotal: true },
        { header: "Pending", key: "pending", type: "int", sumTotal: true },
        { header: "Expected Total", key: "expected", type: "currency", sumTotal: true },
        { header: "Cash Collected", key: "cash", type: "currency", sumTotal: true },
        { header: "Online Amount", key: "online", type: "currency", sumTotal: true },
        { header: "Udhari Amount", key: "udhari", type: "currency", sumTotal: true },
        { header: "Actual Cash Given", key: "actualCash", type: "currency", sumTotal: true },
        { header: "Shortage", key: "shortage", type: "currency", sumTotal: true },
        { header: "Excess", key: "excess", type: "currency", sumTotal: true },
        { header: "Notes", key: "notes", type: "text", wrap: true, width: 26 },
      ],
      rows: closing.employeeClosings.map((emp) => ({
        name: emp.deliveryBoy.name,
        delivered: emp.totalDelivered,
        returned: emp.returnedQty,
        pending: emp.pendingQty,
        expected: emp.expectedTotal,
        cash: emp.cashCollected,
        online: emp.onlineAmount,
        udhari: emp.udhariAmount,
        actualCash: emp.actualCashGiven,
        shortage: emp.shortageAmount,
        excess: emp.excessAmount,
        notes: emp.notes ?? "",
      })),
    },
    ...(onlineExcelMap.size > 0
      ? [
          {
            name: "Online Breakdown",
            title: `Online Payment Types Breakdown (${dateLabel})`,
            orientation: "portrait" as const,
            columns: [
              { header: "Online Type / App", key: "mode", type: "text" as const, width: 26 },
              { header: "Transactions", key: "count", type: "int" as const, sumTotal: true },
              { header: "Total Amount", key: "amount", type: "currency" as const, sumTotal: true },
            ],
            rows: Array.from(onlineExcelMap.entries())
              .sort((a, b) => b[1].amount - a[1].amount)
              .map(([mode, v]) => ({ mode, count: v.count, amount: v.amount })),
          },
        ]
      : []),
    ...(collectCylinderBreakdownRows(closing).length > 0
      ? [
          {
            name: "Payment Mode Breakdown",
            title: `Cylinder & Payment Mode Breakdown (${dateLabel})`,
            orientation: "landscape" as const,
            columns: [
              { header: "Employee", key: "employee", type: "text" as const, width: 22 },
              { header: "Cylinder Type", key: "productName", type: "text" as const, width: 26 },
              { header: "Payment Mode", key: "paymentMode", type: "text" as const, width: 34 },
              { header: "Qty Sold", key: "soldQty", type: "int" as const, sumTotal: true },
              { header: "Rate", key: "rate", type: "currency" as const },
              { header: "Total Amount", key: "totalAmt", type: "currency" as const, sumTotal: true },
            ],
            rows: collectCylinderBreakdownRows(closing),
          },
        ]
      : []),
    ...(denomMap.size > 0
      ? [
          {
            name: "Cash Denominations",
            title: `Cash Denomination Tally (${dateLabel})`,
            orientation: "portrait" as const,
            columns: [
              { header: "Note / Coin (Rs.)", key: "note", type: "currency" as const },
              { header: "Count", key: "count", type: "int" as const, sumTotal: true },
              { header: "Total Value", key: "total", type: "currency" as const, sumTotal: true },
            ],
            rows: Array.from(denomMap.entries())
              .sort((a, b) => b[0] - a[0])
              .map(([note, count]) => ({ note, count, total: note * count })),
          },
        ]
      : []),
  ]);
}

export async function exportClosingsRegisterPDF(
  closings: ExportableClosing[],
  dateFrom?: string,
  dateTo?: string
): Promise<void> {
  const agency = await getClientAgencyHeader();
  const period = dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Records";

  const totals = closings.reduce(
    (acc, c) => ({
      deliveries: acc.deliveries + c.totalDeliveries,
      cash: acc.cash + c.cashOnHand,
      online: acc.online + c.totalOnlinePayment,
      udhari: acc.udhari + c.totalUdhari,
      shortage: acc.shortage + c.shortageAmount,
      excess: acc.excess + c.excessAmount,
    }),
    { deliveries: 0, cash: 0, online: 0, udhari: 0, shortage: 0, excess: 0 }
  );

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Daily Closings Register",
    subtitle: `Period: ${period}`,
    filename: `Daily_Closings_Register_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Total Closings", value: pdfInt(closings.length), tone: "info" },
      { label: "Deliveries", value: `${pdfInt(totals.deliveries)} cyl`, tone: "neutral" },
      { label: "Total Cash Handover", value: pdfCurrency(totals.cash), tone: "positive" },
      { label: "Total Online", value: pdfCurrency(totals.online), tone: "info" },
      { label: "Total Udhari", value: pdfCurrency(totals.udhari), tone: "warning" },
    ],
    sections: [
      {
        kind: "table",
        head: [["Date", "Deliveries", "Cash Handover", "Online Payments", "Udhari (Credit)", "Shortage", "Excess", "Status"]],
        body: closings.map((c) => [
          formatDate(c.date),
          pdfInt(c.totalDeliveries),
          pdfCurrency(c.cashOnHand),
          pdfCurrency(c.totalOnlinePayment),
          pdfCurrency(c.totalUdhari),
          c.shortageAmount > 0 ? pdfCurrency(c.shortageAmount) : "-",
          c.excessAmount > 0 ? pdfCurrency(c.excessAmount) : "-",
          c.status,
        ]),
        foot: [[
          "TOTAL",
          pdfInt(totals.deliveries),
          pdfCurrency(totals.cash),
          pdfCurrency(totals.online),
          pdfCurrency(totals.udhari),
          pdfCurrency(totals.shortage),
          pdfCurrency(totals.excess),
          "",
        ]],
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right", fontStyle: "bold" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right" },
          6: { halign: "right" },
        },
      },
    ],
    signatures: ["Cashier", "Manager", "Admin"],
  });
}

export async function exportClosingsRegisterExcel(
  closings: ExportableClosing[],
  dateFrom?: string,
  dateTo?: string
): Promise<void> {
  const period = dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Records";
  await exportSheetsToExcel(`Daily_Closings_Register_${new Date().toISOString().slice(0, 10)}.xlsx`, [
    {
      name: "Closings Register",
      title: "Daily Closings Register",
      subtitle: `Period: ${period}`,
      orientation: "landscape",
      columns: [
        { header: "Date", key: "date", type: "date" },
        { header: "Deliveries", key: "deliveries", type: "int", sumTotal: true },
        { header: "Cash Handover", key: "cashOnHand", type: "currency", sumTotal: true },
        { header: "Online Payments", key: "online", type: "currency", sumTotal: true },
        { header: "Udhari (Credit)", key: "udhari", type: "currency", sumTotal: true },
        { header: "Grand Expected", key: "expected", type: "currency", sumTotal: true },
        { header: "Shortage", key: "shortage", type: "currency", sumTotal: true },
        { header: "Excess", key: "excess", type: "currency", sumTotal: true },
        { header: "Status", key: "status", type: "text" },
        { header: "Notes", key: "notes", type: "text", wrap: true, width: 28 },
      ],
      rows: closings.map((c) => ({
        date: formatDate(c.date),
        deliveries: c.totalDeliveries,
        cashOnHand: c.cashOnHand,
        online: c.totalOnlinePayment,
        udhari: c.totalUdhari,
        expected: c.grandExpected,
        shortage: c.shortageAmount,
        excess: c.excessAmount,
        status: c.status,
        notes: c.notes ?? "",
      })),
    },
  ]);
}

