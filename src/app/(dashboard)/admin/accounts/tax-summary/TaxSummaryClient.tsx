"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency } from "@/lib/utils";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import {
  TrendingUp,
  TrendingDown,
  Percent,
  Calendar,
  ChevronDown,
  Building,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Briefcase,
  Layers,
  Activity,
  AlertCircle
} from "lucide-react";

interface TaxSummaryClientProps {
  initialData: any;
  defaultFY: string;
}

export function TaxSummaryClient({ initialData, defaultFY }: TaxSummaryClientProps) {
  const router = useRouter();
  const [fy, setFy] = useState(defaultFY);
  const [isPending, startTransition] = useTransition();

  const handleFYChange = (newFy: string) => {
    setFy(newFy);
    startTransition(() => {
      router.push(`/admin/accounts/tax-summary?fy=${newFy}`);
    });
  };

  if (initialData.error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center max-w-lg mx-auto mt-10">
        <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-red-800 mb-1">Error Generating Summary</h3>
        <p className="text-sm text-red-600 mb-4">{initialData.error}</p>
        <button
          onClick={() => handleFYChange(defaultFY)}
          className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition"
        >
          Reset to Current FY
        </button>
      </div>
    );
  }

  const { metrics, expensesByCategory, fdInterestDetails, loanDetails, fyStart, fyEnd } = initialData;

  const handleExportPDF = async () => {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Tax & ITR Financial Statement (FY 20${fy})`,
      subtitle: `Period: ${fyStart} to ${fyEnd}`,
      filename: `Tax_ITR_Summary_FY_${fy}.pdf`,
      orientation: "portrait",
      accentColor: [67, 56, 202],
      kpis: [
        { label: "Gross Revenue", value: pdfCurrency(metrics.totalRevenue), tone: "positive" },
        { label: "Total COGS", value: pdfCurrency(metrics.totalCogs), tone: "neutral" },
        { label: "Operating Expenses", value: pdfCurrency(metrics.totalOperatingExpenses), tone: "warning" },
        { label: "Net Taxable Profit", value: pdfCurrency(metrics.netProfit), tone: metrics.netProfit >= 0 ? "positive" : "negative" },
      ],
      sections: [
        {
          kind: "table",
          heading: "1. P&L and Tax Computation Summary",
          head: [["Particulars", "Amount / Value"]],
          body: [
            ["Refill Deliveries Revenue", pdfCurrency(metrics.revenueDeliveries)],
            ["Commercial Sales Revenue", pdfCurrency(metrics.revenueCommercial)],
            ["Office / Accessory Sales Revenue", pdfCurrency(metrics.revenueOffice)],
            ["TOTAL GROSS REVENUE", pdfCurrency(metrics.totalRevenue)],
            ["(-) Cost of Cylinder Stock (COGS)", pdfCurrency(metrics.totalCogs)],
            ["GROSS PROFIT", pdfCurrency(metrics.grossProfit)],
            ["Gross Profit Margin (%)", `${Number(metrics.grossMargin).toFixed(2)}%`],
            ["(-) Staff Salaries & Bonuses", pdfCurrency(metrics.totalSalaries)],
            ["(-) Operating Expenses", pdfCurrency(metrics.totalExpenses)],
            ["(-) Bad Debts Written Off", pdfCurrency(metrics.totalBadDebts)],
            ["TOTAL OPERATING EXPENSES", pdfCurrency(metrics.totalOperatingExpenses)],
            ["NET TAXABLE PROFIT", pdfCurrency(metrics.netProfit)],
            ["Net Profit Margin (%)", `${Number(metrics.netMargin).toFixed(2)}%`],
            ["Owner Drawings", pdfCurrency(metrics.totalDrawings)],
            ["FD / RD Interest Earned", pdfCurrency(metrics.totalFdInterest)],
            ["Loan EMIs Paid", pdfCurrency(metrics.totalEmiPaid)],
            ["Loan Penalty / Additional Interest Paid", pdfCurrency(metrics.totalPenaltyPaid)],
            [`Total GST Collected (${metrics.gstTotalInvoices} invoices)`, pdfCurrency(metrics.totalGstCollected)],
          ],
          columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
        },
        ...(expensesByCategory.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "2. Operating Expenses by Category",
                head: [["Expense Category", "Total Amount"]],
                body: expensesByCategory.map((exp: any) => [exp.category, pdfCurrency(exp.amount)]),
                foot: [["TOTAL EXPENSES", pdfCurrency(expensesByCategory.reduce((s: number, e: any) => s + e.amount, 0))]],
                columnStyles: { 1: { halign: "right" as const, fontStyle: "bold" as const } },
              },
            ]
          : []),
        ...(fdInterestDetails.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "3. Fixed Deposit Interest Earned",
                head: [["Bank Name", "Ref ID", "Principal", "Rate (%)", "Days", "Interest Earned"]],
                body: fdInterestDetails.map((fd: any) => [
                  fd.bankName,
                  fd.accountRef,
                  pdfCurrency(fd.principal),
                  `${fd.rate}%`,
                  String(fd.daysInPeriod),
                  pdfCurrency(fd.interestEarned),
                ]),
                columnStyles: { 2: { halign: "right" as const }, 3: { halign: "right" as const }, 4: { halign: "right" as const }, 5: { halign: "right" as const, fontStyle: "bold" as const } },
              },
            ]
          : []),
        ...(loanDetails.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "4. Loan & EMI Repayments",
                head: [["Bank Name", "Loan Ref", "Principal", "Rate (%)", "EMI Paid", "Penalty / Int."]],
                body: loanDetails.map((l: any) => [
                  l.bankName,
                  l.loanRef,
                  pdfCurrency(l.principal),
                  `${l.rate}%`,
                  pdfCurrency(l.emiPaidAmount),
                  pdfCurrency(l.penaltyPaidAmount),
                ]),
                columnStyles: { 2: { halign: "right" as const }, 3: { halign: "right" as const }, 4: { halign: "right" as const }, 5: { halign: "right" as const } },
              },
            ]
          : []),
      ],
      signatures: ["Prepared By", "Chartered Accountant / Auditor", "Proprietor / Partner"],
    });
  };

  const handleExportExcel = async () => {
    await exportSheetsToExcel(`Tax_Summary_FY_${fy}.xlsx`, [
      {
        name: "ITR & P&L Summary",
        title: `ITR Consolidated Statement (FY 20${fy})`,
        subtitle: `Period: ${fyStart} to ${fyEnd}`,
        orientation: "portrait",
        kpis: [
          { label: "Gross Revenue", value: metrics.totalRevenue, type: "currency" },
          { label: "Total COGS", value: metrics.totalCogs, type: "currency" },
          { label: "Operating Expenses", value: metrics.totalOperatingExpenses, type: "currency" },
          { label: "Net Taxable Profit", value: metrics.netProfit, type: "currency" },
        ],
        sections: [
          {
            sectionTitle: "Financial & Tax Statement",
            columns: [
              { header: "Metric / Particulars", key: "label", type: "text", width: 40 },
              { header: "Amount / Value", key: "value", type: "currency", width: 22 },
            ],
            rows: [
              { label: "Revenue - Refill Deliveries", value: metrics.revenueDeliveries },
              { label: "Revenue - Commercial Sales", value: metrics.revenueCommercial },
              { label: "Revenue - Office / Accessory Sales", value: metrics.revenueOffice },
              { label: "Total Gross Revenue", value: metrics.totalRevenue },
              { label: "Cost of Cylinder Stock (COGS)", value: metrics.totalCogs },
              { label: "Gross Profit", value: metrics.grossProfit },
              { label: "Staff Salaries & Bonuses", value: metrics.totalSalaries },
              { label: "Operating Expenses", value: metrics.totalExpenses },
              { label: "Bad Debts Written Off", value: metrics.totalBadDebts },
              { label: "Total Operating Expenses", value: metrics.totalOperatingExpenses },
              { label: "Net Taxable Profit", value: metrics.netProfit },
              { label: "Owner Drawings", value: metrics.totalDrawings },
              { label: "FD / RD Interest Earned", value: metrics.totalFdInterest },
              { label: "Loan EMIs Paid", value: metrics.totalEmiPaid },
              { label: "Loan Penalty / Additional Interest Paid", value: metrics.totalPenaltyPaid },
              { label: "Total GST Collected", value: metrics.totalGstCollected },
            ],
          },
          {
            sectionTitle: "Operating Expenses by Category",
            columns: [
              { header: "Category", key: "category", type: "text", width: 32 },
              { header: "Amount", key: "amount", type: "currency", sumTotal: true },
            ],
            rows: expensesByCategory.map((e: any) => ({ category: e.category, amount: e.amount })),
          },
        ],
      },
      {
        name: "FD & Loans",
        title: `Bank Fixed Deposits & Loans (FY 20${fy})`,
        subtitle: `Period: ${fyStart} to ${fyEnd}`,
        orientation: "landscape",
        sections: [
          {
            sectionTitle: "Fixed Deposit Interest Breakdown",
            columns: [
              { header: "Bank Name", key: "bankName", type: "text", width: 24 },
              { header: "Reference ID", key: "accountRef", type: "text", width: 18 },
              { header: "Principal", key: "principal", type: "currency", sumTotal: true },
              { header: "Rate (%)", key: "rate", type: "percent" },
              { header: "Overlap Days", key: "daysInPeriod", type: "int" },
              { header: "Interest Earned", key: "interestEarned", type: "currency", sumTotal: true },
            ],
            rows: fdInterestDetails,
          },
          {
            sectionTitle: "Loan & EMI Repayments",
            columns: [
              { header: "Bank Name", key: "bankName", type: "text", width: 24 },
              { header: "Loan Ref ID", key: "loanRef", type: "text", width: 18 },
              { header: "Principal", key: "principal", type: "currency", sumTotal: true },
              { header: "Rate (%)", key: "rate", type: "percent" },
              { header: "EMI Paid", key: "emiPaidAmount", type: "currency", sumTotal: true },
              { header: "Penalty / Interest Paid", key: "penaltyPaidAmount", type: "currency", sumTotal: true },
            ],
            rows: loanDetails,
          },
        ],
      },
    ]);
  };

  const yearsList = ["2023-24", "2024-25", "2025-26", "2026-27", "2027-28"];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Screen Controls & Header actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white/70 backdrop-blur-md p-4 rounded-3xl border border-slate-100 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-50 rounded-2xl">
            <Calendar className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Select Assessment Period</label>
            <div className="relative inline-block mt-0.5">
              <select
                value={fy}
                onChange={(e) => handleFYChange(e.target.value)}
                disabled={isPending}
                className="appearance-none pr-8 pl-1 py-0.5 bg-transparent border-none text-slate-700 text-sm font-bold focus:outline-none focus:ring-0 cursor-pointer disabled:opacity-50"
              >
                {yearsList.map((y) => (
                  <option key={y} value={y}>
                    Financial Year {y.length >= 7 ? y : `20${y}`}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-0 top-1.5 w-4 h-4 text-slate-500 pointer-events-none" />
            </div>
          </div>
        </div>

        <ExportActions
          onExportPDF={handleExportPDF}
          onExportExcel={handleExportExcel}
          pdfLabel="Export Statement PDF"
          excelLabel="Export Tax Excel"
          size="md"
        />
      </div>

      {/* Top metrics grids */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Revenue Widget */}
        <div className="relative overflow-hidden bg-gradient-to-br from-emerald-50 to-emerald-100/50 border border-emerald-100 rounded-3xl p-6 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Gross Agency Revenue</p>
              <h3 className="text-3xl font-extrabold text-emerald-950 mt-2">{formatCurrency(metrics.totalRevenue)}</h3>
            </div>
            <div className="p-3 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 text-emerald-700">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-emerald-800">
            <span className="font-semibold">{metrics.gstTotalInvoices} Tax Invoices</span>
            <span className="text-emerald-500">|</span>
            <span>Incl. Cash & Credit Refills</span>
          </div>
        </div>

        {/* Cost of Cylinders (COGS) */}
        <div className="relative overflow-hidden bg-gradient-to-br from-rose-50 to-rose-100/50 border border-rose-100 rounded-3xl p-6 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-rose-800 uppercase tracking-wider">Cost of Cylinders (COGS)</p>
              <h3 className="text-3xl font-extrabold text-rose-950 mt-2">{formatCurrency(metrics.totalCogs)}</h3>
            </div>
            <div className="p-3 bg-rose-500/10 rounded-2xl border border-rose-500/20 text-rose-700">
              <TrendingDown className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-rose-800">
            <span className="font-bold">GP Margin: {metrics.grossMargin.toFixed(1)}%</span>
            <span className="text-rose-500">|</span>
            <span>Gross Profit: {formatCurrency(metrics.grossProfit)}</span>
          </div>
        </div>

        {/* Net Taxable Profit */}
        <div className="relative overflow-hidden bg-gradient-to-br from-indigo-50 to-indigo-100/50 border border-indigo-100 rounded-3xl p-6 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-indigo-800 uppercase tracking-wider">Net Taxable Profit</p>
              <h3 className="text-3xl font-extrabold text-indigo-950 mt-2">{formatCurrency(metrics.netProfit)}</h3>
            </div>
            <div className="p-3 bg-indigo-500/10 rounded-2xl border border-indigo-500/20 text-indigo-700">
              <Percent className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-indigo-800">
            <span className="font-bold">Net Margin: {metrics.netMargin.toFixed(1)}%</span>
            <span className="text-indigo-500">|</span>
            <span>Target Range: 8% - 12%</span>
          </div>
        </div>
      </div>

      {/* Structured breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Revenue Sources Breakdown */}
        <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-1.5 h-3 bg-emerald-500 rounded-full"></span>
              Revenue Streams Breakdown
            </h4>
            <span className="text-xs font-bold text-slate-400">Consolidated</span>
          </div>

          <div className="space-y-3.5">
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
              <div>
                <p className="text-xs font-bold text-slate-700">Refill Deliveries Collection</p>
                <p className="text-[10px] text-slate-400">Domestic gas refill invoices</p>
              </div>
              <span className="text-sm font-extrabold text-slate-800">{formatCurrency(metrics.revenueDeliveries)}</span>
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
              <div>
                <p className="text-xs font-bold text-slate-700">Commercial Refills Sales</p>
                <p className="text-[10px] text-slate-400">19kg cylinders and bulk business sales</p>
              </div>
              <span className="text-sm font-extrabold text-slate-800">{formatCurrency(metrics.revenueCommercial)}</span>
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
              <div>
                <p className="text-xs font-bold text-slate-700">Office Connections & Regulator Sales</p>
                <p className="text-[10px] text-slate-400">New connections, pipes, stove service fees</p>
              </div>
              <span className="text-sm font-extrabold text-slate-800">{formatCurrency(metrics.revenueOffice)}</span>
            </div>
          </div>
        </div>

        {/* GST Invoicing Ledger */}
        <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-1.5 h-3 bg-indigo-500 rounded-full"></span>
              GST Collection Ledger
            </h4>
            <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">Active Invoices</span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 rounded-2xl text-center">
              <p className="text-[10px] font-bold text-slate-400 uppercase">GST Taxable Value</p>
              <p className="text-lg font-extrabold text-slate-800 mt-1">{formatCurrency(metrics.gstSubtotal)}</p>
            </div>
            <div className="p-4 bg-indigo-50/50 border border-indigo-100/50 rounded-2xl text-center">
              <p className="text-[10px] font-bold text-indigo-600 uppercase">GST Amount Collected</p>
              <p className="text-lg font-extrabold text-indigo-800 mt-1">{formatCurrency(metrics.totalGstCollected)}</p>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 px-1 pt-1">
            <span>Total Invoices Generated: <strong className="text-slate-800">{metrics.gstTotalInvoices}</strong></span>
            <span>Combined Total: <strong className="text-slate-800">{formatCurrency(metrics.gstSubtotal + metrics.totalGstCollected)}</strong></span>
          </div>
        </div>
      </div>

      {/* Operating Expenses list */}
      <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-50 pb-3">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <span className="w-1.5 h-3 bg-rose-500 rounded-full"></span>
            Operating & Administrative Costs
          </h4>
          <span className="text-xs font-bold text-slate-400">Total: {formatCurrency(metrics.totalOperatingExpenses)}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 rounded-2xl">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Staff Salaries & Bonuses</p>
            <p className="text-xl font-extrabold text-slate-800 mt-1">{formatCurrency(metrics.totalSalaries)}</p>
            <p className="text-[10px] text-slate-400 mt-1">Excludes owner drawings</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-2xl">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Office Expenses</p>
            <p className="text-xl font-extrabold text-slate-800 mt-1">{formatCurrency(metrics.totalExpenses)}</p>
            <p className="text-[10px] text-slate-400 mt-1">Rent, fuel, maintenance, billing</p>
          </div>
          <div className="p-4 bg-slate-50 rounded-2xl">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Bad Debts Written Off</p>
            <p className="text-xl font-extrabold text-slate-800 mt-1">{formatCurrency(metrics.totalBadDebts)}</p>
            <p className="text-[10px] text-slate-400 mt-1">Unrecoverable personal udhaari</p>
          </div>
        </div>

        {/* Expenses category breakdown list */}
        {expensesByCategory.length > 0 ? (
          <div className="pt-2">
            <p className="text-xs font-bold text-slate-600 mb-2">Category Breakdown</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {expensesByCategory.map((exp: any) => (
                <div key={exp.category} className="flex items-center justify-between p-3 border border-slate-100 rounded-2xl text-xs">
                  <span className="font-semibold text-slate-700 truncate max-w-[120px]">{exp.category}</span>
                  <span className="font-bold text-slate-800">{formatCurrency(exp.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 text-center py-4">No itemized category expenses logged during this period.</p>
        )}
      </div>

      {/* Non-Operating Capital & Investments */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Capital Drawings */}
        <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2 border-b border-slate-50 pb-3">
            <span className="w-1.5 h-3 bg-amber-500 rounded-full"></span>
            Owner Draw Pool (Capital Outflow)
          </h4>
          <div className="p-4 bg-amber-50 rounded-2xl">
            <p className="text-[10px] font-bold text-amber-800 uppercase">Total YTD Drawings</p>
            <p className="text-2xl font-extrabold text-amber-950 mt-1">{formatCurrency(metrics.totalDrawings)}</p>
            <p className="text-[10px] text-amber-700 mt-1.5">Capital withdrawals for personal usage (not tax-deductible expense)</p>
          </div>
        </div>

        {/* FD Interest Earnings */}
        <div className="lg:col-span-2 bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-1.5 h-3 bg-indigo-500 rounded-full"></span>
              Fixed Deposit (FD/RD) Interest Income
            </h4>
            <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
              +{formatCurrency(metrics.totalFdInterest)} Earned
            </span>
          </div>

          {fdInterestDetails.length > 0 ? (
            <>
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-zinc-800">
              {fdInterestDetails.map((fd: any, idx: number) => (
                <div key={`mob-fd-${idx}`} className="py-3 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800 dark:text-zinc-100">{fd.bankName}</p>
                      <p className="text-[10px] text-slate-400">Ref: {fd.accountRef}</p>
                    </div>
                    <span className="font-bold text-emerald-600">+{formatCurrency(fd.interestEarned)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div><p className="text-[10px] text-slate-400">Principal</p><p className="font-semibold">{formatCurrency(fd.principal)}</p></div>
                    <div><p className="text-[10px] text-slate-400">Rate</p><p className="font-semibold">{fd.rate}%</p></div>
                    <div><p className="text-[10px] text-slate-400">Days</p><p>{fd.daysInPeriod} days</p></div>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-slate-400 font-bold border-b border-slate-100 pb-2">
                    <th className="pb-2">Bank & Ref ID</th>
                    <th className="pb-2 text-right">Principal</th>
                    <th className="pb-2 text-right">Rate</th>
                    <th className="pb-2 text-right">Active Days</th>
                    <th className="pb-2 text-right">Interest Income</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {fdInterestDetails.map((fd: any, idx: number) => (
                    <tr key={idx} className="text-slate-700 font-medium">
                      <td className="py-2.5">
                        <p className="font-bold text-slate-800">{fd.bankName}</p>
                        <p className="text-[10px] text-slate-400">Ref: {fd.accountRef}</p>
                      </td>
                      <td className="py-2.5 text-right font-semibold">{formatCurrency(fd.principal)}</td>
                      <td className="py-2.5 text-right font-semibold">{fd.rate}%</td>
                      <td className="py-2.5 text-right">{fd.daysInPeriod} days</td>
                      <td className="py-2.5 text-right font-bold text-emerald-600">+{formatCurrency(fd.interestEarned)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <p className="text-xs text-slate-400 text-center py-6">No active investments found during this financial year.</p>
          )}
        </div>
      </div>

      {/* Loans & Liabilities repayments */}
      <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-50 pb-3">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <span className="w-1.5 h-3 bg-red-500 rounded-full"></span>
            Loans Repayments (EMIs & Penalty Paid)
          </h4>
          <div className="flex gap-2">
            <span className="text-xs font-bold text-slate-400">Total EMI Paid: {formatCurrency(metrics.totalEmiPaid)}</span>
            {metrics.totalPenaltyPaid > 0 && (
              <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                Penalty: {formatCurrency(metrics.totalPenaltyPaid)}
              </span>
            )}
          </div>
        </div>

        {loanDetails.length > 0 ? (
          <>
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-zinc-800">
            {loanDetails.map((loan: any, idx: number) => (
              <div key={`mob-ln-${idx}`} className="py-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800 dark:text-zinc-100">{loan.bankName}</p>
                    <p className="text-[10px] text-slate-400">Ref: {loan.loanRef}</p>
                  </div>
                  <span className="font-extrabold text-slate-800 dark:text-zinc-100">{formatCurrency(loan.emiPaidAmount)}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div><p className="text-[10px] text-slate-400">Principal</p><p className="font-semibold">{formatCurrency(loan.principal)}</p></div>
                  <div><p className="text-[10px] text-slate-400">Rate</p><p className="font-semibold">{loan.rate}%</p></div>
                  <div><p className="text-[10px] text-slate-400">Penalty</p><p className="font-bold text-red-600">{loan.penaltyPaidAmount > 0 ? `-${formatCurrency(loan.penaltyPaidAmount)}` : "—"}</p></div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="text-slate-400 font-bold border-b border-slate-100 pb-2">
                  <th className="pb-2">Lender & Ref ID</th>
                  <th className="pb-2 text-right">Sanctioned Principal</th>
                  <th className="pb-2 text-right">Interest Rate</th>
                  <th className="pb-2 text-right">YTD Total EMIs Paid</th>
                  <th className="pb-2 text-right">Of which Penalties / Charges</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {loanDetails.map((loan: any, idx: number) => (
                  <tr key={idx} className="text-slate-700 font-medium">
                    <td className="py-2.5">
                      <p className="font-bold text-slate-800">{loan.bankName}</p>
                      <p className="text-[10px] text-slate-400">Ref: {loan.loanRef}</p>
                    </td>
                    <td className="py-2.5 text-right font-semibold">{formatCurrency(loan.principal)}</td>
                    <td className="py-2.5 text-right font-semibold">{loan.rate}%</td>
                    <td className="py-2.5 text-right font-extrabold text-slate-800">{formatCurrency(loan.emiPaidAmount)}</td>
                    <td className="py-2.5 text-right font-bold text-red-600">
                      {loan.penaltyPaidAmount > 0 ? `-${formatCurrency(loan.penaltyPaidAmount)}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <p className="text-xs text-slate-400 text-center py-6">No active loans repayments recorded during this period.</p>
        )}
      </div>

      {/* Print Footer Details (Hidden in Screen view, Visible in Print view) */}
      <div className="hidden print:block border-t border-slate-200 pt-8 mt-12">
        <div className="grid grid-cols-2 gap-8 text-xs text-slate-500">
          <div>
            <p className="font-bold text-slate-700 uppercase">Declaration</p>
            <p className="mt-2 leading-relaxed">
              I hereby declare that this consolidated statement correctly reflects all transactions, incomes,
              asset investments, operational cost elements, and liabilities associated with the business for the designated audit period.
            </p>
          </div>
          <div className="text-right flex flex-col justify-between items-end h-24">
            <p className="font-bold text-slate-700 uppercase">Owner Signature / Seal</p>
            <div className="border-b border-slate-400 w-48 mt-8"></div>
          </div>
        </div>
      </div>
    </div>
  );
}
