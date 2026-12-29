"use client";

import { useState, useMemo } from "react";
import { format, parseISO, isSameMonth } from "date-fns";
import {
  BarChart3, Calendar, Download, Eye, Truck, Fuel,
  CheckCircle2, Clock, XCircle, ChevronLeft, ChevronRight,
  Package, FileSpreadsheet
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import type { SerializedDeliveryCountRequest } from "../delivery-count/DeliveryCountClient";

interface MonthlyReportClientProps {
  initialRequests: SerializedDeliveryCountRequest[];
}

export function MonthlyReportClient({ initialRequests }: MonthlyReportClientProps) {
  // Current month/year filter state
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(currentDate.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(currentDate.getMonth()); // 0-indexed

  // Details Modal
  const [selectedRequest, setSelectedRequest] = useState<SerializedDeliveryCountRequest | null>(null);

  // Filter requests for the selected month and year
  const monthlyRequests = useMemo(() => {
    return initialRequests.filter((req) => {
      const d = parseISO(req.date);
      return d.getFullYear() === selectedYear && d.getMonth() === selectedMonth;
    });
  }, [initialRequests, selectedYear, selectedMonth]);

  // Aggregate monthly totals
  const totals = useMemo(() => {
    let totalRequested = 0;
    let totalLoaded = 0;
    let totalFuelLitres = 0;
    let totalFuelAmount = 0;
    let pendingCount = 0;
    let approvedCount = 0;
    let fulfilledCount = 0;
    let rejectedCount = 0;

    monthlyRequests.forEach((req) => {
      totalRequested += req.totalRequested || 0;
      totalLoaded += req.totalLoaded || 0;
      totalFuelLitres += req.fuelLitres || 0;
      totalFuelAmount += req.fuelAmount || 0;

      if (req.status === "PENDING") pendingCount++;
      if (req.status === "APPROVED") approvedCount++;
      if (req.status === "FULFILLED") fulfilledCount++;
      if (req.status === "REJECTED") rejectedCount++;
    });

    return {
      count: monthlyRequests.length,
      totalRequested,
      totalLoaded,
      totalFuelLitres,
      totalFuelAmount,
      pendingCount,
      approvedCount,
      fulfilledCount,
      rejectedCount,
    };
  }, [monthlyRequests]);

  // Navigation handlers
  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const monthLabel = format(new Date(selectedYear, selectedMonth), "MMMM yyyy");
  const monthSlug = format(new Date(selectedYear, selectedMonth), "MMMM_yyyy");

  const handleExportPDF = async () => {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Monthly Delivery Count Report - ${monthLabel}`,
      subtitle: `${totals.count} Load Requests | ${totals.fulfilledCount} Fulfilled`,
      filename: `Monthly_Delivery_Report_${monthSlug}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Requested", value: `${pdfInt(totals.totalRequested)} cyl`, tone: "info" },
        { label: "Total Loaded", value: `${pdfInt(totals.totalLoaded)} cyl`, tone: "positive" },
        { label: "Fuel (Litres)", value: `${totals.totalFuelLitres.toFixed(1)} L`, tone: "neutral" },
        { label: "Fuel Expense", value: pdfCurrency(totals.totalFuelAmount), tone: "warning" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Date", "Requested Products", "Requested", "Loaded", "Status", "Fuel (L)", "Fuel Cost", "Reviewed By", "Fulfilled By"]],
          body: monthlyRequests.map((r) => [
            format(parseISO(r.date), "dd/MM/yyyy"),
            r.items.map((it) => `${it.productName}: ${it.requestedQty}`).join(", "),
            pdfInt(r.totalRequested),
            pdfInt(r.totalLoaded ?? 0),
            r.status,
            r.fuelLitres ? String(r.fuelLitres) : "-",
            r.fuelAmount ? pdfCurrency(r.fuelAmount) : "-",
            r.reviewedBy ?? "-",
            r.fulfilledBy ?? "-",
          ]),
          foot: [[
            "TOTAL",
            `${pdfInt(totals.count)} requests`,
            pdfInt(totals.totalRequested),
            pdfInt(totals.totalLoaded),
            `${totals.fulfilledCount} Fulfilled`,
            totals.totalFuelLitres.toFixed(1),
            pdfCurrency(totals.totalFuelAmount),
            "",
            "",
          ]],
          columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
        },
      ],
    });
  };

  const handleExportExcel = async () => {
    await exportSheetsToExcel(`Monthly_Delivery_Report_${monthSlug}.xlsx`, [
      {
        name: "Monthly Delivery Report",
        title: `Monthly Delivery & Fuel Report - ${monthLabel}`,
        orientation: "landscape",
        kpis: [
          { label: "Requests", value: totals.count, type: "int" },
          { label: "Total Requested", value: totals.totalRequested, type: "int" },
          { label: "Total Loaded", value: totals.totalLoaded, type: "int" },
          { label: "Fuel Expense", value: totals.totalFuelAmount, type: "currency" },
        ],
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Requested Products", key: "products", type: "text", wrap: true, width: 32 },
          { header: "Total Requested", key: "requested", type: "int", sumTotal: true },
          { header: "Status", key: "status", type: "text" },
          { header: "Total Loaded", key: "loaded", type: "int", sumTotal: true },
          { header: "Fuel (L)", key: "fuelLitres", type: "number", sumTotal: true },
          { header: "Fuel Amount", key: "fuelAmount", type: "currency", sumTotal: true },
          { header: "Reviewed By", key: "reviewedBy", type: "text" },
          { header: "Fulfilled By", key: "fulfilledBy", type: "text" },
        ],
        rows: monthlyRequests.map((r) => ({
          date: format(parseISO(r.date), "dd/MM/yyyy"),
          products: r.items.map((it) => `${it.productName}: ${it.requestedQty}`).join(" | "),
          requested: r.totalRequested,
          status: r.status,
          loaded: r.totalLoaded ?? 0,
          fuelLitres: r.fuelLitres ?? 0,
          fuelAmount: r.fuelAmount ?? 0,
          reviewedBy: r.reviewedBy ?? "",
          fulfilledBy: r.fulfilledBy ?? "",
        })),
      },
    ]);
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Month Selector Bar */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg p-3.5 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition border border-slate-200 dark:border-slate-700 cursor-pointer"
            title="Previous Month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md">
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-semibold text-slate-900 dark:text-white">{monthLabel}</span>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition border border-slate-200 dark:border-slate-700 cursor-pointer"
            title="Next Month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <ExportActions
          onExportPDF={handleExportPDF}
          onExportExcel={handleExportExcel}
          disabled={monthlyRequests.length === 0}
        />
      </div>

      {/* Monthly KPI Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-slate-600 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Monthly Load Requests</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-1">{totals.count}</div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">{totals.fulfilledCount} fulfilled</span>
            <span>·</span>
            <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400 font-semibold">{totals.pendingCount} pending</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-blue-600 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Cylinders Requested</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">{totals.totalRequested}</div>
          <span className="text-xs text-slate-400 mt-1.5 block">All submissions combined</span>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-emerald-600 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Cylinders Loaded</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{totals.totalLoaded}</div>
          <span className="text-xs text-slate-400 mt-1.5 block">Physically filled by Godown</span>
        </div>

        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 border-t-violet-600 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Vehicle Fuel</span>
          <div className="font-mono tabular-nums text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">{totals.totalFuelLitres} L</div>
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 mt-1.5 block font-medium">
            Total Cost: ₹{totals.totalFuelAmount.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Monthly Requests Table */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Monthly Delivery Breakdown ({monthLabel})
          </h3>
          <span className="font-mono tabular-nums text-xs font-medium text-slate-500 dark:text-slate-400">
            {monthlyRequests.length} day{monthlyRequests.length !== 1 ? "s" : ""} recorded
          </span>
        </div>

        {monthlyRequests.length === 0 ? (
          <div className="py-16 text-center text-slate-500 dark:text-slate-400">
            <Package className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600 mb-2.5" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No delivery requests for {monthLabel}</p>
            <p className="text-xs text-slate-400 mt-1">Select another month or submit a new request.</p>
          </div>
        ) : (
          <>
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {monthlyRequests.map((req) => (
                <div key={`mob-mreq-${req.id}`} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-white">
                        {format(parseISO(req.date), "dd MMM yyyy")}
                      </p>
                      <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        Req: {req.totalRequested} cyl{req.totalLoaded != null ? ` · Loaded: ${req.totalLoaded} cyl` : ""}
                      </p>
                    </div>
                    {req.status === "PENDING" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        <Clock className="w-3 h-3" /> Pending
                      </span>
                    )}
                    {req.status === "APPROVED" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        <CheckCircle2 className="w-3 h-3" /> Approved
                      </span>
                    )}
                    {req.status === "FULFILLED" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        <Truck className="w-3 h-3" /> Fulfilled
                      </span>
                    )}
                    {req.status === "REJECTED" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                        <XCircle className="w-3 h-3" /> Rejected
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {req.items.map((it, idx) => (
                      <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                        {it.productName}: <strong className="ml-1 font-mono tabular-nums">{it.requestedQty}</strong>
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-100 dark:border-slate-800">
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {req.fuelLitres != null ? `Fuel: ${req.fuelLitres}L${req.fuelAmount ? ` (₹${req.fuelAmount})` : ""}` : req.fulfilledBy ? `Loaded by ${req.fulfilledBy}` : "Awaiting review"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedRequest(req)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Details
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Requested Products</th>
                    <th className="py-2.5 px-4 text-right">Req. Qty</th>
                    <th className="py-2.5 px-4 text-center">Status</th>
                    <th className="py-2.5 px-4 text-right">Loaded Qty</th>
                    <th className="py-2.5 px-4">Vehicle Fuel</th>
                    <th className="py-2.5 px-4">Fulfillment / Review</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                  {monthlyRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {format(parseISO(req.date), "dd MMM yyyy")}
                      </td>

                      <td className="py-2.5 px-4 max-w-xs">
                        <div className="flex flex-wrap gap-1">
                          {req.items.map((it, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                            >
                              {it.productName}: <strong className="ml-1 font-mono tabular-nums">{it.requestedQty}</strong>
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {req.totalRequested} cyl
                      </td>

                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        {req.status === "PENDING" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                        {req.status === "APPROVED" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            <CheckCircle2 className="w-3 h-3" /> Approved
                          </span>
                        )}
                        {req.status === "FULFILLED" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <Truck className="w-3 h-3" /> Fulfilled
                          </span>
                        )}
                        {req.status === "REJECTED" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                            <XCircle className="w-3 h-3" /> Rejected
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        {req.totalLoaded != null ? (
                          <span className="text-emerald-700 dark:text-emerald-400">{req.totalLoaded} cyl</span>
                        ) : (
                          <span className="text-slate-400 font-normal">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {req.fuelLitres != null ? (
                          <div className="flex items-center gap-1">
                            <Fuel className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                            <span>
                              {req.fuelLitres}L {req.fuelAmount ? `(₹${req.fuelAmount})` : ""}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {req.fulfilledBy ? (
                          <div>
                            Loaded by: <strong className="text-slate-800 dark:text-slate-200">{req.fulfilledBy}</strong>
                          </div>
                        ) : req.reviewedBy ? (
                          <div>
                            Approved by: <strong className="text-slate-800 dark:text-slate-200">{req.reviewedBy}</strong>
                          </div>
                        ) : (
                          <span className="text-slate-400">Awaiting review</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedRequest(req)}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition cursor-pointer"
                          title="View Full Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>

                {/* MONTHLY GRAND TOTALS FOOTER ROW */}
                <tfoot>
                  <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-blue-50/60 dark:bg-blue-950/30 font-bold text-slate-900 dark:text-white text-xs">
                    <td className="py-3 px-4 uppercase tracking-wider text-blue-900 dark:text-blue-300">
                      Monthly Total
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 font-medium">
                      {totals.count} Requests ({totals.fulfilledCount} Fulfilled)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700 dark:text-blue-400 text-sm">
                      {totals.totalRequested} cyl
                    </td>
                    <td className="py-3 px-4 text-center text-slate-500">
                      —
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 text-sm">
                      {totals.totalLoaded} cyl
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-purple-700 dark:text-purple-400">
                      {totals.totalFuelLitres} L (₹{totals.totalFuelAmount.toFixed(0)})
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 text-[11px]" colSpan={2}>
                      Aggregated across {monthLabel}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Details Modal */}
      {selectedRequest && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedRequest(null)}
          title="Delivery Load Request Details"
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Delivery Date</span>
                <p className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-white">
                  {format(parseISO(selectedRequest.date), "EEEE, dd MMMM yyyy")}
                </p>
              </div>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                {selectedRequest.status}
              </span>
            </div>

            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Requested Products (<span className="font-mono tabular-nums">{selectedRequest.totalRequested}</span> Total)
              </h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                {selectedRequest.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between items-center px-3 py-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{it.productName}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{it.requestedQty} cyl</span>
                  </div>
                ))}
              </div>
              {selectedRequest.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 bg-slate-50 dark:bg-slate-900/60 p-2 rounded-md border border-slate-200 dark:border-slate-800">
                  <strong>Notes:</strong> {selectedRequest.notes}
                </p>
              )}
            </div>

            {selectedRequest.reviewedBy && (
              <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <span className="font-semibold uppercase text-slate-500 dark:text-slate-400 text-[11px]">Reviewer Information</span>
                <p className="text-slate-700 dark:text-slate-300">
                  Reviewed by: <strong className="text-slate-900 dark:text-white">{selectedRequest.reviewedBy}</strong>
                  {selectedRequest.reviewedAt ? ` on ${format(parseISO(selectedRequest.reviewedAt), "dd MMM yyyy, hh:mm a")}` : ""}
                </p>
                {selectedRequest.reviewNote && (
                  <p className="italic text-slate-600 dark:text-slate-400">Note: {selectedRequest.reviewNote}</p>
                )}
              </div>
            )}

            {selectedRequest.status === "FULFILLED" && (
              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-2 text-xs">
                <div className="flex justify-between items-center font-semibold text-emerald-800 dark:text-emerald-200">
                  <span>Godown Loading Summary</span>
                  <span className="font-mono tabular-nums">{selectedRequest.totalLoaded} cylinders loaded</span>
                </div>

                {selectedRequest.fulfilledItems && (
                  <div className="bg-white dark:bg-[#0F172A] rounded-md border border-emerald-200 dark:border-emerald-800 divide-y divide-emerald-200 dark:divide-slate-800">
                    {selectedRequest.fulfilledItems.map((fit, idx) => (
                      <div key={idx} className="flex justify-between px-2.5 py-1.5 text-slate-800 dark:text-slate-200">
                        <span>{fit.productName}</span>
                        <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{fit.loadedQty} loaded</strong>
                      </div>
                    ))}
                  </div>
                )}

                {selectedRequest.fuelLitres != null && (
                  <p className="text-emerald-900 dark:text-emerald-200">
                    Fuel Loaded: <strong className="font-mono tabular-nums">{selectedRequest.fuelLitres} Litres</strong> ({selectedRequest.fuelType || "Fuel"}) - <span className="font-mono tabular-nums">₹{selectedRequest.fuelAmount || 0}</span>
                  </p>
                )}

                {selectedRequest.fulfilledBy && (
                  <p className="text-emerald-800 dark:text-emerald-300">
                    Loaded by: <strong>{selectedRequest.fulfilledBy}</strong> on{" "}
                    {selectedRequest.fulfilledAt ? format(parseISO(selectedRequest.fulfilledAt), "dd MMM yyyy, hh:mm a") : ""}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedRequest(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
