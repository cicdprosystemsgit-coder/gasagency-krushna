"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, MotionConfig } from "framer-motion";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import {
  Building2,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  ArrowRight,
  TrendingUp,
  Printer,
  PiggyBank,
  Calendar,
  Layers,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { PersonalAccountType, PersonalTxnType } from "@/generated/prisma";
import { generateVoucherPDF } from "@/lib/voucher-pdf";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import {
  ErpMiniStatTile,
  ErpStatusChip,
  formatCompactINR,
} from "@/components/dashboard/DashboardErpPrimitives";

interface Transaction {
  id: string;
  accountId: string;
  date: Date | string;
  type: PersonalTxnType;
  amount: number;
  description: string;
  paymentMode: string | null;
  referenceNo: string | null;
  linkedModule: string | null;
  linkedRecordId: string | null;
  notes: string | null;
  account?: {
    id: string;
    name: string;
    bankName: string | null;
    accountNo: string | null;
    color: string | null;
  };
}

interface Account {
  id: string;
  name: string;
  accountType: PersonalAccountType;
  currentBalance: number;
  bankName: string | null;
  accountNo: string | null;
  color?: string | null;
}

interface OwnerDrawing {
  id: string;
  date: Date | string;
  amount: number;
  description: string;
  account?: { name?: string | null } | null;
}

interface AgencyAccountClientProps {
  agencyAccounts: Account[];
  initialTransactions: Transaction[];
  ownerDrawings: OwnerDrawing[];
}

const INPUT_CLASS =
  "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none transition";

export function AgencyAccountClient({
  agencyAccounts,
  initialTransactions,
  ownerDrawings,
}: AgencyAccountClientProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string>("ALL");

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | PersonalTxnType>("ALL");
  const [syncFilter, setSyncFilter] = useState<"ALL" | "SYNCED" | "MANUAL">("ALL");
  const [activeTab, setActiveTab] = useState<"statement" | "drawings">("statement");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("accounts");
  const ACC_TABS = ["statement", "drawings"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, ACC_TABS);

  const selectedAccount =
    selectedAccountId === "ALL"
      ? null
      : agencyAccounts.find((a) => a.id === selectedAccountId) || null;

  const totalCombinedBalance = agencyAccounts.reduce((sum, a) => sum + a.currentBalance, 0);
  const activeBalance = selectedAccount ? selectedAccount.currentBalance : totalCombinedBalance;

  const scopedTransactions =
    selectedAccountId === "ALL"
      ? initialTransactions
      : initialTransactions.filter((t) => t.accountId === selectedAccountId);

  function handlePrintVoucher(t: Transaction) {
    const isCredit = !["EXPENSE", "TRANSFER_OUT", "UDHAARI_GIVEN", "AGENCY_WITHDRAWAL"].includes(
      t.type
    );
    const accountName = t.account?.name || selectedAccount?.name || "Agency Account";

    generateVoucherPDF({
      voucherNo: t.id.substring(t.id.length - 8).toUpperCase(),
      date: formatDate(t.date),
      type: isCredit ? "INFLOW" : "OUTFLOW",
      amount: t.amount,
      description: t.description,
      partyName: isCredit ? "Received" : "Paid Out",
      paymentMode: t.paymentMode || "UPI",
      referenceNo: t.referenceNo || "N/A",
      accountName,
      agencyName: "Gas Agency Finance Division",
    });
  }

  if (agencyAccounts.length === 0) {
    return (
      <div className="max-w-2xl mx-auto mt-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center">
        <div className="w-12 h-12 bg-amber-50 dark:bg-amber-500/15 rounded-md flex items-center justify-center text-amber-600 dark:text-amber-400 mx-auto mb-3">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1.5">
          No Agency Account Configured
        </h3>
        <p className="text-slate-500 dark:text-slate-400 text-xs max-w-md mx-auto mb-5 leading-relaxed">
          To track automated agency cash flows (salary payments, oil company remittances, and business expenses), flag one or more bank accounts as an{" "}
          <strong className="text-slate-800 dark:text-slate-200 font-semibold">Agency Account</strong>.
        </p>
        <Link
          href="/admin/accounts"
          className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-4 py-2 rounded-md transition-colors"
        >
          Go to Personal Accounts to Configure <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  const totalInflows = scopedTransactions
    .filter((t) =>
      ["INCOME", "TRANSFER_IN", "UDHAARI_RECEIVED", "AGENCY_DEPOSIT"].includes(t.type)
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const totalOutflows = scopedTransactions
    .filter((t) =>
      ["EXPENSE", "TRANSFER_OUT", "UDHAARI_GIVEN", "AGENCY_WITHDRAWAL"].includes(t.type)
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const salarySynced = scopedTransactions
    .filter((t) => t.linkedModule === "SALARY")
    .reduce((sum, t) => sum + t.amount, 0);

  const companyPaymentSynced = scopedTransactions
    .filter((t) => t.linkedModule === "COMPANY_PAYMENT")
    .reduce((sum, t) => sum + t.amount, 0);

  const expenseSynced = scopedTransactions
    .filter((t) => t.linkedModule === "EXPENSE")
    .reduce((sum, t) => sum + t.amount, 0);

  const netMargin = totalInflows - totalOutflows;

  const filteredTransactions = scopedTransactions.filter((t) => {
    if (search.trim()) {
      const term = search.toLowerCase();
      const descMatch = t.description.toLowerCase().includes(term);
      const refMatch = t.referenceNo?.toLowerCase().includes(term);
      const noteMatch = t.notes?.toLowerCase().includes(term);
      const accountMatch = t.account?.name.toLowerCase().includes(term);
      if (!descMatch && !refMatch && !noteMatch && !accountMatch) return false;
    }

    if (typeFilter !== "ALL" && t.type !== typeFilter) return false;
    if (syncFilter === "SYNCED" && !t.linkedModule) return false;
    if (syncFilter === "MANUAL" && t.linkedModule) return false;

    return true;
  });

  async function handleExportAgencyPDF() {
    const agency = await getClientAgencyHeader();
    const scopeLabel = selectedAccount
      ? selectedAccount.name
      : `Consolidated (${agencyAccounts.length} Accounts)`;
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Agency Account Statement - ${scopeLabel}`,
      subtitle: `${filteredTransactions.length} transactions | Book Balance: ${pdfCurrency(activeBalance)}`,
      filename: `Agency_Account_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Book Balance", value: pdfCurrency(activeBalance), tone: "info" },
        { label: "Total Inflow", value: pdfCurrency(totalInflows), tone: "positive" },
        { label: "Total Outflow", value: pdfCurrency(totalOutflows), tone: "negative" },
        {
          label: "Net Margin",
          value: pdfCurrency(netMargin),
          tone: netMargin >= 0 ? "positive" : "negative",
        },
      ],
      sections: [
        {
          kind: "table",
          heading: "Agency Bank Statement & Sync Ledger",
          head: [
            [
              "Date",
              "Account",
              "Description",
              "Module / Sync",
              "Type",
              "Mode",
              "Ref No",
              "Inflow (+)",
              "Outflow (-)",
            ],
          ],
          body: filteredTransactions.map((t) => {
            const isCredit = [
              "INCOME",
              "TRANSFER_IN",
              "UDHAARI_RECEIVED",
              "AGENCY_DEPOSIT",
            ].includes(t.type);
            return [
              formatDate(t.date),
              t.account?.name ?? selectedAccount?.name ?? "-",
              t.description,
              t.linkedModule || "MANUAL",
              isCredit ? "CREDIT" : "DEBIT",
              t.paymentMode || "-",
              t.referenceNo || "-",
              isCredit ? pdfCurrency(t.amount) : "-",
              !isCredit ? pdfCurrency(t.amount) : "-",
            ];
          }),
          foot: [
            [
              "TOTAL",
              "",
              `${pdfInt(filteredTransactions.length)} entries`,
              "",
              "",
              "",
              "",
              pdfCurrency(totalInflows),
              pdfCurrency(totalOutflows),
            ],
          ],
          columnStyles: { 7: { halign: "right" }, 8: { halign: "right" } },
        },
      ],
      signatures: ["Accountant", "Admin / Authorized Signatory"],
    });
  }

  async function handleExportAgencyExcel() {
    const scopeLabel = selectedAccount ? selectedAccount.name : "Consolidated Agency Accounts";
    await exportSheetsToExcel(`Agency_Account_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Agency Statement",
        title: `Agency Account Statement (${scopeLabel})`,
        subtitle: `Transactions: ${filteredTransactions.length}`,
        orientation: "landscape",
        kpis: [
          { label: "Book Balance", value: activeBalance, type: "currency" },
          { label: "Total Inflow", value: totalInflows, type: "currency" },
          { label: "Total Outflow", value: totalOutflows, type: "currency" },
          { label: "Net Margin", value: netMargin, type: "currency" },
        ],
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Account", key: "account", type: "text" },
          { header: "Description", key: "description", type: "text", wrap: true, width: 32 },
          { header: "Module", key: "module", type: "text" },
          { header: "Type", key: "type", type: "text" },
          { header: "Mode", key: "mode", type: "text" },
          { header: "Ref No", key: "refNo", type: "text" },
          { header: "Inflow (+)", key: "inflow", type: "currency", sumTotal: true },
          { header: "Outflow (-)", key: "outflow", type: "currency", sumTotal: true },
          { header: "Notes", key: "notes", type: "text", wrap: true, width: 24 },
        ],
        rows: filteredTransactions.map((t) => {
          const isCredit = [
            "INCOME",
            "TRANSFER_IN",
            "UDHAARI_RECEIVED",
            "AGENCY_DEPOSIT",
          ].includes(t.type);
          return {
            date: formatDate(t.date),
            account: t.account?.name ?? selectedAccount?.name ?? "",
            description: t.description,
            module: t.linkedModule ?? "MANUAL",
            type: isCredit ? "CREDIT" : "DEBIT",
            mode: t.paymentMode ?? "",
            refNo: t.referenceNo ?? "",
            inflow: isCredit ? t.amount : 0,
            outflow: !isCredit ? t.amount : 0,
            notes: t.notes ?? "",
          };
        }),
      },
    ]);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5 pb-8">
        {/* ── Top Switcher Toolbar ── */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedAccountId("ALL")}
              className={cn(
                "inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap border cursor-pointer",
                selectedAccountId === "ALL"
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700"
              )}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>All Agency ({agencyAccounts.length})</span>
              <span
                className={cn(
                  "px-1.5 py-0.2 rounded text-[11px] font-mono tabular-nums font-semibold",
                  selectedAccountId === "ALL"
                    ? "bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                )}
              >
                {formatCompactINR(totalCombinedBalance)}
              </span>
            </button>

            {agencyAccounts.map((acc) => {
              const isSelected = selectedAccountId === acc.id;
              return (
                <button
                  type="button"
                  key={acc.id}
                  onClick={() => setSelectedAccountId(acc.id)}
                  className={cn(
                    "inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap border cursor-pointer",
                    isSelected
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700"
                  )}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: acc.color || "#2563EB" }}
                  />
                  <span>{acc.name}</span>
                  <span
                    className={cn(
                      "px-1.5 py-0.2 rounded text-[11px] font-mono tabular-nums font-semibold",
                      isSelected
                        ? "bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                    )}
                  >
                    {formatCompactINR(acc.currentBalance)}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 rounded-md shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live Auto-Sync
          </span>
        </div>

        {/* ── 4-Tile KPI Strip (ErpMiniStatTile) ── */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <ErpMiniStatTile
            label={selectedAccount ? `${selectedAccount.name} Balance` : "Consolidated Book Balance"}
            value={formatCurrency(activeBalance)}
            subtext={
              selectedAccount
                ? `${selectedAccount.bankName || "Internal Ledger"}${selectedAccount.accountNo ? ` · ••••${selectedAccount.accountNo.slice(-4)}` : ""}`
                : `${agencyAccounts.length} official agency accounts`
            }
            icon={<Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
            accentColor="#2563EB"
          />
          <ErpMiniStatTile
            label="Total Inflow"
            value={formatCurrency(totalInflows)}
            subtext="Collections & capital credits"
            icon={<ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
            accentColor="#10B981"
          />
          <ErpMiniStatTile
            label="Total Outflow"
            value={formatCurrency(totalOutflows)}
            subtext="Salaries, plant & expenses"
            icon={<ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
            accentColor="#E11D48"
          />
          <ErpMiniStatTile
            label="Net Operational Margin"
            value={formatCurrency(netMargin)}
            subtext={`${scopedTransactions.length} scoped entries`}
            icon={<TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-400" />}
            accentColor="#0D9488"
          />
        </section>

        {/* ── Multi-Account Overview Grid (when ALL selected) ── */}
        {selectedAccountId === "ALL" && agencyAccounts.length > 1 && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-500" />
                Linked Agency Accounts ({agencyAccounts.length})
              </h2>
              <span className="text-xs text-slate-400">Select an account to isolate ledger</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {agencyAccounts.map((acc) => (
                <button
                  type="button"
                  key={acc.id}
                  onClick={() => setSelectedAccountId(acc.id)}
                  className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/50 bg-slate-50/70 dark:bg-slate-900/50 transition-colors cursor-pointer"
                  style={{ borderTopWidth: "2px", borderTopColor: acc.color || "#2563EB" }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {acc.name}
                    </span>
                    <ErpStatusChip status="PENDING" label="Agency" />
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {acc.bankName || "Bank"} {acc.accountNo ? `(••••${acc.accountNo.slice(-4)})` : ""}
                  </p>
                  <div className="mt-2 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatCurrency(acc.currentBalance)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── P&L Snapshot & Auto-Sync Integrations Split ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cash Flow & Profitability Snapshot
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedAccount ? selectedAccount.name : "Consolidated across all agency books"}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              {[
                {
                  label: "Operational Credits / Collections",
                  dot: "bg-emerald-500",
                  value: totalInflows,
                  prefix: "+",
                },
                {
                  label: "Less: Salaries & Draw Payouts (Synced)",
                  dot: "bg-amber-500",
                  value: salarySynced,
                  prefix: "-",
                },
                {
                  label: "Less: Oil Company Payments (Synced)",
                  dot: "bg-blue-500",
                  value: companyPaymentSynced,
                  prefix: "-",
                },
                {
                  label: "Less: Operating Expenses (Synced)",
                  dot: "bg-rose-500",
                  value: expenseSynced,
                  prefix: "-",
                },
                {
                  label: "Less: General / Manual Outflows",
                  dot: "bg-slate-400",
                  value: Math.max(
                    0,
                    totalOutflows - salarySynced - companyPaymentSynced - expenseSynced
                  ),
                  prefix: "-",
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                >
                  <span className="font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <span className={cn("w-2 h-2 rounded-full shrink-0", row.dot)} />
                    {row.label}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {row.prefix}
                    {formatCurrency(row.value)}
                  </span>
                </div>
              ))}

              <div className="flex justify-between items-center text-sm font-bold pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-slate-900 dark:text-white">Net Operational Margin</span>
                <span
                  className={cn(
                    "font-mono tabular-nums",
                    netMargin >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  {formatCurrency(netMargin)}
                </span>
              </div>
            </div>
          </div>

          <div
            className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3 flex flex-col justify-between"
            style={{ borderTopWidth: "2px", borderTopColor: "#2563EB" }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Auto-Sync Integration Summary
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real-time operational postings linked to bank ledger
                </p>
              </div>
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center p-2.5 rounded-md bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/25">
                <span className="font-semibold text-amber-800 dark:text-amber-300">Salary Synced</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(salarySynced)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 rounded-md bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/25">
                <span className="font-semibold text-blue-800 dark:text-blue-300">
                  Oil Company Payouts
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(companyPaymentSynced)}
                </span>
              </div>
              <div className="flex justify-between items-center p-2.5 rounded-md bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/25">
                <span className="font-semibold text-rose-800 dark:text-rose-300">
                  Expenses Synced
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(expenseSynced)}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              All salary slips, expenses, and plant remittances auto-reconcile here in real time.
            </p>
          </div>
        </div>

        {/* ── Framer Motion Underline Tabs ── */}
        {noTabsPermitted ? (
          <NoTabsPermittedBanner pageName="Agency Account & Statement" />
        ) : (
          <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
            {isTabAllowed("statement") && (
              <button
                type="button"
                onClick={() => setActiveTab("statement")}
                className={cn(
                  "relative px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                  effectiveTab === "statement"
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                Statement & Sync Ledger ({filteredTransactions.length})
                {effectiveTab === "statement" && (
                  <motion.span
                    layoutId="agencyAccTab"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
              </button>
            )}
            {isTabAllowed("drawings") && (
              <button
                type="button"
                onClick={() => setActiveTab("drawings")}
                className={cn(
                  "relative px-4 py-2.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer",
                  effectiveTab === "drawings"
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <PiggyBank className="w-3.5 h-3.5" />
                Owner Drawings
                {ownerDrawings.length > 0 && (
                  <span className="bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded">
                    {ownerDrawings.length}
                  </span>
                )}
                {effectiveTab === "drawings" && (
                  <motion.span
                    layoutId="agencyAccTab"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
              </button>
            )}
          </div>
        )}

        {/* ── STATEMENT TAB ── */}
        {!noTabsPermitted && effectiveTab === "statement" && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {selectedAccount
                    ? `${selectedAccount.name} Statement`
                    : "Consolidated Statement & Sync Ledger"}
                </h3>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {filteredTransactions.length} entries
                  </span>
                  <ExportActions
                    onExportPDF={handleExportAgencyPDF}
                    onExportExcel={handleExportAgencyExcel}
                    disabled={filteredTransactions.length === 0}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search synced logs, invoice ref, account..."
                    className={cn(INPUT_CLASS, "pl-8")}
                  />
                </div>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as "ALL" | PersonalTxnType)}
                  className={INPUT_CLASS}
                >
                  <option value="ALL">All Transaction Types</option>
                  <option value="INCOME">Income Only</option>
                  <option value="EXPENSE">Expense Only</option>
                  <option value="TRANSFER_IN">Internal Transfers In</option>
                  <option value="TRANSFER_OUT">Internal Transfers Out</option>
                </select>

                <select
                  value={syncFilter}
                  onChange={(e) => setSyncFilter(e.target.value as "ALL" | "SYNCED" | "MANUAL")}
                  className={INPUT_CLASS}
                >
                  <option value="ALL">All Entries</option>
                  <option value="SYNCED">Sync-Automated Entries Only</option>
                  <option value="MANUAL">Manual Bookkeeping Entries Only</option>
                </select>
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-slate-400 text-xs">No transaction matches filter criteria.</p>
              </div>
            ) : (
              <>
                <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTransactions.map((t) => {
                    const isDebit = [
                      "EXPENSE",
                      "TRANSFER_OUT",
                      "UDHAARI_GIVEN",
                      "AGENCY_WITHDRAWAL",
                    ].includes(t.type);
                    return (
                      <div
                        key={`mob-acc-${t.id}`}
                        className={cn(
                          "p-3.5 space-y-2 text-xs border-l-2",
                          isDebit ? "border-l-rose-500" : "border-l-emerald-500"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100 break-words">
                              {t.description}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                              {formatDate(t.date)}
                              {t.referenceNo ? ` · Ref: ${t.referenceNo}` : ""}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "font-mono font-semibold tabular-nums text-sm shrink-0",
                              isDebit
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            )}
                          >
                            {isDebit ? "-" : "+"}
                            {formatCurrency(t.amount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {selectedAccountId === "ALL" && (
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-semibold"
                                style={{
                                  backgroundColor: `${t.account?.color || "#2563EB"}20`,
                                  color: t.account?.color || "#2563EB",
                                }}
                              >
                                {t.account?.name || "Agency"}
                              </span>
                            )}
                            <ErpStatusChip
                              status={
                                t.linkedModule === "SALARY"
                                  ? "PENDING"
                                  : t.linkedModule === "COMPANY_PAYMENT"
                                  ? "LOADED"
                                  : t.linkedModule
                                  ? "REJECTED"
                                  : "UNPUNCHED"
                              }
                              label={t.linkedModule ? `Sync: ${t.linkedModule}` : "Manual"}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePrintVoucher(t)}
                            title="Print Voucher"
                            className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[11px] tracking-wider">
                        <th className="py-3 px-4">Date</th>
                        {selectedAccountId === "ALL" && <th className="py-3 px-4">Account</th>}
                        <th className="py-3 px-4">Description</th>
                        <th className="py-3 px-4">Source Type</th>
                        <th className="py-3 px-4">Ref / UTR</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4 text-center">Voucher</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredTransactions.map((t) => {
                        const isDebit = [
                          "EXPENSE",
                          "TRANSFER_OUT",
                          "UDHAARI_GIVEN",
                          "AGENCY_WITHDRAWAL",
                        ].includes(t.type);

                        return (
                          <tr
                            key={t.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatDate(t.date)}
                            </td>
                            {selectedAccountId === "ALL" && (
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className="px-2 py-0.5 rounded text-[10px] font-semibold"
                                  style={{
                                    backgroundColor: `${t.account?.color || "#2563EB"}20`,
                                    color: t.account?.color || "#2563EB",
                                  }}
                                >
                                  {t.account?.name || "Agency"}
                                </span>
                              </td>
                            )}
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                              <div className="flex flex-col">
                                <span>{t.description}</span>
                                {t.notes && (
                                  <span className="text-[10px] text-slate-400 italic font-normal mt-0.5">
                                    {t.notes}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              {t.linkedModule ? (
                                <ErpStatusChip
                                  status={
                                    t.linkedModule === "SALARY"
                                      ? "PENDING"
                                      : t.linkedModule === "COMPANY_PAYMENT"
                                      ? "LOADED"
                                      : "REJECTED"
                                  }
                                  label={`Sync: ${t.linkedModule}`}
                                />
                              ) : (
                                <ErpStatusChip status="UNPUNCHED" label="Manual" />
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400 font-mono">
                              {t.referenceNo || "—"}
                            </td>
                            <td
                              className={cn(
                                "py-3 px-4 text-right font-mono tabular-nums font-semibold text-sm",
                                isDebit
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                              )}
                            >
                              {isDebit ? "-" : "+"}
                              {formatCurrency(t.amount)}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => handlePrintVoucher(t)}
                                title="Print Voucher"
                                className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── OWNER DRAWINGS TAB ── */}
        {!noTabsPermitted &&
          effectiveTab === "drawings" &&
          (() => {
            const ytdStart = new Date();
            ytdStart.setMonth(3);
            ytdStart.setDate(1);
            if (new Date().getMonth() < 3) ytdStart.setFullYear(ytdStart.getFullYear() - 1);
            ytdStart.setHours(0, 0, 0, 0);

            const ytdDrawings = ownerDrawings.filter((d) => new Date(d.date) >= ytdStart);
            const ytdTotal = ytdDrawings.reduce((s, d) => s + d.amount, 0);
            const allTotal = ownerDrawings.reduce((s, d) => s + d.amount, 0);

            const byMonth: Record<
              string,
              { month: string; total: number; entries: OwnerDrawing[] }
            > = {};
            ownerDrawings.forEach((d) => {
              const key = new Date(d.date).toLocaleDateString("en-IN", {
                month: "long",
                year: "numeric",
              });
              if (!byMonth[key]) byMonth[key] = { month: key, total: 0, entries: [] };
              byMonth[key].total += d.amount;
              byMonth[key].entries.push(d);
            });

            return (
              <div className="space-y-4">
                <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <ErpMiniStatTile
                    label="FY YTD Drawings"
                    value={formatCurrency(ytdTotal)}
                    subtext={`Apr ${ytdStart.getFullYear()} – Present`}
                    icon={<PiggyBank className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
                    accentColor="#E11D48"
                  />
                  <ErpMiniStatTile
                    label="Total Drawings (All Time)"
                    value={formatCurrency(allTotal)}
                    subtext="Across all agency accounts"
                    icon={<Wallet className="w-4 h-4 text-slate-500" />}
                    accentColor="#64748B"
                  />
                  <ErpMiniStatTile
                    label="Drawing Transactions"
                    value={ownerDrawings.length}
                    subtext="AGENCY_WITHDRAWAL + tagged draws"
                    icon={<Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                    accentColor="#2563EB"
                  />
                </section>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-slate-500" /> Monthly Drawings Breakdown
                  </h3>
                  {Object.values(byMonth).length === 0 ? (
                    <div className="text-center py-10">
                      <PiggyBank className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                      <p className="text-slate-500 dark:text-slate-400 text-xs">
                        No owner drawings recorded yet.
                      </p>
                      <p className="text-slate-400 text-[11px] mt-1">
                        Record transactions with type{" "}
                        <span className="font-mono font-semibold">AGENCY_WITHDRAWAL</span> or tag{" "}
                        <span className="font-mono font-semibold">drawings</span>.
                      </p>
                    </div>
                  ) : (
                    Object.values(byMonth).map((group) => (
                      <div
                        key={group.month}
                        className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
                      >
                        <div className="flex justify-between items-center p-3 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {group.month}
                          </span>
                          <span className="text-xs font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                            -{formatCurrency(group.total)}
                          </span>
                        </div>

                        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                          {group.entries.map((d) => (
                            <div
                              key={`mob-dr-${d.id}`}
                              className="p-3 flex items-start justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800 dark:text-slate-100 break-words">
                                  {d.description}
                                </p>
                                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                                  {formatDate(d.date)}
                                  {d.account?.name ? ` · ${d.account.name}` : ""}
                                </p>
                              </div>
                              <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400 shrink-0">
                                {formatCurrency(d.amount)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="hidden md:block">
                          <table className="w-full text-xs text-left">
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {group.entries.map((d) => (
                                <tr
                                  key={d.id}
                                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                                >
                                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap w-32">
                                    {formatDate(d.date)}
                                  </td>
                                  <td className="py-2.5 px-4 text-slate-800 dark:text-slate-100 font-medium">
                                    {d.description}
                                  </td>
                                  <td className="py-2.5 px-4">
                                    {d.account?.name && (
                                      <ErpStatusChip status="UNPUNCHED" label={d.account.name} />
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                                    {formatCurrency(d.amount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })()}
      </div>
    </MotionConfig>
  );
}
