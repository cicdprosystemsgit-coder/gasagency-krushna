"use client";

import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { formatDate } from "@/lib/utils";

interface DeliveryLedgerRow {
  id: string;
  date: string;
  customerName: string;
  customerType: string;
  productName: string;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  paymentMode: string;
  cashVal: number;
  onlineVal: number;
  creditVal: number;
}

export function DeliveryLedgerExport({
  rows,
  totals,
}: {
  rows: DeliveryLedgerRow[];
  totals: { cash: number; online: number; udhari: number };
}) {
  async function handlePDF() {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Delivery Boy Ledger Report",
      subtitle: `${rows.length} recent deliveries`,
      filename: `Delivery_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Deliveries", value: pdfInt(rows.length), tone: "info" },
        { label: "Cash Collected", value: pdfCurrency(totals.cash), tone: "positive" },
        { label: "Online Collected", value: pdfCurrency(totals.online), tone: "info" },
        { label: "Udhari / Credit", value: pdfCurrency(totals.udhari), tone: "warning" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Date", "Customer", "Product", "Deliv.", "Ret.", "Pend.", "Mode", "Cash", "Online", "Udhari"]],
          body: rows.map((r) => [
            formatDate(r.date),
            r.customerName,
            r.productName,
            pdfInt(r.deliveredQty),
            pdfInt(r.returnedQty),
            pdfInt(r.pendingQty),
            r.paymentMode,
            pdfCurrency(r.cashVal),
            pdfCurrency(r.onlineVal),
            pdfCurrency(r.creditVal),
          ]),
          foot: [[
            "TOTAL",
            `${pdfInt(rows.length)} entries`,
            "",
            pdfInt(rows.reduce((s, r) => s + r.deliveredQty, 0)),
            pdfInt(rows.reduce((s, r) => s + r.returnedQty, 0)),
            pdfInt(rows.reduce((s, r) => s + r.pendingQty, 0)),
            "",
            pdfCurrency(totals.cash),
            pdfCurrency(totals.online),
            pdfCurrency(totals.udhari),
          ]],
          columnStyles: {
            3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" },
            7: { halign: "right" }, 8: { halign: "right" }, 9: { halign: "right" },
          },
        },
      ],
    });
  }

  async function handleExcel() {
    await exportSheetsToExcel(`Delivery_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Delivery Ledger",
        title: "Delivery Boy Delivery Ledger",
        orientation: "landscape",
        kpis: [
          { label: "Cash Collected", value: totals.cash, type: "currency" },
          { label: "Online Collected", value: totals.online, type: "currency" },
          { label: "Udhari / Credit", value: totals.udhari, type: "currency" },
        ],
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Customer", key: "customerName", type: "text", width: 24 },
          { header: "Type", key: "customerType", type: "text" },
          { header: "Product", key: "productName", type: "text" },
          { header: "Delivered", key: "deliveredQty", type: "int", sumTotal: true },
          { header: "Returned", key: "returnedQty", type: "int", sumTotal: true },
          { header: "Pending", key: "pendingQty", type: "int", sumTotal: true },
          { header: "Payment Mode", key: "paymentMode", type: "text" },
          { header: "Cash", key: "cashVal", type: "currency", sumTotal: true },
          { header: "Online", key: "onlineVal", type: "currency", sumTotal: true },
          { header: "Udhari", key: "creditVal", type: "currency", sumTotal: true },
        ],
        rows: rows.map((r) => ({ ...r, date: formatDate(r.date) })),
      },
    ]);
  }

  return <ExportActions onExportPDF={handlePDF} onExportExcel={handleExcel} disabled={rows.length === 0} />;
}

