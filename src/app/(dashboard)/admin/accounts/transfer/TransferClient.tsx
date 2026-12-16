"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTransfer } from "@/app/actions/personal-transactions";
import { formatCurrency, cn } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import {
  ArrowRightLeft,
  ArrowRight,
  Info,
  AlertTriangle,
  CheckCircle2,
  Building,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { PersonalAccountType } from "@/generated/prisma";
import { ErpStatusChip } from "@/components/dashboard/DashboardErpPrimitives";

interface Account {
  id: string;
  name: string;
  accountType: PersonalAccountType;
  currentBalance: number;
  isAgencyAccount: boolean;
  bankName: string | null;
  accountNo: string | null;
}

interface TransferClientProps {
  accounts: Account[];
}

const INPUT_CLASS =
  "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none transition";

const LABEL_CLASS =
  "block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5";

export function TransferClient({ accounts }: TransferClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [paymentMode, setPaymentMode] = useState("BANK_TRANSFER");
  const [otherPaymentMode, setOtherPaymentMode] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");

  const [confirmModal, setConfirmModal] = useState(false);

  const fromAccount = accounts.find((a) => a.id === fromAccountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const agencyAccounts = accounts.filter((a) => a.isAgencyAccount);

  const transferAmount = Number(amount) || 0;
  const fromBalanceAfter = fromAccount ? fromAccount.currentBalance - transferAmount : 0;
  const toBalanceAfter = toAccount ? toAccount.currentBalance + transferAmount : 0;

  function handlePreSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!fromAccountId) {
      setError("Please select a source account (From)");
      return;
    }
    if (!toAccountId) {
      setError("Please select a destination account (To)");
      return;
    }
    if (fromAccountId === toAccountId) {
      setError("Source and destination accounts must be different");
      return;
    }
    if (transferAmount <= 0) {
      setError("Please enter a valid transfer amount greater than ₹0");
      return;
    }
    if (!date) {
      setError("Please select a transfer date");
      return;
    }
    if (paymentMode === "OTHER" && !otherPaymentMode.trim()) {
      setError("Please specify the payment mode / type");
      return;
    }

    setConfirmModal(true);
  }

  function handleConfirmSubmit() {
    setConfirmModal(false);
    setError("");
    setSuccess("");

    startTransition(async () => {
      const effectivePaymentMode =
        paymentMode === "OTHER" ? otherPaymentMode.trim() : paymentMode;
      const result = await addTransfer(fromAccountId, toAccountId, transferAmount, {
        date,
        description: description || undefined,
        paymentMode: effectivePaymentMode,
        referenceNo: referenceNo || undefined,
        notes: notes || undefined,
      });

      if (result.error) {
        setError(result.error);
      } else {
        setSuccess("Transfer executed atomically and balances updated!");
        setFromAccountId("");
        setToAccountId("");
        setAmount("");
        setPaymentMode("BANK_TRANSFER");
        setOtherPaymentMode("");
        setReferenceNo("");
        setDescription("");
        setNotes("");
        router.refresh();
      }
    });
  }

  function handleSwapAccounts() {
    if (!fromAccountId && !toAccountId) return;
    setFromAccountId(toAccountId);
    setToAccountId(fromAccountId);
  }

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Main Double-Entry Form */}
        <div
          className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5"
          style={{ borderTopWidth: "2px", borderTopColor: "#2563EB" }}
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Double-Entry Fund Transfer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Move balances atomically between wallets, bank accounts & agency ledgers
              </p>
            </div>
            <ErpStatusChip status="VERIFIED_BY_GODOWN" label="Atomic" />
          </div>

          <form onSubmit={handlePreSubmit} className="space-y-4">
            {/* Source -> Destination Corridor */}
            <div className="grid grid-cols-1 md:grid-cols-7 items-center gap-3 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 rounded-lg">
              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                  Source Account (Debit)
                </label>
                <select
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="">-- Choose Account --</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.isAgencyAccount ? "[AGENCY] " : ""}
                      {a.name} ({formatCurrency(a.currentBalance)})
                    </option>
                  ))}
                </select>

                {fromAccount && (
                  <div className="text-[11px] font-mono tabular-nums flex justify-between text-slate-500 dark:text-slate-400 pt-0.5">
                    <span>Cur: {formatCurrency(fromAccount.currentBalance)}</span>
                    {transferAmount > 0 && (
                      <span
                        className={cn(
                          "font-semibold",
                          fromBalanceAfter < 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-slate-700 dark:text-slate-300"
                        )}
                      >
                        Post: {formatCurrency(fromBalanceAfter)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="md:col-span-1 flex justify-center py-1 md:py-0">
                <button
                  type="button"
                  onClick={handleSwapAccounts}
                  title="Swap source and destination"
                  className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4 hidden md:block" />
                  <ArrowRightLeft className="w-4 h-4 md:hidden rotate-90" />
                </button>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <div className="flex flex-wrap justify-between items-center gap-1">
                  <label className="block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    Destination (Credit)
                  </label>
                  {agencyAccounts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {agencyAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => {
                            setToAccountId(acc.id);
                            if (fromAccountId === acc.id) setFromAccountId("");
                          }}
                          className={cn(
                            "text-[10px] font-semibold px-2 py-0.5 rounded transition-colors inline-flex items-center gap-1 cursor-pointer",
                            toAccountId === acc.id
                              ? "bg-amber-500 text-slate-950"
                              : "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100"
                          )}
                          title={`Quick select ${acc.name}`}
                        >
                          <Building className="w-3 h-3" /> {acc.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="">-- Choose Account --</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.isAgencyAccount ? "[AGENCY] " : ""}
                      {a.name} ({formatCurrency(a.currentBalance)})
                    </option>
                  ))}
                </select>

                {toAccount && (
                  <div className="text-[11px] font-mono tabular-nums flex justify-between text-slate-500 dark:text-slate-400 pt-0.5">
                    <span>Cur: {formatCurrency(toAccount.currentBalance)}</span>
                    {transferAmount > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Post: {formatCurrency(toBalanceAfter)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Transfer Amount (₹) *</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-semibold text-xs">
                    ₹
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className={cn(INPUT_CLASS, "pl-7 font-mono font-semibold tabular-nums")}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Transfer Date *</label>
                <CalendarPicker
                  value={date}
                  onChange={setDate}
                  clearable={false}
                  className="w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Payment Mode / Type</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS/RTGS)</option>
                  <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                  <option value="CASH">Cash Withdrawal / Deposit</option>
                  <option value="CHEQUE">Cheque Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS}>UTR / Reference / Cheque No.</label>
                <input
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="UTR transaction log ID"
                  className={cn(INPUT_CLASS, "font-mono")}
                />
              </div>
            </div>

            {paymentMode === "OTHER" && (
              <div>
                <label className={LABEL_CLASS}>Specify Payment Mode / Type *</label>
                <input
                  required
                  value={otherPaymentMode}
                  onChange={(e) => setOtherPaymentMode(e.target.value)}
                  placeholder="e.g. Demand Draft, Internal Journal"
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div>
              <label className={LABEL_CLASS}>Custom Description</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Leave blank for auto-generated description"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS}>Additional Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add any internal remarks or transfer context..."
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-4 py-2 rounded-md transition-colors cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Review & Transfer Funds
              </button>
            </div>
          </form>
        </div>

        {/* Right Telemetry Panel */}
        <div className="lg:col-span-4 space-y-4">
          <div
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3"
            style={{ borderTopWidth: "2px", borderTopColor: "#0D9488" }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Transfer Preview
              </h3>
              <ErpStatusChip status="CONFIRMED" label="Balanced" />
            </div>

            <div className="rounded-md bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">Amount</span>
                <span className="font-mono font-bold tabular-nums text-base text-slate-900 dark:text-white">
                  {formatCurrency(transferAmount)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">From (Debit)</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400 truncate max-w-[180px]">
                  {fromAccount ? fromAccount.name : "Not selected"}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">To (Credit)</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 truncate max-w-[180px]">
                  {toAccount ? toAccount.name : "Not selected"}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/25 rounded-md p-3">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>
                Writes synchronized <span className="font-mono font-semibold">TRANSFER_OUT</span> and{" "}
                <span className="font-mono font-semibold">TRANSFER_IN</span> entries in one transaction.
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Available Account Balances
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                      {acc.name}
                    </span>
                    {acc.isAgencyAccount && <ErpStatusChip status="PENDING" label="Agency" />}
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                    {formatCurrency(acc.currentBalance)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Confirmation Modal ── */}
      <Modal
        open={confirmModal}
        onClose={() => setConfirmModal(false)}
        title="Confirm Atomic Fund Transfer"
        size="md"
      >
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-md space-y-2">
            <h4 className="font-semibold text-xs text-slate-700 dark:text-slate-200 uppercase tracking-wider">
              Transfer Preview
            </h4>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-500 dark:text-slate-400">Transfer Amount:</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white text-sm">
                {formatCurrency(transferAmount)}
              </span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-500 dark:text-slate-400">Mode:</span>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {paymentMode === "OTHER" ? otherPaymentMode : paymentMode}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  From Account
                </span>
                <p className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                  {fromAccount?.name}
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <span className="text-slate-400 line-through text-xs">
                  {formatCurrency(fromAccount?.currentBalance || 0)}
                </span>
                <p
                  className={cn(
                    "font-semibold text-sm",
                    fromBalanceAfter < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-800 dark:text-slate-100"
                  )}
                >
                  {formatCurrency(fromBalanceAfter)}
                </p>
              </div>
            </div>

            <div className="flex justify-between items-center">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  To Account
                </span>
                <p className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                  {toAccount?.name}
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <span className="text-slate-400 line-through text-xs">
                  {formatCurrency(toAccount?.currentBalance || 0)}
                </span>
                <p className="font-semibold text-emerald-600 dark:text-emerald-400 text-sm">
                  {formatCurrency(toBalanceAfter)}
                </p>
              </div>
            </div>
          </div>

          {fromBalanceAfter < 0 && (
            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 p-3 rounded-md flex items-start gap-2 text-xs text-rose-800 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Warning: Overdraft Alert</p>
                <p>The source account balance will drop below zero after this transfer.</p>
              </div>
            </div>
          )}

          <div className="bg-blue-50/60 dark:bg-blue-500/10 border border-blue-200/60 dark:border-blue-500/25 p-3 rounded-md text-[11px] text-blue-900 dark:text-blue-200 flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <p>
              This double-entry transfer records both{" "}
              <span className="font-mono font-semibold">TRANSFER_OUT</span> and{" "}
              <span className="font-mono font-semibold">TRANSFER_IN</span> atomically.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setConfirmModal(false)}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmSubmit}
              disabled={isPending}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-md transition-colors cursor-pointer disabled:opacity-50"
            >
              {isPending ? "Executing..." : "Confirm & Transfer"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
