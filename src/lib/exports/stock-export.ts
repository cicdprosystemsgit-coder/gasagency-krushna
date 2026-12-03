"use client";

import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import type {
  CylinderCategorySummary,
  StaffStockBalance,
  DeliveryBoyUdhariRecord,
} from "@/app/actions/daily-stock-register";

export interface StockRegisterExportPayload {
  selectedDate: string;
  categories: CylinderCategorySummary[];
  staffBalances: StaffStockBalance[];
  expenses: Array<{ id: string; description: string; amount: number; category: string; addedByName: string }>;
  deliveryBoyUdhariList: DeliveryBoyUdhariRecord[];
  cashNotes: Record<string, number>;
  cashTotal: number;
  physicalCounts: Record<string, { full: string; empty: string }>;
}

const DENOM_CONFIG = [
  { key: "n2000", label: "Rs. 2,000 Notes", mult: 2000 },
  { key: "n500", label: "Rs. 500 Notes", mult: 500 },
  { key: "n200", label: "Rs. 200 Notes", mult: 200 },
  { key: "n100", label: "Rs. 100 Notes", mult: 100 },
  { key: "n50", label: "Rs. 50 Notes", mult: 50 },
  { key: "n20", label: "Rs. 20 Notes", mult: 20 },
  { key: "n10", label: "Rs. 10 Notes", mult: 10 },
  { key: "coins", label: "Coins / Loose Cash", mult: 1 },
];

export async function exportStockRegisterPDF(payload: StockRegisterExportPayload): Promise<void> {
  const agency = await getClientAgencyHeader();
  const { selectedDate, categories, staffBalances, expenses, deliveryBoyUdhariList, cashNotes, cashTotal, physicalCounts } = payload;

  const totalOpenFull = categories.reduce((s, c) => s + c.openingFull, 0);
  const totalOpenEmpty = categories.reduce((s, c) => s + c.openingEmpty, 0);
  const totalCloseFull = categories.reduce((s, c) => s + c.closingFull, 0);
  const totalCloseEmpty = categories.reduce((s, c) => s + c.closingEmpty, 0);
  const totalExpAmt = expenses.reduce((s, e) => s + e.amount, 0);
  const totalUdhariOut = deliveryBoyUdhariList.reduce((s, d) => s + (d.totalOutstandingUdhari || 0), 0);

  const stockRows = categories.map((c) => {
    const p = physicalCounts[c.categoryKey];
    const physFull = p?.full !== "" && p?.full !== undefined ? parseInt(p.full, 10) : c.physicalFull ?? c.closingFull;
    const physEmpty = p?.empty !== "" && p?.empty !== undefined ? parseInt(p.empty, 10) : c.physicalEmpty ?? c.closingEmpty;
    const diffF = physFull - c.closingFull;
    const diffE = physEmpty - c.closingEmpty;
    return [
      c.label,
      pdfInt(c.openingFull),
      pdfInt(c.openingEmpty),
      pdfInt(c.loadReceivedFull),
      pdfInt(c.loadReceivedEmpty),
      pdfInt(c.deliveredQty),
      pdfInt(c.ncTvQty),
      pdfInt(c.emptiesReceived),
      pdfInt(c.closingFull),
      pdfInt(c.closingEmpty),
      `${diffF === 0 ? "0" : diffF > 0 ? `+${diffF}` : diffF} / ${diffE === 0 ? "0" : diffE > 0 ? `+${diffE}` : diffE}`,
      c.stockStatus || "NORMAL",
    ];
  });

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Daily Stock Register & Cylinder Tally",
    subtitle: `Register Date: ${selectedDate}`,
    filename: `Stock_Register_${selectedDate}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Opening Full / Empty", value: `${pdfInt(totalOpenFull)} / ${pdfInt(totalOpenEmpty)}`, tone: "neutral" },
      { label: "Closing Full Cylinders", value: pdfInt(totalCloseFull), tone: "info" },
      { label: "Closing Empty Cylinders", value: pdfInt(totalCloseEmpty), tone: "warning" },
      { label: "Counted Cash", value: pdfCurrency(cashTotal), tone: "positive" },
      { label: "Staff Total Udhari", value: pdfCurrency(totalUdhariOut), tone: totalUdhariOut > 0 ? "negative" : "neutral" },
    ],
    sections: [
      {
        kind: "table",
        heading: "1. Product-Wise Full & Empty Cylinder Stock Balance",
        head: [[
          "Product",
          "Open F",
          "Open MT",
          "Plant F (+)",
          "Plant MT (-)",
          "Deliv (-)",
          "NC/TV (-)",
          "MT Recd (+)",
          "Close F",
          "Close MT",
          "Phys Diff (F/MT)",
          "Status",
        ]],
        body: stockRows,
        foot: [[
          "TOTAL",
          pdfInt(totalOpenFull),
          pdfInt(totalOpenEmpty),
          pdfInt(categories.reduce((s, c) => s + c.loadReceivedFull, 0)),
          pdfInt(categories.reduce((s, c) => s + c.loadReceivedEmpty, 0)),
          pdfInt(categories.reduce((s, c) => s + c.deliveredQty, 0)),
          pdfInt(categories.reduce((s, c) => s + c.ncTvQty, 0)),
          pdfInt(categories.reduce((s, c) => s + c.emptiesReceived, 0)),
          pdfInt(totalCloseFull),
          pdfInt(totalCloseEmpty),
          "",
          "",
        ]],
        fontSize: 7.2,
        columnStyles: {
          1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" },
          5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" },
          8: { halign: "right", fontStyle: "bold" }, 9: { halign: "right", fontStyle: "bold" },
          10: { halign: "right" },
        },
      },
      ...(staffBalances.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "2. Delivery Boy & Staff Empty / Short Cylinder Balance",
              head: [["Staff Name", "Loaded", "Delivered", "Unsold Full", "Empties Ret", "Cust Pending", "Short"]],
              body: staffBalances.map((st) => [
                st.staffName,
                pdfInt(st.cylindersIssuedToday),
                pdfInt(st.cylindersDeliveredToday),
                pdfInt(st.fullReturnedToday ?? 0),
                pdfInt(st.emptiesReturnedToday),
                pdfInt(st.customerPendingToday ?? 0),
                pdfInt(st.shortCylindersToday ?? 0),
              ]),
              foot: [[
                "TOTAL",
                pdfInt(staffBalances.reduce((s, b) => s + b.cylindersIssuedToday, 0)),
                pdfInt(staffBalances.reduce((s, b) => s + b.cylindersDeliveredToday, 0)),
                pdfInt(staffBalances.reduce((s, b) => s + (b.fullReturnedToday ?? 0), 0)),
                pdfInt(staffBalances.reduce((s, b) => s + b.emptiesReturnedToday, 0)),
                pdfInt(staffBalances.reduce((s, b) => s + (b.customerPendingToday ?? 0), 0)),
                pdfInt(staffBalances.reduce((s, b) => s + (b.shortCylindersToday ?? 0), 0)),
              ]],
              columnStyles: {
                1: { halign: "right" as const }, 2: { halign: "right" as const }, 3: { halign: "right" as const },
                4: { halign: "right" as const }, 5: { halign: "right" as const }, 6: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
      {
        kind: "table",
        heading: "3. Daily Cash Denominations & Expenses Summary",
        head: [["Denomination", "Count", "Value", "Expense Category / Description", "Expense Amount"]],
        body: (() => {
          const activeDenoms = DENOM_CONFIG.filter((dn) => (cashNotes[dn.key] || 0) > 0);
          return Array.from({ length: Math.max(activeDenoms.length, expenses.length, 1) }).map((_, idx) => {
            const dn = activeDenoms[idx];
            const exp = expenses[idx];
            const count = dn ? cashNotes[dn.key] || 0 : 0;
            const val = dn ? count * dn.mult : 0;
            return [
              dn ? dn.label : "",
              dn ? (dn.key === "coins" ? "-" : pdfInt(count)) : "",
              dn ? pdfCurrency(val) : "",
              exp ? `${exp.category}: ${exp.description}` : "",
              exp ? pdfCurrency(exp.amount) : "",
            ];
          });
        })(),
        foot: [["TOTAL CASH COUNTED", "", pdfCurrency(cashTotal), "TOTAL EXPENSES", pdfCurrency(totalExpAmt)]],
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right", fontStyle: "bold" },
          4: { halign: "right", fontStyle: "bold" },
        },
      },
      ...(deliveryBoyUdhariList.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "4. Delivery Boy Cash Settlement & Udhari",
              head: [["Delivery Boy", "Delivered", "Expected Cash", "Actual Cash", "Shortage", "Udhari Booked?", "Total Outstanding Udhari"]],
              body: deliveryBoyUdhariList.map((d) => [
                d.deliveryBoyName,
                pdfInt(d.totalDelivered),
                pdfCurrency(d.expectedCash),
                pdfCurrency(d.actualCashGiven),
                pdfCurrency(d.shortageAmount),
                d.shortageAddedToUdhari ? "Yes" : "No",
                pdfCurrency(d.totalOutstandingUdhari),
              ]),
              columnStyles: {
                1: { halign: "right" as const }, 2: { halign: "right" as const }, 3: { halign: "right" as const },
                4: { halign: "right" as const }, 6: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
    ],
    signatures: ["Godown Keeper", "Cashier / Staff", "Manager / Admin"],
  });
}

export async function exportStockRegisterExcel(payload: StockRegisterExportPayload): Promise<void> {
  const { selectedDate, categories, staffBalances, expenses, deliveryBoyUdhariList, cashNotes, cashTotal, physicalCounts } = payload;

  await exportSheetsToExcel(`Stock_Register_${selectedDate}.xlsx`, [
    {
      name: "Cylinder Stock",
      title: `Daily Stock Register (${selectedDate})`,
      subtitle: "Full & Empty Cylinder Tally by Product",
      orientation: "landscape",
      kpis: [
        { label: "Closing Full", value: categories.reduce((s, c) => s + c.closingFull, 0), type: "int" },
        { label: "Closing Empty", value: categories.reduce((s, c) => s + c.closingEmpty, 0), type: "int" },
        { label: "Cash Counted", value: cashTotal, type: "currency" },
        { label: "Expenses", value: expenses.reduce((s, e) => s + e.amount, 0), type: "currency" },
      ],
      columns: [
        { header: "Product", key: "label", type: "text", width: 24 },
        { header: "Open Full", key: "openingFull", type: "int", sumTotal: true },
        { header: "Open MT", key: "openingEmpty", type: "int", sumTotal: true },
        { header: "Plant Full (+)", key: "loadReceivedFull", type: "int", sumTotal: true },
        { header: "Plant MT (-)", key: "loadReceivedEmpty", type: "int", sumTotal: true },
        { header: "Delivered (-)", key: "deliveredQty", type: "int", sumTotal: true },
        { header: "NC/TV (-)", key: "ncTvQty", type: "int", sumTotal: true },
        { header: "MT Recd (+)", key: "emptiesReceived", type: "int", sumTotal: true },
        { header: "Close Full", key: "closingFull", type: "int", sumTotal: true },
        { header: "Close MT", key: "closingEmpty", type: "int", sumTotal: true },
        { header: "Physical Full", key: "physFull", type: "int", sumTotal: true },
        { header: "Physical MT", key: "physEmpty", type: "int", sumTotal: true },
        { header: "Status", key: "stockStatus", type: "text" },
      ],
      rows: categories.map((c) => {
        const p = physicalCounts[c.categoryKey];
        const physFull = p?.full !== "" && p?.full !== undefined ? parseInt(p.full, 10) : c.physicalFull ?? c.closingFull;
        const physEmpty = p?.empty !== "" && p?.empty !== undefined ? parseInt(p.empty, 10) : c.physicalEmpty ?? c.closingEmpty;
        return {
          ...c,
          physFull,
          physEmpty,
          stockStatus: c.stockStatus || "NORMAL",
        };
      }),
    },
    {
      name: "Staff Empty & Short Balance",
      title: `Staff Empty & Short Cylinder Ledger (${selectedDate})`,
      orientation: "landscape",
      columns: [
        { header: "Staff Name", key: "staffName", type: "text", width: 24 },
        { header: "Loaded Today", key: "cylindersIssuedToday", type: "int", sumTotal: true },
        { header: "Delivered Today", key: "cylindersDeliveredToday", type: "int", sumTotal: true },
        { header: "Unsold Full Ret", key: "fullReturnedToday", type: "int", sumTotal: true },
        { header: "Empties Returned", key: "emptiesReturnedToday", type: "int", sumTotal: true },
        { header: "Cust Pending MT", key: "customerPendingToday", type: "int", sumTotal: true },
        { header: "Short Cylinders", key: "shortCylindersToday", type: "int", sumTotal: true },
      ],
      rows: staffBalances.map((st) => ({
        staffName: st.staffName,
        cylindersIssuedToday: st.cylindersIssuedToday,
        cylindersDeliveredToday: st.cylindersDeliveredToday,
        fullReturnedToday: st.fullReturnedToday ?? 0,
        emptiesReturnedToday: st.emptiesReturnedToday,
        customerPendingToday: st.customerPendingToday ?? 0,
        shortCylindersToday: st.shortCylindersToday ?? 0,
      })),
    },
    {
      name: "Cash & Expenses",
      title: `Cash Denominations & Expenses (${selectedDate})`,
      orientation: "portrait",
      sections: [
        {
          sectionTitle: "Cash Denominations",
          columns: [
            { header: "Denomination", key: "label", type: "text", width: 24 },
            { header: "Count", key: "count", type: "int", sumTotal: true },
            { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          ],
          rows: DENOM_CONFIG.filter((d) => (cashNotes[d.key] || 0) > 0).map((d) => {
            const count = cashNotes[d.key] || 0;
            return { label: d.label, count: d.key === "coins" ? 1 : count, amount: count * d.mult };
          }),
        },
        {
          sectionTitle: "Day Expenses",
          columns: [
            { header: "Category", key: "category", type: "text" },
            { header: "Description", key: "description", type: "text", wrap: true, width: 32 },
            { header: "Added By", key: "addedByName", type: "text" },
            { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          ],
          rows: expenses,
        },
      ],
    },
    {
      name: "Delivery Boy Udhari",
      title: `Delivery Boy Cash & Udhari (${selectedDate})`,
      orientation: "landscape",
      columns: [
        { header: "Delivery Boy", key: "deliveryBoyName", type: "text", width: 22 },
        { header: "Phone", key: "deliveryBoyPhone", type: "text" },
        { header: "Delivered", key: "totalDelivered", type: "int", sumTotal: true },
        { header: "Expected Cash", key: "expectedCash", type: "currency", sumTotal: true },
        { header: "Actual Cash", key: "actualCashGiven", type: "currency", sumTotal: true },
        { header: "Shortage", key: "shortageAmount", type: "currency", sumTotal: true },
        { header: "Udhari Booked", key: "booked", type: "text" },
        { header: "Total Outstanding Udhari", key: "totalOutstandingUdhari", type: "currency", sumTotal: true },
      ],
      rows: deliveryBoyUdhariList.map((d) => ({
        ...d,
        deliveryBoyPhone: d.deliveryBoyPhone ?? "",
        booked: d.shortageAddedToUdhari ? "Yes" : "No",
      })),
    },
  ]);
}

