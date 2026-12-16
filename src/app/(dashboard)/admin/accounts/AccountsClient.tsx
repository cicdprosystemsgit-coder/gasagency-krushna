"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import {
  Plus,
  ArrowRightLeft,
  Building,
  PiggyBank,
  Wallet as WalletIcon,
  PlusCircle,
  HelpCircle,
  Pencil,
  Trash2,
  Activity,
  ChevronRight,
  Banknote,
  LayoutDashboard,
  CheckCircle2,
  AlertCircle,
  TrendingDown,
} from "lucide-react";
import {
  createPersonalAccount,
  updatePersonalAccount,
  deletePersonalAccount,
} from "@/app/actions/personal-accounts";
import { addTransaction } from "@/app/actions/personal-transactions";
import { PersonalAccountType, PersonalTxnType } from "@/generated/prisma";
import {
  ErpMiniStatTile,
  ErpStatusChip,
  formatCompactINR,
} from "@/components/dashboard/DashboardErpPrimitives";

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
  isActive: boolean;
  createdAt: Date;
}

interface AccountsClientProps {
  initialAccounts: Account[];
  userId: string;
}

const PRESET_COLORS = [
  "#2563EB", // Enterprise Blue
  "#10B981", // Emerald
  "#0D9488", // Teal
  "#D97706", // Amber
  "#E11D48", // Rose
  "#7C3AED", // Violet
  "#4F46E5", // Indigo
  "#0891B2", // Cyan
  "#64748B", // Slate
];

const INPUT_CLASS =
  "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none transition";

const LABEL_CLASS =
  "block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5";

export function AccountsClient({ initialAccounts }: AccountsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const confirm = useConfirm();
  const [typeFilter, setTypeFilter] = useState<
    "ALL" | "BANK" | "CASH_WALLET" | "FD" | "LOAN" | "AGENCY"
  >("ALL");

  const [accountModal, setAccountModal] = useState(false);
  const [editAccountModal, setEditAccountModal] = useState(false);
  const [txnModal, setTxnModal] = useState(false);

  const [accountForm, setAccountForm] = useState({
    name: "",
    accountType: "SAVINGS" as PersonalAccountType,
    otherAccountType: "",
    bankName: "",
    accountNo: "",
    ifscCode: "",
    openingBalance: "0",
    isAgencyAccount: false,
    color: PRESET_COLORS[0],
    notes: "",
  });

  const [selectedAccountForEdit, setSelectedAccountForEdit] = useState<Account | null>(null);

  const [txnForm, setTxnForm] = useState({
    accountId: "",
    date: new Date().toISOString().split("T")[0],
    type: "INCOME" as PersonalTxnType | "OTHER",
    otherType: "",
    otherTypeFlow: "EXPENSE" as "INCOME" | "EXPENSE",
    amount: "",
    description: "",
    partyName: "",
    partyPhone: "",
    paymentMode: "UPI",
    otherPaymentMode: "",
    referenceNo: "",
    tags: "",
    notes: "",
  });

  const totalAssets = initialAccounts
    .filter((a) => a.accountType !== "LOAN")
    .reduce((sum, a) => sum + a.currentBalance, 0);

  const totalLiabilities = initialAccounts
    .filter((a) => a.accountType === "LOAN")
    .reduce((sum, a) => sum + Math.abs(a.currentBalance), 0);

  const netWorth = totalAssets - totalLiabilities;

  const agencyAccounts = initialAccounts.filter((a) => a.isAgencyAccount);
  const totalAgencyBalance = agencyAccounts.reduce((sum, a) => sum + a.currentBalance, 0);

  const filteredAccounts = initialAccounts.filter((acc) => {
    if (typeFilter === "ALL") return true;
    if (typeFilter === "BANK") return acc.accountType === "SAVINGS" || acc.accountType === "CURRENT";
    if (typeFilter === "CASH_WALLET") return acc.accountType === "CASH" || acc.accountType === "WALLET";
    if (typeFilter === "FD") return acc.accountType === "FD";
    if (typeFilter === "LOAN") return acc.accountType === "LOAN";
    if (typeFilter === "AGENCY") return acc.isAgencyAccount;
    return true;
  });

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!accountForm.name.trim()) {
      setError("Account name is required");
      return;
    }
    if (accountForm.accountType === "OTHER" && !accountForm.otherAccountType.trim()) {
      setError("Please specify the account type");
      return;
    }

    startTransition(async () => {
      const result = await createPersonalAccount({
        name: accountForm.name,
        accountType: accountForm.accountType,
        bankName:
          accountForm.accountType === "OTHER"
            ? accountForm.otherAccountType.trim()
            : accountForm.bankName,
        accountNo: accountForm.accountNo,
        ifscCode: accountForm.ifscCode,
        openingBalance: Number(accountForm.openingBalance) || 0,
        isAgencyAccount: accountForm.isAgencyAccount,
        color: accountForm.color,
        notes:
          accountForm.accountType === "OTHER"
            ? accountForm.notes
              ? `[Type: ${accountForm.otherAccountType.trim()}] ${accountForm.notes}`
              : `[Type: ${accountForm.otherAccountType.trim()}]`
            : accountForm.notes,
      });

      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Account created successfully!");
        setAccountModal(false);
        setAccountForm({
          name: "",
          accountType: "SAVINGS",
          otherAccountType: "",
          bankName: "",
          accountNo: "",
          ifscCode: "",
          openingBalance: "0",
          isAgencyAccount: false,
          color: PRESET_COLORS[0],
          notes: "",
        });
        router.refresh();
      }
    });
  }

  async function handleEditAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAccountForEdit) return;
    setError("");
    setSuccess("");

    if (!selectedAccountForEdit.name.trim()) {
      setError("Account name is required");
      return;
    }

    startTransition(async () => {
      const result = await updatePersonalAccount(selectedAccountForEdit.id, {
        name: selectedAccountForEdit.name,
        bankName: selectedAccountForEdit.bankName || undefined,
        accountNo: selectedAccountForEdit.accountNo || undefined,
        ifscCode: selectedAccountForEdit.ifscCode || undefined,
        openingBalance: selectedAccountForEdit.openingBalance,
        isAgencyAccount: selectedAccountForEdit.isAgencyAccount,
        color: selectedAccountForEdit.color || undefined,
        notes: selectedAccountForEdit.notes || undefined,
        isActive: selectedAccountForEdit.isActive,
      });

      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Account updated successfully!");
        setEditAccountModal(false);
        setSelectedAccountForEdit(null);
        router.refresh();
      }
    });
  }

  async function handleDeleteAccount(id: string) {
    const ok = await confirm({
      title: "Archive / Delete Account",
      message: "Are you sure you want to archive/delete this account?",
      confirmText: "Delete Account",
      variant: "danger",
    });
    if (!ok) return;
    setError("");
    setSuccess("");

    startTransition(async () => {
      const result = await deletePersonalAccount(id);
      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Account deleted successfully!");
        setEditAccountModal(false);
        router.refresh();
      }
    });
  }

  async function handleAddTxn(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!txnForm.accountId) {
      setError("Please select an account");
      return;
    }
    if (!txnForm.amount || Number(txnForm.amount) <= 0) {
      setError("Please enter a valid amount");
      return;
    }
    if (!txnForm.description.trim()) {
      setError("Description is required");
      return;
    }
    if (txnForm.type === "OTHER" && !txnForm.otherType.trim()) {
      setError("Please specify the custom transaction type");
      return;
    }
    if (txnForm.paymentMode === "OTHER" && !txnForm.otherPaymentMode.trim()) {
      setError("Please specify the payment mode");
      return;
    }

    startTransition(async () => {
      const isOtherType = txnForm.type === "OTHER";
      const finalType: PersonalTxnType = isOtherType
        ? txnForm.otherTypeFlow
        : (txnForm.type as PersonalTxnType);
      const customTypeTag = isOtherType ? txnForm.otherType.trim() : null;
      const effectivePaymentMode =
        txnForm.paymentMode === "OTHER" ? txnForm.otherPaymentMode.trim() : txnForm.paymentMode;

      const tagsList = txnForm.tags
        ? txnForm.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];
      if (customTypeTag && !tagsList.includes(customTypeTag)) {
        tagsList.push(customTypeTag);
      }

      const finalDescription = isOtherType
        ? `[${txnForm.otherType.trim()}] ${txnForm.description.trim()}`
        : txnForm.description.trim();

      const result = await addTransaction({
        accountId: txnForm.accountId,
        date: txnForm.date,
        type: finalType,
        amount: Number(txnForm.amount),
        description: finalDescription,
        partyName: txnForm.partyName || undefined,
        partyPhone: txnForm.partyPhone || undefined,
        paymentMode: effectivePaymentMode,
        referenceNo: txnForm.referenceNo || undefined,
        tags: tagsList,
        notes: txnForm.notes || undefined,
      });

      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Transaction recorded successfully!");
        setTxnModal(false);
        setTxnForm({
          accountId: "",
          date: new Date().toISOString().split("T")[0],
          type: "INCOME",
          otherType: "",
          otherTypeFlow: "EXPENSE",
          amount: "",
          description: "",
          partyName: "",
          partyPhone: "",
          paymentMode: "UPI",
          otherPaymentMode: "",
          referenceNo: "",
          tags: "",
          notes: "",
        });
        router.refresh();
      }
    });
  }

  const getAccountTypeIcon = (type: PersonalAccountType) => {
    switch (type) {
      case "SAVINGS":
      case "CURRENT":
        return <Building className="w-4 h-4" />;
      case "CASH":
        return <Banknote className="w-4 h-4" />;
      case "WALLET":
        return <WalletIcon className="w-4 h-4" />;
      case "FD":
        return <PiggyBank className="w-4 h-4" />;
      case "LOAN":
        return <ArrowRightLeft className="w-4 h-4" />;
      default:
        return <HelpCircle className="w-4 h-4" />;
    }
  };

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

      {/* ── KPI Summary Strip (Admin Dashboard ErpMiniStatTile Pattern) ── */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpMiniStatTile
          label="Consolidated Net Worth"
          value={formatCurrency(netWorth)}
          subtext={`${initialAccounts.length} active ledgers`}
          icon={<WalletIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Total Assets"
          value={formatCurrency(totalAssets)}
          subtext="Bank, Cash, Wallets & FDs"
          icon={<Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Total Liabilities"
          value={formatCurrency(totalLiabilities)}
          subtext="Outstanding personal loans"
          icon={<TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
          accentColor="#E11D48"
        />
        <ErpMiniStatTile
          label={`Agency Accounts (${agencyAccounts.length})`}
          value={agencyAccounts.length > 0 ? formatCompactINR(totalAgencyBalance) : "Not Set"}
          subtext={
            agencyAccounts.length > 0
              ? `Exact: ${formatCurrency(totalAgencyBalance)}`
              : "Mark an account as Agency"
          }
          icon={<Building className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          href={agencyAccounts.length > 0 ? "/admin/accounts/agency-account" : undefined}
          accentColor="#D97706"
        />
      </section>

      {/* ── Toolbar: Actions & Account Type Switcher ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setError("");
              if (initialAccounts.length === 0) {
                setError("Please create an account first");
                return;
              }
              setTxnModal(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" /> Add Transaction
          </button>

          <Link
            href="/admin/accounts/transfer"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" /> Fund Transfer
          </Link>

          {agencyAccounts.length > 0 && (
            <Link
              href="/admin/accounts/agency-account"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Activity className="w-3.5 h-3.5 text-amber-600" /> Agency Books ({agencyAccounts.length})
            </Link>
          )}

          <Link
            href="/admin/accounts/dashboard"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-blue-600" /> Finance Overview
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 justify-between lg:justify-end">
          <div className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex-wrap">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "BANK", label: "Banks" },
                { key: "CASH_WALLET", label: "Cash & Wallets" },
                { key: "FD", label: "FDs" },
                { key: "LOAN", label: "Loans" },
                { key: "AGENCY", label: "Agency" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTypeFilter(tab.key)}
                className={cn(
                  "px-2.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer",
                  typeFilter === tab.key
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setError("");
              setAccountForm({
                name: "",
                accountType: "SAVINGS",
                otherAccountType: "",
                bankName: "",
                accountNo: "",
                ifscCode: "",
                openingBalance: "0",
                isAgencyAccount: false,
                color: PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)],
                notes: "",
              });
              setAccountModal(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-blue-200 dark:border-blue-500/40 bg-blue-50/70 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Account
          </button>
        </div>
      </div>

      {/* ── Active Account Cards Grid ── */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <span>Active Accounts & Wallets</span>
            <span className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded">
              {filteredAccounts.length} / {initialAccounts.length}
            </span>
          </h2>
        </div>

        {initialAccounts.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center">
            <div className="w-12 h-12 bg-blue-50 dark:bg-blue-500/15 rounded-md flex items-center justify-center text-blue-600 dark:text-blue-400 mx-auto mb-3">
              <WalletIcon className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              No Accounts Added Yet
            </h3>
            <p className="text-slate-500 dark:text-slate-400 text-xs max-w-md mx-auto mb-4">
              Track your physical cash drawers, digital wallets, bank savings/current ledgers, fixed deposits, and loans in one unified vault.
            </p>
            <button
              type="button"
              onClick={() => setAccountModal(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer"
            >
              Add Your First Account
            </button>
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No accounts match the selected category filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredAccounts.map((account) => {
              const accentHex = account.color || "#2563EB";
              return (
                <div
                  key={account.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between overflow-hidden"
                  style={{ borderTopWidth: "2px", borderTopColor: accentHex }}
                >
                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${accentHex}16`, color: accentHex }}
                        >
                          {getAccountTypeIcon(account.accountType)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {account.name}
                          </h3>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {account.bankName || account.accountType}
                            {account.accountNo ? ` · •••• ${account.accountNo.slice(-4)}` : ""}
                            {account.ifscCode ? ` · ${account.ifscCode}` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {account.isAgencyAccount && <ErpStatusChip status="PENDING" label="Agency" />}
                        <button
                          type="button"
                          aria-label={`Edit ${account.name}`}
                          onClick={() => {
                            setSelectedAccountForEdit(account);
                            setEditAccountModal(true);
                          }}
                          className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-baseline justify-between gap-2">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          Available Balance
                        </span>
                        <p
                          className={cn(
                            "text-2xl font-bold font-mono tabular-nums tracking-tight mt-0.5",
                            account.accountType === "LOAN"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-slate-900 dark:text-white"
                          )}
                        >
                          {formatCurrency(account.currentBalance)}
                        </p>
                      </div>
                      <ErpStatusChip
                        status={
                          account.accountType === "LOAN"
                            ? "REJECTED"
                            : account.isAgencyAccount
                            ? "PENDING"
                            : account.accountType === "FD"
                            ? "VERIFIED_BY_GODOWN"
                            : "CONFIRMED"
                        }
                        label={account.accountType}
                      />
                    </div>

                    {account.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic truncate">
                        {account.notes}
                      </p>
                    )}
                  </div>

                  <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-400">
                      Added {formatDate(account.createdAt)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          setTxnForm((prev) => ({ ...prev, accountId: account.id }));
                          setTxnModal(true);
                        }}
                        className="px-2 py-1 rounded text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        + Entry
                      </button>
                      <Link
                        href={`/admin/accounts/${account.id}`}
                        className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Statement <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Add Account Modal ── */}
      <Modal
        open={accountModal}
        onClose={() => setAccountModal(false)}
        title="Add Personal Account"
        size="md"
      >
        <form onSubmit={handleAddAccount} className="space-y-4">
          <div>
            <label className={LABEL_CLASS}>Account Name *</label>
            <input
              value={accountForm.name}
              onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
              placeholder="e.g. SBI Salary Account, Cash Box"
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Account Type *</label>
              <select
                value={accountForm.accountType}
                onChange={(e) =>
                  setAccountForm({
                    ...accountForm,
                    accountType: e.target.value as PersonalAccountType,
                  })
                }
                className={INPUT_CLASS}
              >
                <option value="SAVINGS">Savings Account</option>
                <option value="CURRENT">Current Account</option>
                <option value="CASH">Cash in Hand</option>
                <option value="WALLET">Wallet (GPay/PhonePe)</option>
                <option value="FD">Fixed Deposit (FD)</option>
                <option value="LOAN">Personal Loan</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLASS}>Opening Balance (₹) *</label>
              <input
                type="number"
                value={accountForm.openingBalance}
                onChange={(e) =>
                  setAccountForm({ ...accountForm, openingBalance: e.target.value })
                }
                placeholder="0.00"
                className={cn(INPUT_CLASS, "font-mono tabular-nums")}
              />
            </div>
          </div>

          {accountForm.accountType === "OTHER" && (
            <div>
              <label className={LABEL_CLASS}>Specify Account Type *</label>
              <input
                required
                value={accountForm.otherAccountType}
                onChange={(e) =>
                  setAccountForm({ ...accountForm, otherAccountType: e.target.value })
                }
                placeholder="e.g. Demat Account, Chit Fund, Gold Loan"
                className={INPUT_CLASS}
              />
            </div>
          )}

          {["SAVINGS", "CURRENT"].includes(accountForm.accountType) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={LABEL_CLASS}>Bank Name</label>
                <input
                  value={accountForm.bankName}
                  onChange={(e) => setAccountForm({ ...accountForm, bankName: e.target.value })}
                  placeholder="e.g. State Bank of India"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Last 4 Digits</label>
                <input
                  maxLength={4}
                  value={accountForm.accountNo}
                  onChange={(e) => setAccountForm({ ...accountForm, accountNo: e.target.value })}
                  placeholder="4521"
                  className={cn(INPUT_CLASS, "font-mono")}
                />
              </div>
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>Accent Color</label>
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map((color) => (
                <button
                  type="button"
                  key={color}
                  onClick={() => setAccountForm({ ...accountForm, color })}
                  className={cn(
                    "w-6 h-6 rounded-full transition-transform cursor-pointer",
                    accountForm.color === color
                      ? "scale-125 ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900"
                      : ""
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-md border border-slate-200 dark:border-slate-700">
            <input
              type="checkbox"
              id="isAgency"
              checked={accountForm.isAgencyAccount}
              onChange={(e) =>
                setAccountForm({ ...accountForm, isAgencyAccount: e.target.checked })
              }
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
            />
            <label
              htmlFor="isAgency"
              className="text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Mark as official Agency Account (Supports multiple agency accounts)
            </label>
          </div>

          <div>
            <label className={LABEL_CLASS}>Notes</label>
            <textarea
              rows={2}
              value={accountForm.notes}
              onChange={(e) => setAccountForm({ ...accountForm, notes: e.target.value })}
              placeholder="Add bank details or branch name..."
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAccountModal(false)}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isPending ? "Creating..." : "Create Account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ── Edit Account Modal ── */}
      <Modal
        open={editAccountModal}
        onClose={() => {
          setEditAccountModal(false);
          setSelectedAccountForEdit(null);
        }}
        title="Edit Account Details"
        size="md"
      >
        {selectedAccountForEdit && (
          <form onSubmit={handleEditAccount} className="space-y-4">
            <div>
              <label className={LABEL_CLASS}>Account Name *</label>
              <input
                value={selectedAccountForEdit.name}
                onChange={(e) =>
                  setSelectedAccountForEdit({ ...selectedAccountForEdit, name: e.target.value })
                }
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Opening Balance (₹) *</label>
                <input
                  type="number"
                  value={selectedAccountForEdit.openingBalance}
                  onChange={(e) =>
                    setSelectedAccountForEdit({
                      ...selectedAccountForEdit,
                      openingBalance: Number(e.target.value),
                    })
                  }
                  className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Bank Name</label>
                <input
                  value={selectedAccountForEdit.bankName || ""}
                  onChange={(e) =>
                    setSelectedAccountForEdit({
                      ...selectedAccountForEdit,
                      bankName: e.target.value,
                    })
                  }
                  placeholder="e.g. HDFC"
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Account No (Last 4 digits)</label>
                <input
                  value={selectedAccountForEdit.accountNo || ""}
                  onChange={(e) =>
                    setSelectedAccountForEdit({
                      ...selectedAccountForEdit,
                      accountNo: e.target.value,
                    })
                  }
                  placeholder="e.g. 5623"
                  className={cn(INPUT_CLASS, "font-mono")}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>IFSC Code</label>
                <input
                  value={selectedAccountForEdit.ifscCode || ""}
                  onChange={(e) =>
                    setSelectedAccountForEdit({
                      ...selectedAccountForEdit,
                      ifscCode: e.target.value,
                    })
                  }
                  placeholder="IFSC"
                  className={cn(INPUT_CLASS, "font-mono uppercase")}
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLASS}>Accent Color</label>
              <div className="flex flex-wrap gap-2">
                {PRESET_COLORS.map((color) => (
                  <button
                    type="button"
                    key={color}
                    onClick={() =>
                      setSelectedAccountForEdit({ ...selectedAccountForEdit, color })
                    }
                    className={cn(
                      "w-6 h-6 rounded-full transition-transform cursor-pointer",
                      selectedAccountForEdit.color === color
                        ? "scale-125 ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900"
                        : ""
                    )}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-md border border-slate-200 dark:border-slate-700">
              <input
                type="checkbox"
                id="editIsAgency"
                checked={selectedAccountForEdit.isAgencyAccount}
                onChange={(e) =>
                  setSelectedAccountForEdit({
                    ...selectedAccountForEdit,
                    isAgencyAccount: e.target.checked,
                  })
                }
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
              />
              <label
                htmlFor="editIsAgency"
                className="text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Mark as official Agency Account (Supports multiple agency accounts)
              </label>
            </div>

            <div>
              <label className={LABEL_CLASS}>Notes</label>
              <textarea
                rows={2}
                value={selectedAccountForEdit.notes || ""}
                onChange={(e) =>
                  setSelectedAccountForEdit({ ...selectedAccountForEdit, notes: e.target.value })
                }
                className={INPUT_CLASS}
              />
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 flex justify-between items-center">
              <button
                type="button"
                onClick={() => handleDeleteAccount(selectedAccountForEdit.id)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Archive Account
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditAccountModal(false);
                    setSelectedAccountForEdit(null);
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
            </div>
          </form>
        )}
      </Modal>

      {/* ── Add Transaction Modal ── */}
      <Modal
        open={txnModal}
        onClose={() => setTxnModal(false)}
        title="Record Personal Transaction"
        size="md"
      >
        <form onSubmit={handleAddTxn} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Select Account *</label>
              <select
                value={txnForm.accountId}
                onChange={(e) => setTxnForm({ ...txnForm, accountId: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="">-- Choose Account --</option>
                {initialAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatCurrency(a.currentBalance)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Transaction Date *</label>
              <CalendarPicker
                value={txnForm.date}
                onChange={(d) => setTxnForm({ ...txnForm, date: d })}
                clearable={false}
                className="w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Type *</label>
              <select
                value={txnForm.type}
                onChange={(e) =>
                  setTxnForm({ ...txnForm, type: e.target.value as PersonalTxnType | "OTHER" })
                }
                className={INPUT_CLASS}
              >
                <option value="INCOME">Income / Deposit</option>
                <option value="EXPENSE">Expense / Purchase</option>
                <option value="PAID_TO">Paid To Someone</option>
                <option value="RECEIVED_FROM">Received From Someone</option>
                <option value="AGENCY_DEPOSIT">Capital Deposit to Agency</option>
                <option value="AGENCY_WITHDRAWAL">Drawing from Agency</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Amount (₹) *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={txnForm.amount}
                onChange={(e) => setTxnForm({ ...txnForm, amount: e.target.value })}
                placeholder="0.00"
                className={cn(INPUT_CLASS, "font-mono tabular-nums")}
              />
            </div>
          </div>

          {txnForm.type === "OTHER" && (
            <div className="p-3.5 bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-md space-y-3">
              <div>
                <label className={LABEL_CLASS}>Specify Transaction Type *</label>
                <input
                  required
                  value={txnForm.otherType}
                  onChange={(e) => setTxnForm({ ...txnForm, otherType: e.target.value })}
                  placeholder="e.g. Consulting Fee, Penalty, Asset Sale, Gift"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Transaction Flow (Balance Effect) *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTxnForm({ ...txnForm, otherTypeFlow: "EXPENSE" })}
                    className={cn(
                      "py-2 px-3 rounded-md text-xs font-semibold border transition flex items-center justify-center gap-1.5 cursor-pointer",
                      txnForm.otherTypeFlow === "EXPENSE"
                        ? "bg-rose-600 text-white border-rose-600"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    )}
                  >
                    Money Out (Debit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxnForm({ ...txnForm, otherTypeFlow: "INCOME" })}
                    className={cn(
                      "py-2 px-3 rounded-md text-xs font-semibold border transition flex items-center justify-center gap-1.5 cursor-pointer",
                      txnForm.otherTypeFlow === "INCOME"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    )}
                  >
                    Money In (Credit)
                  </button>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>Description *</label>
            <input
              value={txnForm.description}
              onChange={(e) => setTxnForm({ ...txnForm, description: e.target.value })}
              placeholder="e.g. Fuel purchase, Rent payment, Paid Mahesh"
              className={INPUT_CLASS}
            />
          </div>

          {["PAID_TO", "RECEIVED_FROM"].includes(txnForm.type) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Party Name</label>
                <input
                  value={txnForm.partyName}
                  onChange={(e) => setTxnForm({ ...txnForm, partyName: e.target.value })}
                  placeholder="e.g. Ramesh Patil"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Party Phone</label>
                <input
                  value={txnForm.partyPhone}
                  onChange={(e) => setTxnForm({ ...txnForm, partyPhone: e.target.value })}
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
                value={txnForm.paymentMode}
                onChange={(e) => setTxnForm({ ...txnForm, paymentMode: e.target.value })}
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
              <label className={LABEL_CLASS}>Reference / UTR / Cheque No</label>
              <input
                value={txnForm.referenceNo}
                onChange={(e) => setTxnForm({ ...txnForm, referenceNo: e.target.value })}
                placeholder="UTR or Cheque Number"
                className={cn(INPUT_CLASS, "font-mono")}
              />
            </div>
          </div>

          {txnForm.paymentMode === "OTHER" && (
            <div>
              <label className={LABEL_CLASS}>Specify Payment Mode *</label>
              <input
                required
                value={txnForm.otherPaymentMode}
                onChange={(e) => setTxnForm({ ...txnForm, otherPaymentMode: e.target.value })}
                placeholder="e.g. Demand Draft, RTGS, QR Scanner"
                className={INPUT_CLASS}
              />
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>Tags (comma separated)</label>
            <input
              value={txnForm.tags}
              onChange={(e) => setTxnForm({ ...txnForm, tags: e.target.value })}
              placeholder="e.g. personal, medical, office-drawings"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className={LABEL_CLASS}>Additional Notes</label>
            <textarea
              rows={2}
              value={txnForm.notes}
              onChange={(e) => setTxnForm({ ...txnForm, notes: e.target.value })}
              placeholder="Any extra context for this transaction..."
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTxnModal(false)}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isPending ? "Recording..." : "Save Transaction"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
