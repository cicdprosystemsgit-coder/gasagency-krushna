"use client";

import { useState } from "react";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  Search,
  CheckCircle2,
  RefreshCw,
  Clock,
  User,
  Hash,
  ShieldCheck,
  Calendar,
  Layers,
  ArrowRightLeft
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

interface RegulatorRecordItem {
  id: string;
  regulatorNo: string;
  status: string;
  issuedAt: Date | string;
  notes: string | null;
  createdAt: Date | string;
  customer: {
    id: string;
    name: string;
    phone: string;
    customerCode: string | null;
    type: string;
  };
  officeTransaction?: {
    id: string;
    date: Date | string;
    amount: number;
    paymentMode: string;
    type: string;
    addedBy: { name: string };
  } | null;
  replacedBy?: {
    id: string;
    regulatorNo: string;
    issuedAt: Date | string;
  } | null;
  replaces?: {
    id: string;
    regulatorNo: string;
    issuedAt: Date | string;
  } | null;
}

interface RegulatorsClientProps {
  records: RegulatorRecordItem[];
}

export function RegulatorsClient({ records }: RegulatorsClientProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ISSUED" | "REPLACED">("ALL");

  const filteredRecords = records.filter((r) => {
    const statusMatch = statusFilter === "ALL" || r.status === statusFilter;
    const q = searchQuery.toLowerCase().trim();
    const textMatch =
      !q ||
      r.regulatorNo.toLowerCase().includes(q) ||
      r.customer.name.toLowerCase().includes(q) ||
      r.customer.phone.includes(q) ||
      (r.customer.customerCode ?? "").toLowerCase().includes(q);
    return statusMatch && textMatch;
  });

  const totalIssued = records.length;
  const activeRegulators = records.filter((r) => r.status === "ISSUED").length;
  const totalReplaced = records.filter((r) => r.status === "REPLACED").length;

  async function handleExportPDF() {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Regulator Serial Tracking Audit Report",
      subtitle: `Filter: ${statusFilter} (${filteredRecords.length} devices)`,
      filename: `Regulators_Audit_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Tracked", value: pdfInt(totalIssued), tone: "info" },
        { label: "Active (Issued)", value: pdfInt(activeRegulators), tone: "positive" },
        { label: "Faulty / Replaced", value: pdfInt(totalReplaced), tone: "warning" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Serial No", "Customer", "Phone", "Code", "Status", "Issued Date", "Charges", "Mode", "Replacement Info"]],
          body: filteredRecords.map((r) => [
            r.regulatorNo,
            r.customer.name,
            r.customer.phone,
            r.customer.customerCode || "-",
            r.status,
            formatDate(r.issuedAt),
            r.officeTransaction ? pdfCurrency(r.officeTransaction.amount) : "-",
            r.officeTransaction ? r.officeTransaction.paymentMode : "-",
            r.replacedBy ? `Replaced by #${r.replacedBy.regulatorNo}` : r.replaces ? `Replaces #${r.replaces.regulatorNo}` : "-",
          ]),
          columnStyles: { 6: { halign: "right" } },
        },
      ],
    });
  }

  async function handleExportExcel() {
    await exportSheetsToExcel(`Regulators_Audit_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Regulators Ledger",
        title: "Regulator Serial Tracking Audit",
        subtitle: `Status Filter: ${statusFilter}`,
        orientation: "landscape",
        columns: [
          { header: "Serial No", key: "serialNo", type: "text" },
          { header: "Customer Name", key: "customerName", type: "text", width: 24 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Consumer Code", key: "code", type: "text" },
          { header: "Status", key: "status", type: "text" },
          { header: "Issued Date", key: "issuedAt", type: "date" },
          { header: "Charges", key: "amount", type: "currency", sumTotal: true },
          { header: "Payment Mode", key: "mode", type: "text" },
          { header: "Replaced By / Replaces", key: "history", type: "text", width: 24 },
        ],
        rows: filteredRecords.map((r) => ({
          serialNo: r.regulatorNo,
          customerName: r.customer.name,
          phone: r.customer.phone,
          code: r.customer.customerCode ?? "",
          status: r.status,
          issuedAt: formatDate(r.issuedAt),
          amount: r.officeTransaction?.amount ?? 0,
          mode: r.officeTransaction?.paymentMode ?? "",
          history: r.replacedBy
            ? `Replaced by #${r.replacedBy.regulatorNo}`
            : r.replaces
            ? `Replaces #${r.replaces.regulatorNo}`
            : "",
        })),
      },
    ]);
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Header Bar */}
      <div
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800"
        style={{ borderTopColor: "#2563EB", borderTopWidth: "2px" }}
      >
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-white">
              Regulator Ledger &amp; Device Tracking
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Complete audit history of customer regulator issuances, serial numbers, and replacement exchanges.
            </p>
          </div>
        </div>
        <ExportActions
          onExportPDF={handleExportPDF}
          onExportExcel={handleExportExcel}
          disabled={filteredRecords.length === 0}
        />
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <ErpMiniStatTile
          label="Total Regulators Tracked"
          value={totalIssued}
          subtext="Serial registry"
          icon={<Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Active Regulators (In Use)"
          value={activeRegulators}
          subtext="Issued to customers"
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Faulty / Replaced Regulators"
          value={totalReplaced}
          subtext="Returned & swapped"
          icon={<RefreshCw className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
          accentColor="#7C3AED"
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-[#0F172A] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search serial no, customer name or phone..."
            className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="inline-flex gap-0.5 p-0.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-md w-full sm:w-auto">
          {(["ALL", "ISSUED", "REPLACED"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                "px-3.5 py-1.5 rounded-md text-xs font-semibold transition flex-1 sm:flex-initial cursor-pointer",
                statusFilter === st
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              )}
            >
              {st === "ALL" ? "All Regulators" : st === "ISSUED" ? "Active (Issued)" : "Replaced (Faulty)"}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filteredRecords.length === 0 ? (
            <div className="px-4 py-12 text-center text-slate-500 dark:text-slate-400 text-xs">
              <ShieldCheck className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              No regulator records found matching your filters.
            </div>
          ) : (
            filteredRecords.map((r) => (
              <div key={`mob-reg-${r.id}`} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded text-[11px]">
                      #{r.regulatorNo}
                    </span>
                    <p className="font-semibold text-slate-900 dark:text-white mt-1.5">{r.customer.name}</p>
                    <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      {r.customer.phone}{r.customer.customerCode ? ` · Conn: ${r.customer.customerCode}` : ""}
                    </p>
                  </div>
                  {r.status === "ISSUED" ? (
                    <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold px-2 py-0.5 rounded text-[10px] shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-semibold px-2 py-0.5 rounded text-[10px] shrink-0">
                      <RefreshCw className="w-3 h-3" /> Replaced
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">Issued: {formatDate(r.issuedAt)}</span>
                  {r.officeTransaction && (
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(r.officeTransaction.amount)} ({r.officeTransaction.paymentMode})
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                <th className="px-4 py-2.5 text-left font-semibold">Serial No.</th>
                <th className="px-4 py-2.5 text-left font-semibold">Customer Name</th>
                <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                <th className="px-4 py-2.5 text-left font-semibold">Issue Date &amp; Time</th>
                <th className="px-4 py-2.5 text-left font-semibold">Transaction Charges</th>
                <th className="px-4 py-2.5 text-left font-semibold">Replacement History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                    <ShieldCheck className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    No regulator records found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                    <td className="px-4 py-2.5">
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded">
                        #{r.regulatorNo}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-400" /> {r.customer.name}
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 font-medium pl-5">
                          {r.customer.phone} {r.customer.customerCode ? `· Conn: ${r.customer.customerCode}` : ""}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.status === "ISSUED" ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold px-2 py-0.5 rounded text-[10px]">
                          <CheckCircle2 className="w-3 h-3" /> Active / In Use
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-semibold px-2 py-0.5 rounded text-[10px]">
                          <RefreshCw className="w-3 h-3" /> Replaced / Returned
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                        {formatDate(r.issuedAt)}
                      </div>
                      <div className="font-mono tabular-nums text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        {new Date(r.issuedAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.officeTransaction ? (
                        <div className="font-mono tabular-nums">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {formatCurrency(r.officeTransaction.amount)}
                          </span>
                          <span className="ml-1.5 text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded font-semibold">
                            {r.officeTransaction.paymentMode}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {r.replaces ? (
                        <div className="text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-2 py-1 rounded">
                          Replaced Faulty #{r.replaces.regulatorNo}
                        </div>
                      ) : r.replacedBy ? (
                        <div className="text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-2 py-1 rounded">
                          Swapped with New #{r.replacedBy.regulatorNo}
                        </div>
                      ) : (
                        <span className="text-slate-400 font-medium text-[11px]">Original First-Time Issue</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
