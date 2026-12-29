"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  IndianRupee,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  XCircle,
} from "lucide-react";
import { UpiQrCode } from "@/components/ui/UpiQrCode";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import {
  cancelUpiPaymentRequest,
  confirmUpiPaymentRequest,
  createUpiPaymentRequest,
} from "@/app/actions/upi-payments";
import { buildUpiPaymentUri } from "@/lib/upi";
import type { UpiAccountSelectionResult } from "@/lib/upi-accounts";
import { formatCurrency } from "@/lib/utils";

export interface UpiCustomerOption {
  id: string;
  name: string;
  phone: string;
  customerCode: string | null;
}

export interface UpiRequestRow {
  id: string;
  amount: number;
  upiId: string;
  merchantName: string;
  txnRef: string;
  paymentApp: string;
  status: string;
  utrNo: string | null;
  note: string | null;
  confirmedAt: string | null;
  createdAt: string;
  customer: { name: string; phone: string; customerCode: string | null } | null;
  upiAccount?: { id: string; label: string; provider: string } | null;
}

interface Props {
  upiSelection: UpiAccountSelectionResult;
  customers: UpiCustomerOption[];
  initialRequests: UpiRequestRow[];
}

const APP_OPTIONS = [
  { val: "UPI", label: "Any UPI App" },
  { val: "PhonePe", label: "PhonePe" },
  { val: "GPay", label: "GPay" },
  { val: "Paytm", label: "Paytm" },
];

export function UpiCollectClient({ upiSelection, customers, initialRequests }: Props) {
  const [requests, setRequests] = useState<UpiRequestRow[]>(initialRequests);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    upiSelection.primaryAccountId ?? upiSelection.accounts[0]?.id ?? ""
  );
  const [amount, setAmount] = useState("");
  const [paymentApp, setPaymentApp] = useState("UPI");
  const [customerId, setCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [note, setNote] = useState("");
  const [utrInput, setUtrInput] = useState("");
  const [activeRequest, setActiveRequest] = useState<{
    row: UpiRequestRow;
    upiUri: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const selectedAccount =
    upiSelection.accounts.find((a) => a.id === selectedAccountId) ??
    upiSelection.accounts[0] ??
    null;

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 25);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          (c.customerCode && c.customerCode.toLowerCase().includes(q))
      )
      .slice(0, 25);
  }, [customers, customerSearch]);

  const stats = useMemo(() => {
    let confirmedTotal = 0;
    let confirmedCount = 0;
    let pendingCount = 0;
    for (const r of requests) {
      if (r.status === "CONFIRMED") {
        confirmedTotal += r.amount;
        confirmedCount++;
      } else if (r.status === "PENDING") {
        pendingCount++;
      }
    }
    return { confirmedTotal, confirmedCount, pendingCount };
  }, [requests]);

  function serializeRow(r: {
    id: string;
    amount: number;
    upiId: string;
    merchantName: string;
    txnRef: string;
    paymentApp: string;
    status: string;
    utrNo?: string | null;
    note?: string | null;
    confirmedAt?: string | Date | null;
    createdAt: string | Date;
    customer?: { name: string; phone: string; customerCode: string | null } | null;
    upiAccount?: { id: string; label: string; provider: string } | null;
  }): UpiRequestRow {
    return {
      id: r.id,
      amount: Number(r.amount),
      upiId: r.upiId,
      merchantName: r.merchantName,
      txnRef: r.txnRef,
      paymentApp: r.paymentApp,
      status: r.status,
      utrNo: r.utrNo ?? null,
      note: r.note ?? null,
      confirmedAt: r.confirmedAt ? new Date(r.confirmedAt).toISOString() : null,
      createdAt: new Date(r.createdAt).toISOString(),
      customer: r.customer ?? null,
      upiAccount: r.upiAccount ?? null,
    };
  }

  function handleGenerateQr(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Please enter a valid payment amount greater than ₹0.");
      return;
    }

    startTransition(async () => {
      const res = await createUpiPaymentRequest({
        amount: amt,
        customerId: customerId || null,
        upiAccountId: selectedAccount && selectedAccount.id !== "legacy-default" ? selectedAccount.id : null,
        paymentApp,
        note: note.trim() || null,
      });
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      if ("request" in res && res.request && res.upiUri) {
        const row = serializeRow(res.request);
        setRequests((prev) => [row, ...prev]);
        setActiveRequest({ row, upiUri: res.upiUri });
        setUtrInput("");
        toast.success("UPI Payment QR generated!");
      }
    });
  }

  function handleConfirmPaid() {
    if (!activeRequest) return;
    setError("");
    startTransition(async () => {
      const res = await confirmUpiPaymentRequest({
        requestId: activeRequest.row.id,
        utrNo: utrInput.trim() || null,
        paymentApp,
      });
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      if ("request" in res && res.request) {
        const updated = serializeRow(res.request);
        setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setActiveRequest(null);
        setAmount("");
        setNote("");
        setUtrInput("");
        setCustomerId("");
        setCustomerSearch("");
        toast.success(`Payment of ${formatCurrency(updated.amount)} confirmed!`);
      }
    });
  }

  function handleCancelActive() {
    if (!activeRequest) return;
    setError("");
    startTransition(async () => {
      const res = await cancelUpiPaymentRequest(activeRequest.row.id);
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      setRequests((prev) =>
        prev.map((r) => (r.id === activeRequest.row.id ? { ...r, status: "CANCELLED" } : r))
      );
      setActiveRequest(null);
      setUtrInput("");
      toast.info("Payment QR cancelled.");
    });
  }

  function reopenPending(row: UpiRequestRow) {
    const uri = buildUpiPaymentUri({
      upiId: row.upiId,
      merchantName: row.merchantName,
      amount: row.amount,
      txnRef: row.txnRef,
      note: row.note || `Ref ${row.txnRef}`,
    });
    setActiveRequest({ row, upiUri: uri });
    setPaymentApp(row.paymentApp || "UPI");
    setUtrInput(row.utrNo || "");
    setError("");
  }

  const isConfigured = upiSelection.enabled && upiSelection.accounts.length > 0 && !!selectedAccount;

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <ErpMiniStatTile
          label="Confirmed UPI Today"
          value={formatCurrency(stats.confirmedTotal)}
          subtext={`${stats.confirmedCount} verified payment${stats.confirmedCount === 1 ? "" : "s"}`}
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Pending Confirmation"
          value={stats.pendingCount}
          subtext="Generated QRs awaiting check"
          icon={<Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor={stats.pendingCount > 0 ? "#D97706" : "#10B981"}
        />
        <ErpMiniStatTile
          label="Active UPI Account"
          value={selectedAccount ? selectedAccount.upiId : "Not Assigned"}
          subtext={
            selectedAccount
              ? `${selectedAccount.label}${upiSelection.accounts.length > 1 ? ` (+${upiSelection.accounts.length - 1} more)` : ""}`
              : "Ask Admin to assign UPI"
          }
          icon={<QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
      </div>

      {!isConfigured && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-200">
            <p className="font-semibold">
              {!upiSelection.enabled
                ? "Direct UPI QR payments are disabled for your agency"
                : "No UPI / Merchant account is assigned to your profile"}
            </p>
            <p className="mt-1 opacity-90">
              Ask your Agency Admin to add a UPI / Merchant account and assign it to you under <strong>System Settings</strong> or <strong>Staff Management</strong>.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Generator OR Active QR Card */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-5">
          {activeRequest ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Scan to Pay Directly
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeRequest.row.upiAccount?.label || activeRequest.row.merchantName}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                  Awaiting Confirmation
                </span>
              </div>

              {error && (
                <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="py-4 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <UpiQrCode
                  upiUri={activeRequest.upiUri}
                  upiId={activeRequest.row.upiId}
                  merchantName={activeRequest.row.merchantName}
                  amount={activeRequest.row.amount}
                  txnRef={activeRequest.row.txnRef}
                  size={210}
                  showOpenAppButton
                />
              </div>

              <div className="p-3 rounded-md bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2 text-[11px] text-blue-900 dark:text-blue-200">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <p>
                  Visually check <strong>&ldquo;Payment Successful&rdquo;</strong> on the customer&apos;s phone before confirming. Money settles straight into the linked agency account.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  UPI Ref / UTR Number (Optional, recommended)
                </label>
                <input
                  type="text"
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                  placeholder="Enter 12-digit UTR from customer screen"
                  maxLength={35}
                  className="w-full px-3 py-2 rounded-md text-xs font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleConfirmPaid}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isPending ? "Confirming..." : "Confirm Paid"}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleCancelActive}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" />
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleGenerateQr} className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Generate Payment QR Code
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedAccount
                    ? `Collecting into: ${selectedAccount.label} (${selectedAccount.upiId})`
                    : "No UPI account assigned."}
                </p>
              </div>

              {error && (
                <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Account Selector when driver has multiple assigned accounts */}
              {upiSelection.accounts.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Select Merchant / UPI Account *
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {upiSelection.accounts.map((acc) => {
                      const active = acc.id === selectedAccount?.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedAccountId(acc.id)}
                          className={`px-3 py-2 rounded-md border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {acc.label}
                              {acc.isPrimary && <Star className="w-3 h-3 inline ml-1 fill-current text-amber-500" />}
                            </p>
                            <p className="text-[11px] font-mono opacity-80 truncate">
                              {acc.upiId} · {acc.provider}
                            </p>
                          </div>
                          {active && <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Amount to Collect (₹) *
                </label>
                <div className="relative">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    disabled={!isConfigured}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g. 850"
                    className="w-full pl-9 pr-3 py-2.5 rounded-md text-sm font-mono font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Customer Payment App
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {APP_OPTIONS.map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      disabled={!isConfigured}
                      onClick={() => setPaymentApp(opt.val)}
                      className={`px-3 py-2 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                        paymentApp === opt.val
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Customer (Optional)
                </label>
                <div className="relative mb-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    disabled={!isConfigured}
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Filter customer by name, phone, code..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <select
                  disabled={!isConfigured}
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                >
                  <option value="">— Walk-in / Any Customer —</option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}{c.customerCode ? ` · #${c.customerCode}` : ""})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  disabled={!isConfigured}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Cylinder refill / Pending balance"
                  maxLength={100}
                  className="w-full px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={!isConfigured || isPending}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                <QrCode className="w-4 h-4" />
                {isPending ? "Generating QR..." : "Generate Payment QR"}
              </button>
            </form>
          )}
        </div>

        {/* Right: Recent QR Collections */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Recent UPI QR Collections
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Direct payments generated from your account
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {requests.length} total
            </span>
          </div>

          {requests.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400 dark:text-slate-500">
              <QrCode className="w-8 h-8 mx-auto mb-2 opacity-40" />
              No UPI QR payments generated yet today.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(r.amount)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          r.status === "CONFIRMED"
                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                            : r.status === "CANCELLED"
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                            : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                        }`}
                      >
                        {r.status === "CONFIRMED" ? "Paid & Confirmed" : r.status === "CANCELLED" ? "Cancelled" : "Pending"}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium">
                        {r.paymentApp}
                      </span>
                      {r.upiAccount && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-medium">
                          {r.upiAccount.label}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                      {r.customer ? `${r.customer.name} (${r.customer.phone})` : "Walk-in / General Collection"}
                      {r.note ? ` · ${r.note}` : ""}
                    </p>
                    <div className="flex items-center gap-3 mt-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500 flex-wrap">
                      <span>{r.upiId}</span>
                      <span>Ref: {r.txnRef}</span>
                      {r.utrNo && <span className="text-emerald-600 dark:text-emerald-400">UTR: {r.utrNo}</span>}
                      <span>
                        {new Date(r.createdAt).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>

                  {r.status === "PENDING" && (
                    <button
                      type="button"
                      onClick={() => reopenPending(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Show QR
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
