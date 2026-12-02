"use client";

import { buildPdfReport, pdfCurrency, pdfInt, pdfSafeText } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import type { MonthlyMasterSheetData, DailyGodownSheetData } from "@/app/actions/monthly-records";

export async function exportMonthlyMasterPDF(data: MonthlyMasterSheetData): Promise<void> {
  const agency = await getClientAgencyHeader();
  const gr = data.grandReconciliation;

  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: `Monthly Master Ledger - ${data.monthLabel}`,
    subtitle: `Period: ${data.dateRangeStr} | Status: ${data.isLocked ? "LOCKED" : "OPEN"}`,
    filename: `Monthly_Master_${data.year}_${String(data.month).padStart(2, "0")}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Cylinder Revenue", value: pdfCurrency(gr.cylinderRevenue), tone: "positive" },
      { label: "Non-Cylinder & Office", value: pdfCurrency(gr.nonCylinderRevenue + gr.otherOfficeReceipts), tone: "info" },
      { label: "Digital Received", value: pdfCurrency(gr.digitalReceivedTotal), tone: "neutral" },
      { label: "Closing Cash In Safe", value: pdfCurrency(gr.closingCashInHand), tone: "warning" },
      { label: "Total Monthly Profit", value: pdfCurrency(gr.totalProfitMonth), tone: gr.totalProfitMonth >= 0 ? "positive" : "negative" },
    ],
    sections: [
      {
        kind: "table",
        heading: "1. Grand Cash Reconciliation",
        head: [["Particulars", "Amount", "Particulars", "Amount"]],
        body: [
          ["Opening Cash Balance", pdfCurrency(gr.openingCash), "Digital Collections Deducted", pdfCurrency(gr.digitalReceivedTotal)],
          ["Cylinder Revenue", pdfCurrency(gr.cylinderRevenue), "Vehicle Fuel & Repairs", pdfCurrency(gr.vehicleFuelAndRepairs)],
          ["Non-Cylinder Revenue", pdfCurrency(gr.nonCylinderRevenue), "Office Expenses", pdfCurrency(gr.officeExpenses)],
          ["Other Office Receipts", pdfCurrency(gr.otherOfficeReceipts), "Other Office Expenses", pdfCurrency(gr.otherOfficeExpenses)],
          ["Credit Recovered", pdfCurrency(gr.creditRecovered), "Salary Advances Paid", pdfCurrency(gr.salaryAdvancePaidTotal)],
          ["Advance Repaid", pdfCurrency(gr.advanceRepaidTotal), "Bank Deposits", pdfCurrency(gr.bankDeposits)],
          ["19 KG Commercial Tracked", pdfCurrency(gr.commercial19KgAmount), "Partner Drawings", pdfCurrency(gr.partnerDrawings)],
        ],
        foot: [["TOTAL MONTHLY PROFIT", pdfCurrency(gr.totalProfitMonth), "CLOSING CASH IN HAND", pdfCurrency(gr.closingCashInHand)]],
        columnStyles: { 1: { halign: "right" }, 3: { halign: "right" } },
      },
      {
        kind: "table",
        heading: "2. Monthly Stock Summary",
        pageBreakBefore: true,
        head: [["Product", "Category", "Opening", "Load", "Sale", "NC", "Closing", "Rate", "Valuation"]],
        body: data.stockDetails.map((s) => [
          s.productName,
          s.category,
          pdfInt(s.openingStock),
          pdfInt(s.loadQty),
          pdfInt(s.saleQty),
          pdfInt(s.ncQty),
          pdfInt(s.closingStock),
          pdfCurrency(s.rate),
          pdfCurrency(s.amount),
        ]),
        foot: [[
          "TOTAL",
          "",
          pdfInt(data.stockDetails.reduce((a, b) => a + b.openingStock, 0)),
          pdfInt(data.stockDetails.reduce((a, b) => a + b.loadQty, 0)),
          pdfInt(data.stockDetails.reduce((a, b) => a + b.saleQty, 0)),
          pdfInt(data.stockDetails.reduce((a, b) => a + b.ncQty, 0)),
          pdfInt(data.stockDetails.reduce((a, b) => a + b.closingStock, 0)),
          "",
          pdfCurrency(data.stockDetails.reduce((a, b) => a + b.amount, 0)),
        ]],
        columnStyles: {
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right" },
          6: { halign: "right", fontStyle: "bold" },
          7: { halign: "right" },
          8: { halign: "right", fontStyle: "bold" },
        },
      },
      {
        kind: "table",
        heading: "3. Staff Salary & Advance Ledger",
        head: [["Employee", "Role", "Prev Advance", "Month Advance", "Repaid", "Monthly Salary", "Net Balance"]],
        body: data.salaryAdvances.map((r) => [
          r.employeeName,
          r.employeeRole.replace(/_/g, " "),
          pdfCurrency(r.prevAdvance),
          pdfCurrency(r.monthAdvance),
          pdfCurrency(r.advanceRepaid),
          pdfCurrency(r.monthlySalary),
          pdfCurrency(r.netBalance),
        ]),
        columnStyles: {
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right" },
          6: { halign: "right", fontStyle: "bold" },
        },
      },
      {
        kind: "table",
        heading: "4. Customer Credit Ledger (Top Active Balances)",
        head: [["Customer Name", "Route / Area", "Opening", "New Udhari", "Deposited", "Closing Balance"]],
        body: data.creditLedgers.slice(0, 60).map((c) => [
          c.name,
          c.routeOrArea || "-",
          pdfCurrency(c.openingCredit),
          pdfCurrency(c.currentCredit),
          pdfCurrency(c.creditDeposited),
          pdfCurrency(c.closingCredit),
        ]),
        foot: [[
          "TOTAL",
          "",
          pdfCurrency(data.creditLedgers.reduce((a, b) => a + b.openingCredit, 0)),
          pdfCurrency(data.creditLedgers.reduce((a, b) => a + b.currentCredit, 0)),
          pdfCurrency(data.creditLedgers.reduce((a, b) => a + b.creditDeposited, 0)),
          pdfCurrency(data.creditLedgers.reduce((a, b) => a + b.closingCredit, 0)),
        ]],
        columnStyles: {
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right", fontStyle: "bold" },
        },
      },
      ...(data.driverDistributions.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "5. Delivery Boy Distribution Matrix",
              head: [["Driver / Point", "14.2 KG", "19 KG", "5 KG Dom", "5 KG Com", "Total Cylinders"]],
              body: [...data.driverDistributions, ...data.specialPoints].map((d) => [
                d.driverName,
                pdfInt(d.cylinder14Qty),
                pdfInt(d.cylinder19Qty),
                pdfInt(d.cylinder5DomQty),
                pdfInt(d.cylinder5ComQty),
                pdfInt(d.totalCylinders),
              ]),
              columnStyles: {
                1: { halign: "right" as const },
                2: { halign: "right" as const },
                3: { halign: "right" as const },
                4: { halign: "right" as const },
                5: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
      ...(data.productProfits.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "6. Product-Wise Profit Breakdown (Selling - Unit Cost)",
              head: [["Product", "Qty Sold", "Avg Sell Rate", "Unit Cost", "Sales Revenue", "Total Unit Cost", "Gross Profit", "Margin %"]],
              body: data.productProfits.map((p) => [
                p.productName,
                pdfInt(p.qtySold),
                pdfCurrency(p.avgSellingRate),
                pdfCurrency(p.unitCost),
                pdfCurrency(p.revenue),
                pdfCurrency(p.cost),
                pdfCurrency(p.profit),
                `${p.marginPercent.toFixed(1)}%`,
              ]),
              foot: [[
                "TOTAL (GROSS PRODUCT PROFIT)",
                pdfInt(data.productProfits.reduce((s, p) => s + p.qtySold, 0)),
                "",
                "",
                pdfCurrency(data.profitSummary.totalRevenue),
                pdfCurrency(data.profitSummary.totalCost),
                pdfCurrency(data.profitSummary.grossProfit),
                `${data.profitSummary.grossMarginPercent.toFixed(1)}%`,
              ]],
              columnStyles: {
                1: { halign: "right" as const },
                2: { halign: "right" as const },
                3: { halign: "right" as const },
                4: { halign: "right" as const },
                5: { halign: "right" as const },
                6: { halign: "right" as const, fontStyle: "bold" as const },
                7: { halign: "right" as const },
              },
            },
          ]
        : []),
      ...(data.dailyProfits.some((d) => d.productBreakdown.length > 0 || d.serviceRevenue > 0)
        ? [
            {
              kind: "table" as const,
              heading: "7. Daily Date-Wise Product Profit Breakdown",
              head: [["Date", "Product", "Qty Sold", "Avg Rate", "Unit Cost", "Sales", "Cost", "Profit"]],
              body: data.dailyProfits.flatMap((d) => {
                const rows = d.productBreakdown.map((p) => [
                  d.dateStr,
                  p.productName,
                  pdfInt(p.qtySold),
                  pdfCurrency(p.avgSellingRate),
                  pdfCurrency(p.unitCost),
                  pdfCurrency(p.revenue),
                  pdfCurrency(p.cost),
                  pdfCurrency(p.profit),
                ]);
                if (d.serviceRevenue > 0) {
                  rows.push([
                    d.dateStr,
                    "Counter Service Fees",
                    "-",
                    "-",
                    pdfCurrency(0),
                    pdfCurrency(d.serviceRevenue),
                    pdfCurrency(0),
                    pdfCurrency(d.serviceProfit),
                  ]);
                }
                return rows;
              }),
              foot: [[
                "TOTAL",
                "",
                pdfInt(data.dailyProfits.reduce((s, d) => s + d.qtySold, 0)),
                "",
                "",
                pdfCurrency(data.profitSummary.totalRevenue),
                pdfCurrency(data.profitSummary.totalCost),
                pdfCurrency(data.profitSummary.grossProfit),
              ]],
              columnStyles: {
                2: { halign: "right" as const },
                3: { halign: "right" as const },
                4: { halign: "right" as const },
                5: { halign: "right" as const },
                6: { halign: "right" as const },
                7: { halign: "right" as const, fontStyle: "bold" as const },
              },
            },
          ]
        : []),
    ],
    signatures: ["Accountant", "Manager", "Owner / Admin"],
  });
}

export async function exportMonthlyMasterExcel(data: MonthlyMasterSheetData): Promise<void> {
  const gr = data.grandReconciliation;
  await exportSheetsToExcel(`Monthly_Master_${data.year}_${String(data.month).padStart(2, "0")}.xlsx`, [
    {
      name: "Grand Reconciliation",
      title: `Monthly Master Ledger - ${data.monthLabel}`,
      subtitle: data.dateRangeStr,
      orientation: "portrait",
      kpis: [
        { label: "Cylinder Revenue", value: gr.cylinderRevenue, type: "currency" },
        { label: "Digital Received", value: gr.digitalReceivedTotal, type: "currency" },
        { label: "Closing Cash", value: gr.closingCashInHand, type: "currency" },
        { label: "Monthly Profit", value: gr.totalProfitMonth, type: "currency" },
      ],
      sections: [
        {
          sectionTitle: "Cash & Profit Summary",
          columns: [
            { header: "Line Item", key: "item", type: "text", width: 38 },
            { header: "Amount", key: "amount", type: "currency", width: 20 },
          ],
          rows: [
            { item: "Opening Cash", amount: gr.openingCash },
            { item: "Cylinder Revenue", amount: gr.cylinderRevenue },
            { item: "Non-Cylinder Revenue", amount: gr.nonCylinderRevenue },
            { item: "Other Office Receipts", amount: gr.otherOfficeReceipts },
            { item: "Credit Recovered", amount: gr.creditRecovered },
            { item: "Advance Repaid", amount: gr.advanceRepaidTotal },
            { item: "(-) Digital Received", amount: gr.digitalReceivedTotal },
            { item: "(-) Vehicle Fuel & Repairs", amount: gr.vehicleFuelAndRepairs },
            { item: "(-) Office Expenses", amount: gr.officeExpenses },
            { item: "(-) Other Office Expenses", amount: gr.otherOfficeExpenses },
            { item: "(-) Salary Advances Paid", amount: gr.salaryAdvancePaidTotal },
            { item: "(-) Bank Deposits", amount: gr.bankDeposits },
            { item: "(-) Partner Drawings", amount: gr.partnerDrawings },
            { item: "19 KG Commercial Sales (Tracked)", amount: gr.commercial19KgAmount },
            { item: "Total Unit Cost (Sold Qty × Unit Cost)", amount: gr.totalCostMonth },
            { item: "Closing Cash In Safe", amount: gr.closingCashInHand },
            { item: "Total Monthly Gross Profit", amount: gr.totalProfitMonth },
            { item: "Net Monthly Profit (After Expenses)", amount: gr.netProfitMonth },
          ],
        },
        {
          sectionTitle: "Digital Collections Reconciliation",
          columns: [
            { header: "Channel", key: "channel", type: "text", width: 24 },
            { header: "Recorded", key: "recorded", type: "currency", sumTotal: true },
            { header: "Bank Received", key: "received", type: "currency", sumTotal: true },
            { header: "Variance", key: "variance", type: "currency", sumTotal: true },
          ],
          rows: data.digitalCollections.map((d) => ({
            channel: pdfSafeText(d.channelLabel),
            recorded: d.recordedAmount,
            received: d.receivedAmount,
            variance: d.variance,
          })),
        },
      ],
    },
    {
      name: "Stock Summary",
      title: `Monthly Stock Details (${data.monthLabel})`,
      orientation: "landscape",
      columns: [
        { header: "Product", key: "productName", type: "text", width: 26 },
        { header: "Category", key: "category", type: "text" },
        { header: "Opening", key: "openingStock", type: "int", sumTotal: true },
        { header: "Load Inward", key: "loadQty", type: "int", sumTotal: true },
        { header: "Sales", key: "saleQty", type: "int", sumTotal: true },
        { header: "NC", key: "ncQty", type: "int", sumTotal: true },
        { header: "Closing", key: "closingStock", type: "int", sumTotal: true },
        { header: "Rate", key: "rate", type: "currency" },
        { header: "Valuation", key: "amount", type: "currency", sumTotal: true },
      ],
      rows: data.stockDetails.map((s) => ({
        productName: s.productName,
        category: s.category,
        openingStock: s.openingStock,
        loadQty: s.loadQty,
        saleQty: s.saleQty,
        ncQty: s.ncQty,
        closingStock: s.closingStock,
        rate: s.rate,
        amount: s.amount,
      })),
    },
    {
      name: "Salaries & Advances",
      title: `Staff Salaries & Advances (${data.monthLabel})`,
      orientation: "landscape",
      columns: [
        { header: "Employee", key: "employeeName", type: "text", width: 24 },
        { header: "Role", key: "employeeRole", type: "text" },
        { header: "Prev Advance", key: "prevAdvance", type: "currency", sumTotal: true },
        { header: "Month Advance", key: "monthAdvance", type: "currency", sumTotal: true },
        { header: "Repaid", key: "advanceRepaid", type: "currency", sumTotal: true },
        { header: "Monthly Salary", key: "monthlySalary", type: "currency", sumTotal: true },
        { header: "Net Balance", key: "netBalance", type: "currency", sumTotal: true },
      ],
      rows: data.salaryAdvances.map((r) => ({ ...r, employeeRole: r.employeeRole.replace(/_/g, " ") })),
    },
    {
      name: "Credit Ledger",
      title: `Customer Credit Ledger (${data.monthLabel})`,
      orientation: "landscape",
      columns: [
        { header: "Customer", key: "name", type: "text", width: 26 },
        { header: "Route / Area", key: "routeOrArea", type: "text", width: 20 },
        { header: "Opening Credit", key: "openingCredit", type: "currency", sumTotal: true },
        { header: "Current Credit", key: "currentCredit", type: "currency", sumTotal: true },
        { header: "Deposited", key: "creditDeposited", type: "currency", sumTotal: true },
        { header: "Closing Balance", key: "closingCredit", type: "currency", sumTotal: true },
      ],
      rows: data.creditLedgers.map((c) => ({ ...c, routeOrArea: c.routeOrArea ?? "" })),
    },
    {
      name: "Driver Distribution",
      title: `Delivery Distribution (${data.monthLabel})`,
      orientation: "landscape",
      columns: [
        { header: "Driver / Point", key: "driverName", type: "text", width: 24 },
        { header: "14.2 KG", key: "cylinder14Qty", type: "int", sumTotal: true },
        { header: "19 KG", key: "cylinder19Qty", type: "int", sumTotal: true },
        { header: "5 KG Dom", key: "cylinder5DomQty", type: "int", sumTotal: true },
        { header: "5 KG Com", key: "cylinder5ComQty", type: "int", sumTotal: true },
        { header: "Total", key: "totalCylinders", type: "int", sumTotal: true },
      ],
      rows: [...data.driverDistributions, ...data.specialPoints].map((d) => ({ ...d })),
    },
    {
      name: "Fleet & Bank",
      title: `Fleet Expenses & Bank Balances (${data.monthLabel})`,
      orientation: "landscape",
      sections: [
        {
          sectionTitle: "Vehicle Expenses",
          columns: [
            { header: "Vehicle No", key: "vehicleNo", type: "text" },
            { header: "Name", key: "vehicleName", type: "text" },
            { header: "Maintenance", key: "maintenanceExpense", type: "currency", sumTotal: true },
            { header: "Diesel", key: "dieselExpense", type: "currency", sumTotal: true },
            { header: "Total", key: "totalExpense", type: "currency", sumTotal: true },
          ],
          rows: data.vehicleExpenses.map((v) => ({ ...v })),
        },
        {
          sectionTitle: "Bank Accounts",
          columns: [
            { header: "Bank Name", key: "bankName", type: "text" },
            { header: "Account No", key: "accountNo", type: "text" },
            { header: "Opening", key: "openingBalance", type: "currency", sumTotal: true },
            { header: "Credit", key: "creditAmount", type: "currency", sumTotal: true },
            { header: "Debit", key: "debitAmount", type: "currency", sumTotal: true },
            { header: "Closing", key: "closingBalance", type: "currency", sumTotal: true },
          ],
          rows: data.bankAccounts.map((b) => ({ ...b, accountNo: b.accountNo ?? "" })),
        },
      ],
    },
    {
      name: "Profit Breakdown",
      title: `Daily & Product-Wise Profit (${data.monthLabel})`,
      orientation: "landscape",
      sections: [
        {
          sectionTitle: "Product-Wise Profit (Selling Total - Qty x Unit Cost)",
          columns: [
            { header: "Product", key: "productName", type: "text", width: 28 },
            { header: "Qty Sold", key: "qtySold", type: "int", sumTotal: true },
            { header: "Avg Sell Rate", key: "avgSellingRate", type: "currency" },
            { header: "Unit Cost", key: "unitCost", type: "currency" },
            { header: "Sales Revenue", key: "revenue", type: "currency", sumTotal: true },
            { header: "Total Unit Cost", key: "cost", type: "currency", sumTotal: true },
            { header: "Gross Profit", key: "profit", type: "currency", sumTotal: true },
            { header: "Margin %", key: "marginPercent", type: "text" },
          ],
          rows: data.productProfits.map((p) => ({
            productName: p.productName,
            qtySold: p.qtySold,
            avgSellingRate: p.avgSellingRate,
            unitCost: p.unitCost,
            revenue: p.revenue,
            cost: p.cost,
            profit: p.profit,
            marginPercent: `${p.marginPercent.toFixed(1)}%`,
          })),
        },
        {
          sectionTitle: "Daily Profit Ledger (01 to 31)",
          columns: [
            { header: "Date", key: "dateStr", type: "text", width: 16 },
            { header: "Qty Sold", key: "qtySold", type: "int", sumTotal: true },
            { header: "Sales Revenue", key: "revenue", type: "currency", sumTotal: true },
            { header: "Unit Cost", key: "cost", type: "currency", sumTotal: true },
            { header: "Gross Profit", key: "profit", type: "currency", sumTotal: true },
            { header: "Expenses", key: "expenses", type: "currency", sumTotal: true },
            { header: "Net Profit", key: "netProfit", type: "currency", sumTotal: true },
          ],
          rows: data.dailyProfits.map((d) => ({
            dateStr: d.dateStr,
            qtySold: d.qtySold,
            revenue: d.revenue,
            cost: d.cost,
            profit: d.profit,
            expenses: d.expenses,
            netProfit: d.netProfit,
          })),
        },
        {
          sectionTitle: "Daily Date-Wise Product Breakdown",
          columns: [
            { header: "Date", key: "dateStr", type: "text", width: 14 },
            { header: "Product", key: "productName", type: "text", width: 26 },
            { header: "Qty Sold", key: "qtySold", type: "int", sumTotal: true },
            { header: "Avg Sell Rate", key: "avgSellingRate", type: "currency" },
            { header: "Unit Cost", key: "unitCost", type: "currency" },
            { header: "Sales Revenue", key: "revenue", type: "currency", sumTotal: true },
            { header: "Total Unit Cost", key: "cost", type: "currency", sumTotal: true },
            { header: "Profit", key: "profit", type: "currency", sumTotal: true },
            { header: "Margin %", key: "marginPercent", type: "text" },
          ],
          rows: data.dailyProfits.flatMap((d) => {
            const productRows = d.productBreakdown.map((p) => ({
              dateStr: d.dateStr,
              productName: p.productName,
              qtySold: p.qtySold,
              avgSellingRate: p.avgSellingRate,
              unitCost: p.unitCost,
              revenue: p.revenue,
              cost: p.cost,
              profit: p.profit,
              marginPercent: `${p.marginPercent.toFixed(1)}%`,
            }));
            if (d.serviceRevenue > 0) {
              productRows.push({
                dateStr: d.dateStr,
                productName: "Counter Service Fees (No Stock Product)",
                qtySold: 0,
                avgSellingRate: 0,
                unitCost: 0,
                revenue: d.serviceRevenue,
                cost: 0,
                profit: d.serviceProfit,
                marginPercent: "100.0%",
              });
            }
            return productRows;
          }),
        },
      ],
    },
  ]);
}

export async function exportDailyGodownDayPDF(d: DailyGodownSheetData): Promise<void> {
  const agency = await getClientAgencyHeader();
  await buildPdfReport({
    agencyName: agency.name,
    agencySubtitle: agency.subtitle,
    title: "Daily Godown Sheet",
    subtitle: `Date: ${d.dateStr}`,
    filename: `Daily_Godown_Sheet_${d.date.slice(0, 10)}.pdf`,
    orientation: "landscape",
    kpis: [
      { label: "Counter Sales", value: `${pdfInt(d.counterSalesQty)} cyl / ${pdfCurrency(d.counterSalesAmount)}`, tone: "info" },
      { label: "Counted Cash", value: pdfCurrency(d.totalCountedCash), tone: "positive" },
      { label: "Total Collection", value: pdfCurrency(d.totalDailyCollection), tone: "positive" },
      { label: "Godown Expenses", value: pdfCurrency(d.totalGodownExpenses), tone: "warning" },
    ],
    sections: [
      {
        kind: "table",
        heading: "1. Stock Movement Summary",
        head: [["Product", "Open Full", "Open MT", "Load Full", "Load MT", "Disp Full", "Disp MT", "NC", "TV", "Close Full", "Close MT"]],
        body: d.stockMovements.map((m) => [
          m.productName,
          pdfInt(m.openingFull),
          pdfInt(m.openingEmpty),
          pdfInt(m.loadFull),
          pdfInt(m.loadEmpty),
          pdfInt(m.dispatchedFull),
          pdfInt(m.dispatchedEmpty),
          pdfInt(m.ncQty),
          pdfInt(m.tvQty),
          pdfInt(m.closingFull),
          pdfInt(m.closingEmpty),
        ]),
        columnStyles: {
          1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" },
          5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" },
          9: { halign: "right", fontStyle: "bold" }, 10: { halign: "right", fontStyle: "bold" },
        },
      },
      ...(d.vehicleDispatches.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "2. Vehicle Dispatches",
              head: [["Vehicle", "Driver", "14.2 Full", "14.2 MT", "19 Full", "19 MT", "5 Full", "Loaded", "Returned"]],
              body: d.vehicleDispatches.map((v) => [
                v.vehicleNo,
                v.driverName,
                pdfInt(v.cylinder14Full),
                pdfInt(v.cylinder14Empty),
                pdfInt(v.cylinder19Full),
                pdfInt(v.cylinder19Empty),
                pdfInt(v.cylinder5Full),
                pdfInt(v.totalLoaded),
                pdfInt(v.totalReturned),
              ]),
              columnStyles: {
                2: { halign: "right" as const }, 3: { halign: "right" as const }, 4: { halign: "right" as const },
                5: { halign: "right" as const }, 6: { halign: "right" as const }, 7: { halign: "right" as const },
                8: { halign: "right" as const },
              },
            },
          ]
        : []),
      ...(d.physicalStockAudit.length > 0
        ? [
            {
              kind: "table" as const,
              heading: "3. Physical vs Computer Stock Audit",
              head: [["Product", "Physical Full", "Physical MT", "Computer Full", "Computer MT", "Diff Full", "Diff MT"]],
              body: d.physicalStockAudit.map((p) => [
                p.productName,
                pdfInt(p.physicalFull),
                pdfInt(p.physicalEmpty),
                pdfInt(p.computerFull),
                pdfInt(p.computerEmpty),
                pdfInt(p.diffFull),
                pdfInt(p.diffEmpty),
              ]),
              columnStyles: {
                1: { halign: "right" as const }, 2: { halign: "right" as const }, 3: { halign: "right" as const },
                4: { halign: "right" as const }, 5: { halign: "right" as const }, 6: { halign: "right" as const },
              },
            },
          ]
        : []),
      ...(() => {
        const activeDenoms = d.cashDenominations.filter((c) => c.count > 0);
        if (activeDenoms.length === 0) return [];
        return [
          {
            kind: "table" as const,
            heading: "4. Cash Denominations Count",
            head: [["Denomination", "Count", "Amount"]],
            body: activeDenoms.map((c) => [
              c.denomination === 0 ? "Coins" : `Rs. ${c.denomination}`,
              pdfInt(c.count),
              pdfCurrency(c.total),
            ]),
            foot: [["TOTAL COUNTED CASH", pdfInt(activeDenoms.reduce((s, c) => s + c.count, 0)), pdfCurrency(d.totalCountedCash)]],
            columnStyles: {
              1: { halign: "right" as const },
              2: { halign: "right" as const, fontStyle: "bold" as const },
            },
          },
        ];
      })(),
    ],
    signatures: ["Godown Keeper", "Manager", "Admin"],
  });
}

export async function exportDailyGodownDayExcel(d: DailyGodownSheetData): Promise<void> {
  await exportSheetsToExcel(`Daily_Godown_Sheet_${d.date.slice(0, 10)}.xlsx`, [
    {
      name: "Stock Movements",
      title: `Daily Godown Sheet - ${d.dateStr}`,
      orientation: "landscape",
      kpis: [
        { label: "Counter Sales", value: d.counterSalesAmount, type: "currency" },
        { label: "Counted Cash", value: d.totalCountedCash, type: "currency" },
        { label: "Total Collection", value: d.totalDailyCollection, type: "currency" },
        { label: "Godown Expenses", value: d.totalGodownExpenses, type: "currency" },
      ],
      columns: [
        { header: "Product", key: "productName", type: "text", width: 24 },
        { header: "Open Full", key: "openingFull", type: "int", sumTotal: true },
        { header: "Open MT", key: "openingEmpty", type: "int", sumTotal: true },
        { header: "Load Full", key: "loadFull", type: "int", sumTotal: true },
        { header: "Load MT", key: "loadEmpty", type: "int", sumTotal: true },
        { header: "Disp Full", key: "dispatchedFull", type: "int", sumTotal: true },
        { header: "Disp MT", key: "dispatchedEmpty", type: "int", sumTotal: true },
        { header: "NC", key: "ncQty", type: "int", sumTotal: true },
        { header: "TV", key: "tvQty", type: "int", sumTotal: true },
        { header: "Close Full", key: "closingFull", type: "int", sumTotal: true },
        { header: "Close MT", key: "closingEmpty", type: "int", sumTotal: true },
      ],
      rows: d.stockMovements.map((m) => ({ ...m })),
    },
    {
      name: "Dispatches & Cash",
      title: `Vehicle Dispatches & Cash Audit (${d.dateStr})`,
      orientation: "landscape",
      sections: [
        {
          sectionTitle: "Vehicle Dispatches",
          columns: [
            { header: "Vehicle", key: "vehicleNo", type: "text" },
            { header: "Driver", key: "driverName", type: "text" },
            { header: "14.2 Full", key: "cylinder14Full", type: "int", sumTotal: true },
            { header: "14.2 MT", key: "cylinder14Empty", type: "int", sumTotal: true },
            { header: "19 Full", key: "cylinder19Full", type: "int", sumTotal: true },
            { header: "19 MT", key: "cylinder19Empty", type: "int", sumTotal: true },
            { header: "5 Full", key: "cylinder5Full", type: "int", sumTotal: true },
            { header: "Total Loaded", key: "totalLoaded", type: "int", sumTotal: true },
            { header: "Total Returned", key: "totalReturned", type: "int", sumTotal: true },
          ],
          rows: d.vehicleDispatches.map((v) => ({ ...v })),
        },
        ...(() => {
          const activeDenoms = d.cashDenominations.filter((c) => c.count > 0);
          if (activeDenoms.length === 0) return [];
          return [
            {
              sectionTitle: "Cash Denominations",
              columns: [
                { header: "Denomination", key: "denomination", type: "currency" as const },
                { header: "Count", key: "count", type: "int" as const, sumTotal: true },
                { header: "Total", key: "total", type: "currency" as const, sumTotal: true },
              ],
              rows: activeDenoms.map((c) => ({ ...c })),
            },
          ];
        })(),
      ],
    },
  ]);
}

