"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency } from "@/lib/utils";
import type { getTaxSummary } from "@/app/actions/tax-summary";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import {
  TrendingUp,
  TrendingDown,
  Percent,
  Calendar,
  ChevronDown,
  AlertCircle,
  BarChart3,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  ErpMiniStatTile,
  ErpStatusChip,
  formatCompactINR,
  useMounted,
} from "@/components/dashboard/DashboardErpPrimitives";

type TaxSummaryData = Awaited<ReturnType<typeof getTaxSummary>>;

interface TaxSummaryClientProps {
  initialData: TaxSummaryData;
  defaultFY: string;
}

function TaxChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-sm text-xs">
      <p className="font-semibold text-slate-900 dark:text-slate-100">{label}</p>
      <p className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
        {formatCurrency(Number(payload[0]?.value ?? 0))}
      </p>
    </div>
  );
}

export function TaxSummaryClient({ initialData, defaultFY }: TaxSummaryClientProps) {
  const router = useRouter();
  const [fy, setFy] = useState(defaultFY);
  const [isPending, startTransition] = useTransition();
  const mounted = useMounted();

  const handleFYChange = (newFy: string) => {
    setFy(newFy);
    startTransition(() => {
      router.push(`/admin/accounts/tax-summary?fy=${newFy}`);
    });
  };

  if (
    !("metrics" in initialData) ||
    !initialData.metrics ||
    !initialData.expensesByCategory ||
    !initialData.fdInterestDetails ||
    !initialData.loanDetails
  ) {
    const errMessage =
      "error" in initialData && initialData.error
        ? initialData.error
        : "Unable to load tax summary";
    return (
      <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg p-6 text-center max-w-lg mx-auto mt-10">
        <AlertCircle className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-rose-800 dark:text-rose-200 mb-1">
          Error Generating Summary
        </h3>
        <p className="text-xs text-rose-600 dark:text-rose-300 mb-4">{errMessage}</p>
        <button
          type="button"
          onClick={() => handleFYChange(defaultFY)}
          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-semibold transition-colors cursor-pointer"
        >
          Reset to Current FY
        </button>
      </div>
    );
  }

  const { metrics, expensesByCategory, fdInterestDetails, loanDetails, fyStart, fyEnd } =
    initialData;

  const handleExportPDF = async () => {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Tax & ITR Financial Statement (FY 20${fy})`,
      subtitle: `Period: ${fyStart} to ${fyEnd}`,
      filename: `Tax_ITR_Summary_FY_${fy}.pdf`,
      orientation: "portrait",
      accentColor: [37, 99, 235],
      kpis: [
        { label: "Gross Revenue", value: pdfCurrency(metrics.totalRevenue), tone: "positive" },
        { label: "Total COGS", value: pdfCurrency(metrics.totalCogs), tone: "neutral" },
        {
          label: "Operating Expenses",
          value: pdfCurrency(metrics.totalOperatingExpenses),
          tone: "warning",
        },
        {
          label: "Net Taxable Profit",
          value: pdfCurrency(metrics.netProfit),
          tone: metrics.netProfit >= 0 ? "positive" : "negative",
        },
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
            [
              `Total GST Collected (${metrics.gstTotalInvoices} invoices)`,
              pdfCurrency(metrics.totalGstCollected),
            ],
          ],
          columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
        },
        ...(expensesByCategory.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "2. Operating Expenses by Category",
                head: [["Expense Category", "Total Amount"]],
                body: expensesByCategory.map((exp) => [exp.category, pdfCurrency(exp.amount)]),
                foot: [
                  [
                    "TOTAL EXPENSES",
                    pdfCurrency(expensesByCategory.reduce((s, e) => s + e.amount, 0)),
                  ],
                ],
                columnStyles: { 1: { halign: "right" as const, fontStyle: "bold" as const } },
              },
            ]
          : []),
        ...(fdInterestDetails.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "3. Fixed Deposit Interest Earned",
                head: [
                  ["Bank Name", "Ref ID", "Principal", "Rate (%)", "Days", "Interest Earned"],
                ],
                body: fdInterestDetails.map((fd) => [
                  fd.bankName,
                  fd.accountRef,
                  pdfCurrency(fd.principal),
                  `${fd.rate}%`,
                  String(fd.daysInPeriod),
                  pdfCurrency(fd.interestEarned),
                ]),
                columnStyles: {
                  2: { halign: "right" as const },
                  3: { halign: "right" as const },
                  4: { halign: "right" as const },
                  5: { halign: "right" as const, fontStyle: "bold" as const },
                },
              },
            ]
          : []),
        ...(loanDetails.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "4. Loan & EMI Repayments",
                head: [
                  ["Bank Name", "Loan Ref", "Principal", "Rate (%)", "EMI Paid", "Penalty / Int."],
                ],
                body: loanDetails.map((l) => [
                  l.bankName,
                  l.loanRef,
                  pdfCurrency(l.principal),
                  `${l.rate}%`,
                  pdfCurrency(l.emiPaidAmount),
                  pdfCurrency(l.penaltyPaidAmount),
                ]),
                columnStyles: {
                  2: { halign: "right" as const },
                  3: { halign: "right" as const },
                  4: { halign: "right" as const },
                  5: { halign: "right" as const },
                },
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
            rows: expensesByCategory.map((e) => ({ category: e.category, amount: e.amount })),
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
              {
                header: "Penalty / Interest Paid",
                key: "penaltyPaidAmount",
                type: "currency",
                sumTotal: true,
              },
            ],
            rows: loanDetails,
          },
        ],
      },
    ]);
  };

  const yearsList = ["2023-24", "2024-25", "2025-26", "2026-27", "2027-28"];
  const pnlChartData = [
    { label: "Gross Rev", amount: metrics.totalRevenue },
    { label: "COGS", amount: metrics.totalCogs },
    { label: "Gross Profit", amount: Math.max(0, metrics.grossProfit) },
    { label: "OpEx", amount: metrics.totalOperatingExpenses },
    { label: "Net Profit", amount: Math.max(0, metrics.netProfit) },
  ];

  return (
    <div className="max-w-[1600px] mx-auto space-y-5 pb-12">
      {/* ── Assessment Period & Exports Toolbar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <span className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Assessment Period ({fyStart} to {fyEnd})
            </span>
            <div className="relative inline-block">
              <select
                value={fy}
                onChange={(e) => handleFYChange(e.target.value)}
                disabled={isPending}
                className="appearance-none pr-6 pl-0 py-0.5 bg-transparent border-none text-slate-900 dark:text-white text-sm font-semibold focus:outline-none focus:ring-0 cursor-pointer disabled:opacity-50"
              >
                {yearsList.map((y) => (
                  <option key={y} value={y} className="bg-white dark:bg-slate-900">
                    Financial Year {y.length >= 7 ? y : `20${y}`}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-0 top-1.5 w-3.5 h-3.5 text-slate-500 pointer-events-none" />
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

      {/* ── Top KPI Strip (ErpMiniStatTile Pattern) ── */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <ErpMiniStatTile
          label="Gross Agency Revenue"
          value={formatCurrency(metrics.totalRevenue)}
          subtext={`${metrics.gstTotalInvoices} tax invoices · Cash & credit`}
          icon={<TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Cost of Cylinders (COGS)"
          value={formatCurrency(metrics.totalCogs)}
          subtext={`GP Margin ${metrics.grossMargin.toFixed(1)}% · Gross ${formatCompactINR(metrics.grossProfit)}`}
          icon={<TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
          accentColor="#E11D48"
        />
        <ErpMiniStatTile
          label="Net Taxable Profit"
          value={formatCurrency(metrics.netProfit)}
          subtext={`Net Margin ${metrics.netMargin.toFixed(1)}% · Target 8%-12%`}
          icon={<Percent className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
      </section>

      {/* ── P&L Waterfall Chart + Revenue Streams + GST Ledger ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                ITR Profit Waterfall
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Revenue vs COGS & operating costs
              </p>
            </div>
          </div>
          <div className="h-52 min-w-0">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={pnlChartData} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#94a3b8"
                    strokeOpacity={0.2}
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 10, fill: "#64748B" }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    tickFormatter={(v) => formatCompactINR(Number(v))}
                  />
                  <Tooltip
                    content={<TaxChartTooltip />}
                    cursor={{ fill: "rgba(37, 99, 235, 0.06)" }}
                  />
                  <Bar dataKey="amount" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
              </div>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Revenue Streams
            </h2>
            <ErpStatusChip status="CONFIRMED" label="Consolidated" />
          </div>

          <div className="space-y-2">
            {[
              {
                title: "Refill Deliveries Collection",
                sub: "Domestic gas refill invoices",
                val: metrics.revenueDeliveries,
              },
              {
                title: "Commercial Refills Sales",
                sub: "19kg cylinders & bulk business",
                val: metrics.revenueCommercial,
              },
              {
                title: "Office Connections & Accessories",
                sub: "New connections, pipes, service",
                val: metrics.revenueOffice,
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-slate-50/70 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{item.sub}</p>
                </div>
                <span className="text-xs sm:text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                  {formatCurrency(item.val)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              GST Collection Ledger
            </h2>
            <ErpStatusChip status="VERIFIED_BY_GODOWN" label="Active Invoices" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-md text-center">
              <p className="text-[10px] font-semibold text-slate-400 uppercase">GST Taxable Value</p>
              <p className="text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                {formatCurrency(metrics.gstSubtotal)}
              </p>
            </div>
            <div className="p-3.5 bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/25 rounded-md text-center">
              <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 uppercase">
                GST Collected
              </p>
              <p className="text-base font-mono font-bold tabular-nums text-blue-800 dark:text-blue-300 mt-1">
                {formatCurrency(metrics.totalGstCollected)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>
              Invoices:{" "}
              <strong className="font-mono text-slate-900 dark:text-white">
                {metrics.gstTotalInvoices}
              </strong>
            </span>
            <span>
              Gross Billed:{" "}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(metrics.gstSubtotal + metrics.totalGstCollected)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* ── Operating & Administrative Costs ── */}
      <div
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4"
        style={{ borderTopWidth: "2px", borderTopColor: "#D97706" }}
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Operating & Administrative Costs
          </h2>
          <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
            Total: {formatCurrency(metrics.totalOperatingExpenses)}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-md bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Staff Salaries & Bonuses
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatCurrency(metrics.totalSalaries)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Excludes owner drawings</p>
          </div>
          <div className="p-3.5 rounded-md bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Office Expenses
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatCurrency(metrics.totalExpenses)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Rent, fuel, maintenance, billing</p>
          </div>
          <div className="p-3.5 rounded-md bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Bad Debts Written Off
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatCurrency(metrics.totalBadDebts)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Unrecoverable personal udhaari</p>
          </div>
        </div>

        {expensesByCategory.length > 0 ? (
          <div className="pt-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Category Breakdown
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {expensesByCategory.map((exp) => (
                <div
                  key={exp.category}
                  className="flex items-center justify-between p-2.5 border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 rounded-md text-xs"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-[140px]">
                    {exp.category}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatCurrency(exp.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 text-center py-4">
            No itemized category expenses logged during this period.
          </p>
        )}
      </div>

      {/* ── Capital Drawings & FD Interest Income ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3"
          style={{ borderTopWidth: "2px", borderTopColor: "#D97706" }}
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2.5">
            Owner Draw Pool
          </h2>
          <div className="p-4 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/25 rounded-md">
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 uppercase">
              Total YTD Drawings
            </p>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-950 dark:text-amber-200 mt-1">
              {formatCurrency(metrics.totalDrawings)}
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-400/90 mt-1.5">
              Capital withdrawals for personal usage (non-deductible capital outflow)
            </p>
          </div>
        </div>

        <div
          className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3"
          style={{ borderTopWidth: "2px", borderTopColor: "#0D9488" }}
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Fixed Deposit (FD/RD) Interest Income
            </h2>
            <ErpStatusChip
              status="CONFIRMED"
              label={`+${formatCurrency(metrics.totalFdInterest)} Earned`}
            />
          </div>

          {fdInterestDetails.length > 0 ? (
            <>
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {fdInterestDetails.map((fd, idx) => (
                  <div key={`mob-fd-${idx}`} className="py-3 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {fd.bankName}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">Ref: {fd.accountRef}</p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        +{formatCurrency(fd.interestEarned)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                      <div>
                        <p className="text-[10px] text-slate-400">Principal</p>
                        <p className="font-semibold text-slate-700 dark:text-slate-200">
                          {formatCurrency(fd.principal)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400">Rate</p>
                        <p className="font-semibold text-slate-700 dark:text-slate-200">{fd.rate}%</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400">Days</p>
                        <p className="text-slate-700 dark:text-slate-200">{fd.daysInPeriod}d</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase">
                      <th className="pb-2">Bank & Ref ID</th>
                      <th className="pb-2 text-right">Principal</th>
                      <th className="pb-2 text-right">Rate</th>
                      <th className="pb-2 text-right">Active Days</th>
                      <th className="pb-2 text-right">Interest Income</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {fdInterestDetails.map((fd, idx) => (
                      <tr key={idx} className="text-slate-700 dark:text-slate-200">
                        <td className="py-2.5">
                          <p className="font-semibold text-slate-900 dark:text-white">{fd.bankName}</p>
                          <p className="text-[10px] font-mono text-slate-400">Ref: {fd.accountRef}</p>
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                          {formatCurrency(fd.principal)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                          {fd.rate}%
                        </td>
                        <td className="py-2.5 text-right font-mono">{fd.daysInPeriod} days</td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                          +{formatCurrency(fd.interestEarned)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400 text-center py-6">
              No active investments found during this financial year.
            </p>
          )}
        </div>
      </div>

      {/* ── Loans Repayments ── */}
      <div
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3"
        style={{ borderTopWidth: "2px", borderTopColor: "#E11D48" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Loans Repayments (EMIs & Penalties Paid)
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
              Total EMI: {formatCurrency(metrics.totalEmiPaid)}
            </span>
            {metrics.totalPenaltyPaid > 0 && (
              <ErpStatusChip
                status="REJECTED"
                label={`Penalty: ${formatCurrency(metrics.totalPenaltyPaid)}`}
              />
            )}
          </div>
        </div>

        {loanDetails.length > 0 ? (
          <>
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {loanDetails.map((loan, idx) => (
                <div key={`mob-ln-${idx}`} className="py-3 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {loan.bankName}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">Ref: {loan.loanRef}</p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(loan.emiPaidAmount)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                    <div>
                      <p className="text-[10px] text-slate-400">Principal</p>
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatCurrency(loan.principal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">Rate</p>
                      <p className="font-semibold text-slate-700 dark:text-slate-200">{loan.rate}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">Penalty</p>
                      <p className="font-semibold text-rose-600 dark:text-rose-400">
                        {loan.penaltyPaidAmount > 0 ? `-${formatCurrency(loan.penaltyPaidAmount)}` : "—"}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase">
                    <th className="pb-2">Lender & Ref ID</th>
                    <th className="pb-2 text-right">Sanctioned Principal</th>
                    <th className="pb-2 text-right">Interest Rate</th>
                    <th className="pb-2 text-right">YTD Total EMIs Paid</th>
                    <th className="pb-2 text-right">Penalties / Charges</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loanDetails.map((loan, idx) => (
                    <tr key={idx} className="text-slate-700 dark:text-slate-200">
                      <td className="py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {loan.bankName}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">Ref: {loan.loanRef}</p>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(loan.principal)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                        {loan.rate}%
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(loan.emiPaidAmount)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                        {loan.penaltyPaidAmount > 0 ? `-${formatCurrency(loan.penaltyPaidAmount)}` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-400 text-center py-6">
            No active loan repayments recorded during this period.
          </p>
        )}
      </div>

      {/* Print Footer */}
      <div className="hidden print:block border-t border-slate-200 pt-8 mt-12">
        <div className="grid grid-cols-2 gap-8 text-xs text-slate-500">
          <div>
            <p className="font-bold text-slate-700 uppercase">Declaration</p>
            <p className="mt-2 leading-relaxed">
              I hereby declare that this consolidated statement correctly reflects all transactions,
              incomes, asset investments, operational cost elements, and liabilities associated with
              the business for the designated audit period.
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
