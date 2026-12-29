"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Clock, QrCode, Search, Users, XCircle } from "lucide-react";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { formatCurrency } from "@/lib/utils";

export interface AdminUpiAccountOption {
  id: string;
  label: string;
  upiId: string;
  provider: string;
  linkedBankName: string | null;
}

export interface AdminUpiCollectionRow {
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
  deliveryRecordId: string | null;
  deliveryBoy: { id: string; name: string };
  customer: { name: string; phone: string; customerCode: string | null } | null;
  upiAccount: { id: string; label: string; provider: string } | null;
}

interface Props {
  accounts: AdminUpiAccountOption[];
  drivers: Array<{ id: string; name: string }>;
  rows: AdminUpiCollectionRow[];
}

export function UpiCollectionsClient({ accounts, drivers, rows }: Props) {
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [driverFilter, setDriverFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (accountFilter !== "ALL" && (r.upiAccount?.id ?? "LEGACY") !== accountFilter) return false;
      if (driverFilter !== "ALL" && r.deliveryBoy.id !== driverFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (dateFilter && r.createdAt.slice(0, 10) !== dateFilter) return false;
      if (q) {
        const hay = [
          r.utrNo ?? "",
          r.txnRef,
          r.upiId,
          r.deliveryBoy.name,
          r.customer?.name ?? "",
          r.customer?.phone ?? "",
          r.upiAccount?.label ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, accountFilter, driverFilter, statusFilter, dateFilter, query]);

  const summary = useMemo(() => {
    let confirmedAmt = 0;
    let confirmedCount = 0;
    let pendingAmt = 0;
    let withUtr = 0;
    for (const r of filtered) {
      if (r.status === "CONFIRMED") {
        confirmedAmt += r.amount;
        confirmedCount++;
        if (r.utrNo) withUtr++;
      } else if (r.status === "PENDING") {
        pendingAmt += r.amount;
      }
    }
    return { confirmedAmt, confirmedCount, pendingAmt, withUtr };
  }, [filtered]);

  const perAccountTotals = useMemo(() => {
    const map = new Map<
      string,
      { id: string; label: string; upiId: string; provider: string; linkedBankName: string | null; confirmed: number; count: number; pending: number }
    >();
    for (const a of accounts) {
      map.set(a.id, {
        id: a.id,
        label: a.label,
        upiId: a.upiId,
        provider: a.provider,
        linkedBankName: a.linkedBankName,
        confirmed: 0,
        count: 0,
        pending: 0,
      });
    }
    for (const r of filtered) {
      const key = r.upiAccount?.id ?? `raw:${r.upiId}`;
      const existing = map.get(key) ?? {
        id: key,
        label: r.upiAccount?.label ?? r.merchantName,
        upiId: r.upiId,
        provider: r.upiAccount?.provider ?? "UPI",
        linkedBankName: null,
        confirmed: 0,
        count: 0,
        pending: 0,
      };
      if (r.status === "CONFIRMED") {
        existing.confirmed += r.amount;
        existing.count += 1;
      } else if (r.status === "PENDING") {
        existing.pending += r.amount;
      }
      map.set(key, existing);
    }
    return Array.from(map.values());
  }, [accounts, filtered]);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <ErpMiniStatTile
          label="Confirmed Collections"
          value={formatCurrency(summary.confirmedAmt)}
          subtext={`${summary.confirmedCount} paid transactions`}
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Pending QRs"
          value={formatCurrency(summary.pendingAmt)}
          subtext="Awaiting confirmation"
          icon={<Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor="#D97706"
        />
        <ErpMiniStatTile
          label="UTR Recorded"
          value={`${summary.withUtr} / ${summary.confirmedCount}`}
          subtext="Confirmed with UTR ref"
          icon={<QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Active UPI Accounts"
          value={accounts.length}
          subtext={`${drivers.length} delivery boys`}
          icon={<Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
          accentColor="#7C3AED"
        />
      </div>

      {/* Per-UPI-Account Breakdown Cards */}
      {perAccountTotals.length > 0 && (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
            Breakdown by Agency UPI / Merchant Account
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {perAccountTotals.map((acc) => (
              <div
                key={acc.id}
                onClick={() =>
                  setAccountFilter((prev) => (prev === acc.id ? "ALL" : acc.id))
                }
                className={`p-3 rounded-md border cursor-pointer transition-colors ${
                  accountFilter === acc.id
                    ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/30"
                    : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {acc.label}
                  </p>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {acc.provider}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {acc.upiId}{acc.linkedBankName ? ` → ${acc.linkedBankName}` : ""}
                </p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(acc.confirmed)}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {acc.count} paid{acc.pending > 0 ? ` · ${formatCurrency(acc.pending)} pending` : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search UTR, Ref, customer..."
              className="w-full pl-8 pr-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All UPI Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label} ({a.upiId})
              </option>
            ))}
          </select>

          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className="px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Delivery Boys</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Statuses</option>
            <option value="CONFIRMED">Paid &amp; Confirmed</option>
            <option value="PENDING">Pending</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400 dark:text-slate-500">
            No UPI QR records match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Time</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Delivery Boy</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">UPI / Merchant Account</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Customer</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Ref / UTR</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500">Amount</th>
                  <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(r.createdAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {r.deliveryBoy.name}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {r.upiAccount?.label ?? r.merchantName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400">{r.upiId}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {r.customer ? `${r.customer.name} (${r.customer.phone})` : "Walk-in / Standalone"}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <p className="text-slate-600 dark:text-slate-300">{r.txnRef}</p>
                      {r.utrNo && (
                        <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          UTR: {r.utrNo}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {formatCurrency(r.amount)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          r.status === "CONFIRMED"
                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                            : r.status === "CANCELLED"
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                            : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                        }`}
                      >
                        {r.status === "CONFIRMED" ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : r.status === "CANCELLED" ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {r.status === "CONFIRMED" ? "Paid" : r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

