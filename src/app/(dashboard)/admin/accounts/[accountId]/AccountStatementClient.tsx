"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import {
  Pencil,
  Trash2,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  Printer,
  Landmark,
  AlertCircle,
  CheckCircle2,
  Wallet,
} from "lucide-react";
import { editTransaction, deleteTransaction } from "@/app/actions/personal-transactions";
import { PersonalAccountType, PersonalTxnType } from "@/generated/prisma";
import { generateVoucherPDF } from "@/lib/voucher-pdf";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import {
  ErpMiniStatTile,
  ErpStatusChip,
} from "@/components/dashboard/DashboardErpPrimitives";

interface Transaction {
  id: string;
  date: Date | string;
  type: PersonalTxnType;
  amount: number;
  description: string;
  partyName: string | null;
  partyPhone: string | null;
  paymentMode: string | null;
  referenceNo: string | null;
  tags: string[];
  notes: string | null;
  linkedModule: string | null;
  linkedRecordId: string | null;
  toAccountId: string | null;
  udhaariId: string | null;
  addedById: string;
  createdAt: Date;
  updatedAt: Date;
}

interface Account {
  id: string;
  name: string;
  accountType: PersonalAccountType;
  bankName: string | null;
  accountNo: string | null;
  ifscCode: string | null;
  openingBalance: number;
  currentBalance: number;
  isAgencyAccount: boolean;
  color: string | null;
  notes: string | null;
}

interface AccountStatementClientProps {
  account: Account;
  initialTransactions: Transaction[];
}

const INPUT_CLASS =
  "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none transition";

const LABEL_CLASS =
  "block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5";

export function AccountStatementClient({
  account,
  initialTransactions,
}: AccountStatementClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const confirm = useConfirm();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "CREDIT" | "DEBIT">("ALL");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [editTxnModal, setEditTxnModal] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);

  const [editForm, setEditForm] = useState({
    date: "",
    amount: "",
    description: "",
    partyName: "",
    partyPhone: "",
    paymentMode: "",
    otherPaymentMode: "",
    referenceNo: "",
    notes: "",
  });

  const isCreditType = (type: PersonalTxnType) => {
    return [
      "INCOME",
      "RECEIVED_FROM",
      "UDHAARI_RECEIVED",
      "TRANSFER_IN",
      "AGENCY_DEPOSIT",
    ].includes(type);
  };

  const transactionsWithBalance = useMemo(() => {
    return initialTransactions.reduce<Array<Transaction & { runningBalance: number }>>(
      (acc, t) => {
        const prevBal = acc.length > 0 ? acc[acc.length - 1].runningBalance : account.openingBalance;
        const isCredit = [
          "INCOME",
          "RECEIVED_FROM",
          "UDHAARI_RECEIVED",
          "TRANSFER_IN",
          "AGENCY_DEPOSIT",
        ].includes(t.type);
        const runningBalance = isCredit ? prevBal + t.amount : prevBal - t.amount;
        acc.push({ ...t, runningBalance });
        return acc;
      },
      []
    );
  }, [initialTransactions, account.openingBalance]);

  const filteredTransactions = transactionsWithBalance.filter((t) => {
    if (search.trim()) {
      const term = search.toLowerCase();
      const descMatch = t.description?.toLowerCase().includes(term);
      const partyMatch = t.partyName?.toLowerCase().includes(term);
      const refMatch = t.referenceNo?.toLowerCase().includes(term);
      if (!descMatch && !partyMatch && !refMatch) return false;
    }

    const isCredit = isCreditType(t.type);
    if (typeFilter === "CREDIT" && !isCredit) return false;
    if (typeFilter === "DEBIT" && isCredit) return false;

    if (modeFilter !== "ALL" && t.paymentMode !== modeFilter) return false;

    const tDate = new Date(t.date);
    tDate.setHours(0, 0, 0, 0);
    if (dateFrom && tDate < new Date(dateFrom)) return false;
    if (dateTo && tDate > new Date(dateTo)) return false;

    return true;
  });

  const displayTransactions = [...filteredTransactions].reverse();

  const totalCredits = filteredTransactions
    .filter((t) => isCreditType(t.type))
    .reduce((sum, t) => sum + t.amount, 0);

  const totalDebits = filteredTransactions
    .filter((t) => !isCreditType(t.type))
    .reduce((sum, t) => sum + t.amount, 0);

  function openEditModal(txn: Transaction) {
    const isStandardMode = [
      "UPI",
      "CASH",
      "CHEQUE",
      "NET_BANKING",
      "DEBIT_CARD",
      "CREDIT_CARD",
    ].includes(txn.paymentMode || "");
    setSelectedTxn(txn);
    setEditForm({
      date: new Date(txn.date).toISOString().split("T")[0],
      amount: txn.amount.toString(),
      description: txn.description,
      partyName: txn.partyName || "",
      partyPhone: txn.partyPhone || "",
      paymentMode: isStandardMode ? txn.paymentMode || "UPI" : "OTHER",
      otherPaymentMode: isStandardMode ? "" : txn.paymentMode || "",
      referenceNo: txn.referenceNo || "",
      notes: txn.notes || "",
    });
    setError("");
    setEditTxnModal(true);
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTxn) return;
    setError("");
    setSuccess("");

    if (!editForm.amount || Number(editForm.amount) <= 0) {
      setError("Please enter a valid amount");
      return;
    }
    if (!editForm.description.trim()) {
      setError("Description is required");
      return;
    }
    if (editForm.paymentMode === "OTHER" && !editForm.otherPaymentMode.trim()) {
      setError("Please specify the payment mode");
      return;
    }

    startTransition(async () => {
      const effectivePaymentMode =
        editForm.paymentMode === "OTHER" ? editForm.otherPaymentMode.trim() : editForm.paymentMode;
      const result = await editTransaction(selectedTxn.id, {
        date: editForm.date,
        amount: Number(editForm.amount),
        description: editForm.description,
        partyName: editForm.partyName,
        partyPhone: editForm.partyPhone,
        paymentMode: effectivePaymentMode,
        referenceNo: editForm.referenceNo,
        notes: editForm.notes,
      });

      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Transaction updated successfully!");
        setEditTxnModal(false);
        setSelectedTxn(null);
        router.refresh();
      }
    });
  }

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Delete Transaction",
      message:
        "Are you sure you want to delete this transaction? This will reverse its balance impact.",
      confirmText: "Delete Transaction",
      variant: "danger",
    });
    if (!ok) return;
    setError("");
    setSuccess("");

    startTransition(async () => {
      const result = await deleteTransaction(id);
      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Transaction deleted successfully!");
        router.refresh();
      }
    });
  }

  function handlePrintVoucher(t: Transaction) {
    const isCredit = isCreditType(t.type);
    generateVoucherPDF({
      voucherNo: t.id.substring(t.id.length - 8).toUpperCase(),
      date: formatDate(t.date),
      type: isCredit ? "INFLOW" : "OUTFLOW",
      amount: t.amount,
      description: t.description,
      partyName: t.partyName || (isCredit ? "Received" : "Paid Out"),
      paymentMode: t.paymentMode || "UPI",
      referenceNo: t.referenceNo || "N/A",
      accountName: account.name,
      agencyName: "Gas Agency Finance Division",
    });
  }

  async function handleExportStatementPDF() {
    const agency = await getClientAgencyHeader();
    const period =
      dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Transactions";

    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Account Statement - ${account.name}`,
      subtitle: `${account.bankName || account.accountType}${account.accountNo ? ` (${account.accountNo})` : ""} | ${period}`,
      filename: `${account.name.replace(/\s+/g, "_")}_Statement_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Opening Balance", value: pdfCurrency(account.openingBalance), tone: "neutral" },
        { label: "Total Credits (In)", value: pdfCurrency(totalCredits), tone: "positive" },
        { label: "Total Debits (Out)", value: pdfCurrency(totalDebits), tone: "negative" },
        { label: "Current Balance", value: pdfCurrency(account.currentBalance), tone: "info" },
      ],
      sections: [
        {
          kind: "table",
          heading: `Transactions Ledger (${filteredTransactions.length} entries)`,
          head: [
            [
              "Date",
              "Description",
              "Party",
              "Type",
              "Mode",
              "Ref No",
              "Credit (+)",
              "Debit (-)",
              "Running Balance",
            ],
          ],
          body: filteredTransactions.map((t) => {
            const isCredit = isCreditType(t.type);
            return [
              formatDate(t.date),
              t.description,
              t.partyName || "-",
              isCredit ? "CREDIT" : "DEBIT",
              t.paymentMode || "-",
              t.referenceNo || "-",
              isCredit ? pdfCurrency(t.amount) : "-",
              !isCredit ? pdfCurrency(t.amount) : "-",
              pdfCurrency(t.runningBalance),
            ];
          }),
          foot: [
            [
              "TOTAL",
              `${pdfInt(filteredTransactions.length)} entries`,
              "",
              "",
              "",
              "",
              pdfCurrency(totalCredits),
              pdfCurrency(totalDebits),
              pdfCurrency(account.currentBalance),
            ],
          ],
          columnStyles: {
            6: { halign: "right" },
            7: { halign: "right" },
            8: { halign: "right", fontStyle: "bold" },
          },
        },
      ],
      signatures: ["Accountant", "Verified By"],
    });
  }

  async function handleExportStatementExcel() {
    const period =
      dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "All Transactions";
    await exportSheetsToExcel(
      `${account.name.replace(/\s+/g, "_")}_Statement_${new Date().toISOString().slice(0, 10)}.xlsx`,
      [
        {
          name: "Account Statement",
          title: `Account Statement - ${account.name}`,
          subtitle: `${account.bankName || account.accountType} | ${period}`,
          orientation: "landscape",
          kpis: [
            { label: "Opening Balance", value: account.openingBalance, type: "currency" },
            { label: "Total Credits", value: totalCredits, type: "currency" },
            { label: "Total Debits", value: totalDebits, type: "currency" },
            { label: "Current Balance", value: account.currentBalance, type: "currency" },
          ],
          columns: [
            { header: "Date", key: "date", type: "date" },
            { header: "Description", key: "description", type: "text", wrap: true, width: 32 },
            { header: "Party", key: "party", type: "text", width: 22 },
            { header: "Type", key: "type", type: "text" },
            { header: "Mode", key: "mode", type: "text" },
            { header: "Reference No", key: "refNo", type: "text" },
            { header: "Credit (+)", key: "credit", type: "currency", sumTotal: true },
            { header: "Debit (-)", key: "debit", type: "currency", sumTotal: true },
            { header: "Running Balance", key: "balance", type: "currency" },
          ],
          rows: filteredTransactions.map((t) => {
            const isCredit = isCreditType(t.type);
            return {
              date: formatDate(t.date),
              description: t.description,
              party: t.partyName ?? "",
              type: isCredit ? "CREDIT" : "DEBIT",
              mode: t.paymentMode ?? "",
              refNo: t.referenceNo ?? "",
              credit: isCredit ? t.amount : 0,
              debit: !isCredit ? t.amount : 0,
              balance: t.runningBalance,
            };
          }),
        },
      ]
    );
  }

  const accentHex = account.color || "#2563EB";

  return (
    <div className="max-w-[1600px] mx-auto space-y-5 pb-8">
      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-4 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* ── Account Metadata Bar ── */}
      <div
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ borderTopWidth: "2px", borderTopColor: accentHex }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-md flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${accentHex}16`, color: accentHex }}
          >
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {account.name}
              </h2>
              <ErpStatusChip status="VERIFIED_BY_GODOWN" label={account.accountType} />
              {account.isAgencyAccount && <ErpStatusChip status="PENDING" label="Agency Book" />}
            </div>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {account.bankName || "Internal Ledger"}
              {account.accountNo ? ` · •••• ${account.accountNo.slice(-4)}` : ""}
              {account.ifscCode ? ` · IFSC ${account.ifscCode}` : ""}
            </p>
          </div>
        </div>

        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
          {filteredTransactions.length} entries shown
        </span>
      </div>

      {/* ── 4-Tile KPI Strip (ErpMiniStatTile) ── */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpMiniStatTile
          label="Current Balance"
          value={formatCurrency(account.currentBalance)}
          subtext="Live closing ledger balance"
          icon={<Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Opening Balance"
          value={formatCurrency(account.openingBalance)}
          subtext="Initial carried balance"
          icon={<Landmark className="w-4 h-4 text-slate-500" />}
          accentColor="#64748B"
        />
        <ErpMiniStatTile
          label="Total Credits (In)"
          value={`+${formatCurrency(totalCredits)}`}
          subtext="Deposits & inflows in view"
          icon={<ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Total Debits (Out)"
          value={`-${formatCurrency(totalDebits)}`}
          subtext="Expenses & withdrawals in view"
          icon={<ArrowUpRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
          accentColor="#E11D48"
        />
      </section>

      {/* ── Filters and Exports Toolbar ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white text-sm">
            <Filter className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Filter Statement
          </div>
          <ExportActions
            onExportPDF={handleExportStatementPDF}
            onExportExcel={handleExportStatementExcel}
            pdfLabel="Statement PDF"
            excelLabel="Statement Excel"
            disabled={filteredTransactions.length === 0}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, party, ref no..."
              className={cn(INPUT_CLASS, "pl-8")}
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "ALL" | "CREDIT" | "DEBIT")}
            className={INPUT_CLASS}
          >
            <option value="ALL">All Types</option>
            <option value="CREDIT">Credits (In)</option>
            <option value="DEBIT">Debits (Out)</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="ALL">All Modes</option>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="NET_BANKING">Net Banking</option>
            <option value="CHEQUE">Cheque</option>
          </select>

          <div className="md:col-span-2">
            <DateRangePicker
              dateFrom={dateFrom}
              dateTo={dateTo}
              onChange={(from, to) => {
                setDateFrom(from);
                setDateTo(to);
              }}
              className="w-full"
            />
          </div>
        </div>
      </div>

      {/* ── Transaction Statement Ledger Table ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {/* Mobile Cards */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {displayTransactions.length === 0 ? (
            <div className="px-5 py-12 text-center text-slate-400 text-xs">
              No transactions found matching the filters
            </div>
          ) : (
            displayTransactions.map((t) => {
              const isCredit = isCreditType(t.type);
              return (
                <div
                  key={`mob-stmt-${t.id}`}
                  className={cn(
                    "p-3.5 space-y-2 text-xs border-l-2",
                    isCredit ? "border-l-emerald-500" : "border-l-rose-500"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {t.description}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatDate(t.date)}
                        {t.partyName ? ` · ${t.partyName}` : ""}
                      </p>
                      {t.referenceNo && (
                        <p className="text-[10px] font-mono text-slate-400">Ref: {t.referenceNo}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={cn(
                          "font-semibold font-mono tabular-nums text-sm",
                          isCredit
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        {isCredit ? "+" : "-"}
                        {formatCurrency(t.amount)}
                      </p>
                      <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Bal: {formatCurrency(t.runningBalance)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      <ErpStatusChip
                        status={isCredit ? "CONFIRMED" : "REJECTED"}
                        label={isCredit ? "In" : "Out"}
                      />
                      <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded font-medium uppercase">
                        {t.paymentMode || "UPI"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handlePrintVoucher(t)}
                        title="Print Voucher"
                        className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(t)}
                        className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(t.id)}
                        className="p-1.5 rounded text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px] uppercase tracking-wider">
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Description</th>
                <th className="px-4 py-3 text-left">Party / Mode</th>
                <th className="px-4 py-3 text-center">Type</th>
                <th className="px-4 py-3 text-right">Out (Debit)</th>
                <th className="px-4 py-3 text-right">In (Credit)</th>
                <th className="px-4 py-3 text-right">Running Bal</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {displayTransactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center text-slate-400 text-xs">
                    No transactions found matching the filters
                  </td>
                </tr>
              ) : (
                displayTransactions.map((t) => {
                  const isCredit = isCreditType(t.type);
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDate(t.date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {t.description}
                        </div>
                        {t.referenceNo && (
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            Ref: {t.referenceNo}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {t.partyName ? (
                          <div className="text-slate-700 dark:text-slate-200 font-medium">
                            {t.partyName}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                        <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded inline-block mt-0.5 uppercase font-medium">
                          {t.paymentMode || "UPI"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <ErpStatusChip
                          status={isCredit ? "CONFIRMED" : "REJECTED"}
                          label={isCredit ? "Credit" : "Debit"}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {!isCredit ? formatCurrency(t.amount) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {isCredit ? formatCurrency(t.amount) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatCurrency(t.runningBalance)}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePrintVoucher(t)}
                            title="Print Voucher"
                            className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            className="p-1.5 rounded text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Edit Transaction Modal ── */}
      <Modal
        open={editTxnModal}
        onClose={() => {
          setEditTxnModal(false);
          setSelectedTxn(null);
        }}
        title="Edit Transaction Record"
        size="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Date *</label>
              <CalendarPicker
                value={editForm.date}
                onChange={(d) => setEditForm({ ...editForm, date: d })}
                clearable={false}
                className="w-full"
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Amount (₹) *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={editForm.amount}
                onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                placeholder="0.00"
                className={cn(INPUT_CLASS, "font-mono tabular-nums")}
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLASS}>Description *</label>
            <input
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>

          {selectedTxn && ["PAID_TO", "RECEIVED_FROM"].includes(selectedTxn.type) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Party Name</label>
                <input
                  value={editForm.partyName}
                  onChange={(e) => setEditForm({ ...editForm, partyName: e.target.value })}
                  placeholder="e.g. Ramesh"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Party Phone</label>
                <input
                  value={editForm.partyPhone}
                  onChange={(e) => setEditForm({ ...editForm, partyPhone: e.target.value })}
                  placeholder="e.g. 9876543210"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Payment Mode</label>
              <select
                value={editForm.paymentMode}
                onChange={(e) => setEditForm({ ...editForm, paymentMode: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="UPI">UPI (GPay / PhonePe)</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
                <option value="NET_BANKING">Net Banking</option>
                <option value="DEBIT_CARD">Debit Card</option>
                <option value="CREDIT_CARD">Credit Card</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Reference / Cheque No</label>
              <input
                value={editForm.referenceNo}
                onChange={(e) => setEditForm({ ...editForm, referenceNo: e.target.value })}
                className={cn(INPUT_CLASS, "font-mono")}
              />
            </div>
          </div>

          {editForm.paymentMode === "OTHER" && (
            <div>
              <label className={LABEL_CLASS}>Specify Payment Mode *</label>
              <input
                required
                value={editForm.otherPaymentMode}
                onChange={(e) => setEditForm({ ...editForm, otherPaymentMode: e.target.value })}
                placeholder="e.g. Demand Draft, RTGS, QR Scanner"
                className={INPUT_CLASS}
              />
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>Additional Notes</label>
            <textarea
              rows={2}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setEditTxnModal(false);
                setSelectedTxn(null);
              }}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isPending ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
