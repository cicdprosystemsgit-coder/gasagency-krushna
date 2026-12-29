"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  Truck,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Package,
  Layers,
  FileSpreadsheet,
  Save,
  ChevronDown,
  ChevronUp,
  Clock,
  Navigation,
  Sparkles,
  Info,
  Calendar,
  PlusCircle,
  Users,
  Search,
  Phone,
  MapPin,
  AlertCircle,
  IndianRupee,
  CreditCard,
  User,
  Filter,
  Check,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { ExportActions } from "@/components/ui/ExportActions";
import { PageTabs, type PageTabItem } from "@/components/ui/PageTabs";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import {
  saveDailySheet,
  type DailySheetData,
  type DeliveryBoyReconciliation,
  type CustomerPendingItem,
} from "@/app/actions/daily-sheet";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";

interface Props {
  initialData: DailySheetData;
  selectedDate: string;
  userRole?: string;
}

export function DailySheetClient({ initialData, selectedDate, userRole = "ADMIN" }: Props) {
  const router = useRouter();
  const [data, setData] = useState<DailySheetData>(initialData);
  const [activeTab, setActiveTab] = useState<"calculator" | "deliveryBoys" | "customerPending" | "notes">("calculator");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("dailySheet");
  const DS_TABS = ["calculator", "deliveryBoys", "customerPending", "notes"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, DS_TABS);
  const [notes, setNotes] = useState(initialData.notes || "");
  const [isPending, startTransition] = useTransition();

  // Tab 2: Delivery Boy Filter & Search States
  const [driverSearch, setDriverSearch] = useState("");
  const [driverFilter, setDriverFilter] = useState<"ALL" | "SHORTAGE" | "PENDING_CUSTOMERS" | "BALANCED">("ALL");
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null);
  const [viewCustomerMode, setViewCustomerMode] = useState<Record<string, "PENDING" | "ALL">>({});

  // Tab 3: Customer Pending Search
  const [customerSearch, setCustomerSearch] = useState("");

  const { summary, productRows, driverTrips, deliveryBoyReconciliations, allPendingCustomers } = data;

  const handleSaveSheet = () => {
    startTransition(async () => {
      const res = await saveDailySheet({
        date: selectedDate,
        notes,
      });

      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Daily Sheet for ${selectedDate} saved successfully!`);
        setData((prev) => ({
          ...prev,
          status: "SAVED",
          notes,
          savedAt: new Date().toISOString(),
        }));
        router.refresh();
      }
    });
  };

  const handleExportPDF = async () => {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Daily Cylinder & Delivery Reconciliation Sheet",
      subtitle: `Date: ${selectedDate} | Status: ${data.status}`,
      filename: `Daily_Sheet_${selectedDate}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Allocated / Loaded", value: `${pdfInt(summary.totalAllocated)} cyl`, tone: "info" },
        { label: "Delivered", value: `${pdfInt(summary.totalDelivered)} cyl`, tone: "positive" },
        { label: "Empty Returned", value: `${pdfInt(summary.totalEmptyReturned)} cyl`, tone: "neutral" },
        { label: "Customer Pending", value: `${pdfInt(summary.totalCustomerPending)} cyl`, tone: "warning" },
        { label: "Boy Shortage", value: `${pdfInt(summary.totalBoyShortage)} cyl`, tone: summary.totalBoyShortage > 0 ? "negative" : "positive" },
      ],
      sections: [
        {
          kind: "table",
          heading: "1. Product-Wise Cylinder Reconciliation",
          head: [["Product", "Allocated", "Delivered", "Empty Return", "Full Return", "Total Accounted", "Short / Diff", "Status"]],
          body: productRows.map((r) => [
            r.productName,
            pdfInt(r.allocatedQty),
            pdfInt(r.deliveredQty),
            pdfInt(r.emptyReturnQty),
            pdfInt(r.fullReturnQty),
            pdfInt(r.totalAccountedQty),
            pdfInt(r.shortQty),
            r.status,
          ]),
          foot: [[
            "TOTAL",
            pdfInt(summary.totalAllocated),
            pdfInt(summary.totalDelivered),
            pdfInt(summary.totalEmptyReturned),
            pdfInt(summary.totalFullReturned),
            pdfInt(summary.totalAccounted),
            pdfInt(summary.totalShort),
            "",
          ]],
          columnStyles: {
            1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" },
            4: { halign: "right" }, 5: { halign: "right", fontStyle: "bold" }, 6: { halign: "right" },
          },
        },
        ...(deliveryBoyReconciliations.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "2. Delivery Boy Stock & Cash Summary",
                head: [["Delivery Boy", "Vehicle", "Loaded", "Deliv.", "Empty Ret.", "Full Ret.", "Cust. Pend.", "Boy Short", "Cash Coll.", "Credit / Udhari"]],
                body: deliveryBoyReconciliations.map((db) => [
                  db.deliveryBoyName,
                  db.vehicleNo || "-",
                  pdfInt(db.totalLoaded),
                  pdfInt(db.totalDelivered),
                  pdfInt(db.totalEmptyReturned),
                  pdfInt(db.totalFullReturned),
                  pdfInt(db.totalCustomerPending),
                  pdfInt(db.totalShort),
                  pdfCurrency(db.totalCashCollected),
                  pdfCurrency(db.totalCreditAmount),
                ]),
                foot: [[
                  "TOTAL",
                  "",
                  pdfInt(deliveryBoyReconciliations.reduce((s, d) => s + d.totalLoaded, 0)),
                  pdfInt(deliveryBoyReconciliations.reduce((s, d) => s + d.totalDelivered, 0)),
                  pdfInt(deliveryBoyReconciliations.reduce((s, d) => s + d.totalEmptyReturned, 0)),
                  pdfInt(deliveryBoyReconciliations.reduce((s, d) => s + d.totalFullReturned, 0)),
                  pdfInt(deliveryBoyReconciliations.reduce((s, d) => s + d.totalCustomerPending, 0)),
                  pdfInt(deliveryBoyReconciliations.reduce((s, d) => s + d.totalShort, 0)),
                  pdfCurrency(deliveryBoyReconciliations.reduce((s, d) => s + d.totalCashCollected, 0)),
                  pdfCurrency(deliveryBoyReconciliations.reduce((s, d) => s + d.totalCreditAmount, 0)),
                ]],
                columnStyles: {
                  2: { halign: "right" as const }, 3: { halign: "right" as const }, 4: { halign: "right" as const },
                  5: { halign: "right" as const }, 6: { halign: "right" as const }, 7: { halign: "right" as const },
                  8: { halign: "right" as const, fontStyle: "bold" as const }, 9: { halign: "right" as const },
                },
              },
            ]
          : []),
        ...(allPendingCustomers.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "3. Customer Pending Empty Cylinders",
                head: [["Customer", "Phone", "Product", "Delivered", "Returned", "Pending Empty", "Payment Mode", "Cash", "Credit"]],
                body: allPendingCustomers.slice(0, 80).map((c) => [
                  c.customerName,
                  c.phone || "-",
                  c.productName,
                  pdfInt(c.deliveredQty),
                  pdfInt(c.returnedQty),
                  pdfInt(c.pendingEmptyQty),
                  c.paymentMode,
                  pdfCurrency(c.cashCollected),
                  pdfCurrency(c.creditAmount),
                ]),
                columnStyles: {
                  3: { halign: "right" as const }, 4: { halign: "right" as const }, 5: { halign: "right" as const, fontStyle: "bold" as const },
                  7: { halign: "right" as const }, 8: { halign: "right" as const },
                },
              },
            ]
          : []),
        ...(notes ? [{ kind: "note" as const, text: `Audit Notes: ${notes}`, tone: "info" as const }] : []),
      ],
      signatures: ["Godown Keeper", "Cashier / Staff", "Manager / Admin"],
    });
  };

  const handleExportExcel = async () => {
    await exportSheetsToExcel(`Daily_Sheet_${selectedDate}.xlsx`, [
      {
        name: "Cylinder Reconciliation",
        title: `Daily Cylinder Calculator (${selectedDate})`,
        subtitle: `Status: ${data.status}`,
        orientation: "landscape",
        kpis: [
          { label: "Total Allocated", value: summary.totalAllocated, type: "int" },
          { label: "Total Delivered", value: summary.totalDelivered, type: "int" },
          { label: "Empty Returned", value: summary.totalEmptyReturned, type: "int" },
          { label: "Customer Pending", value: summary.totalCustomerPending, type: "int" },
          { label: "Boy Shortage", value: summary.totalBoyShortage, type: "int" },
        ],
        columns: [
          { header: "Product", key: "productName", type: "text", width: 24 },
          { header: "Allocated", key: "allocatedQty", type: "int", sumTotal: true },
          { header: "Delivered", key: "deliveredQty", type: "int", sumTotal: true },
          { header: "Empty Return", key: "emptyReturnQty", type: "int", sumTotal: true },
          { header: "Full Return", key: "fullReturnQty", type: "int", sumTotal: true },
          { header: "Total Accounted", key: "totalAccountedQty", type: "int", sumTotal: true },
          { header: "Short / Diff", key: "shortQty", type: "int", sumTotal: true },
          { header: "Status", key: "status", type: "text" },
        ],
        rows: productRows.map((r) => ({ ...r })),
      },
      {
        name: "Delivery Boys",
        title: `Delivery Boy Stock & Cash (${selectedDate})`,
        orientation: "landscape",
        columns: [
          { header: "Delivery Boy", key: "deliveryBoyName", type: "text", width: 22 },
          { header: "Vehicle No", key: "vehicleNo", type: "text" },
          { header: "Trip Status", key: "tripStatus", type: "text" },
          { header: "Loaded", key: "totalLoaded", type: "int", sumTotal: true },
          { header: "Delivered", key: "totalDelivered", type: "int", sumTotal: true },
          { header: "Empty Return", key: "totalEmptyReturned", type: "int", sumTotal: true },
          { header: "Full Return", key: "totalFullReturned", type: "int", sumTotal: true },
          { header: "Customer Pending", key: "totalCustomerPending", type: "int", sumTotal: true },
          { header: "Boy Short", key: "totalShort", type: "int", sumTotal: true },
          { header: "Cash Collected", key: "totalCashCollected", type: "currency", sumTotal: true },
          { header: "Credit / Udhari", key: "totalCreditAmount", type: "currency", sumTotal: true },
        ],
        rows: deliveryBoyReconciliations.map((db) => ({
          deliveryBoyName: db.deliveryBoyName,
          vehicleNo: db.vehicleNo,
          tripStatus: db.tripStatus,
          totalLoaded: db.totalLoaded,
          totalDelivered: db.totalDelivered,
          totalEmptyReturned: db.totalEmptyReturned,
          totalFullReturned: db.totalFullReturned,
          totalCustomerPending: db.totalCustomerPending,
          totalShort: db.totalShort,
          totalCashCollected: db.totalCashCollected,
          totalCreditAmount: db.totalCreditAmount,
        })),
      },
      {
        name: "Customer Pending",
        title: `Customer Pending Empties (${selectedDate})`,
        orientation: "landscape",
        columns: [
          { header: "Customer", key: "customerName", type: "text", width: 24 },
          { header: "Code", key: "customerCode", type: "text" },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Product", key: "productName", type: "text" },
          { header: "Delivered", key: "deliveredQty", type: "int", sumTotal: true },
          { header: "Returned", key: "returnedQty", type: "int", sumTotal: true },
          { header: "Pending Empty", key: "pendingEmptyQty", type: "int", sumTotal: true },
          { header: "Payment Mode", key: "paymentMode", type: "text" },
          { header: "Cash", key: "cashCollected", type: "currency", sumTotal: true },
          { header: "Credit", key: "creditAmount", type: "currency", sumTotal: true },
        ],
        rows: allPendingCustomers.map((c) => ({ ...c, customerCode: c.customerCode ?? "" })),
      },
    ]);
  };

  // Filtered delivery boys for Tab 2
  const filteredDeliveryBoys = useMemo(() => {
    return (deliveryBoyReconciliations || []).filter((db) => {
      const matchesSearch =
        db.deliveryBoyName.toLowerCase().includes(driverSearch.toLowerCase()) ||
        db.vehicleNo.toLowerCase().includes(driverSearch.toLowerCase()) ||
        db.vehicleName.toLowerCase().includes(driverSearch.toLowerCase());

      if (!matchesSearch) return false;

      if (driverFilter === "SHORTAGE") return db.totalShort > 0;
      if (driverFilter === "PENDING_CUSTOMERS") return db.totalCustomerPending > 0;
      if (driverFilter === "BALANCED") return db.totalShort === 0 && db.totalCustomerPending === 0;
      return true;
    });
  }, [deliveryBoyReconciliations, driverSearch, driverFilter]);

  // Filtered customers for Tab 3
  const filteredCustomers = useMemo(() => {
    return (allPendingCustomers || []).filter((c) => {
      return (
        c.customerName.toLowerCase().includes(customerSearch.toLowerCase()) ||
        (c.customerCode && c.customerCode.toLowerCase().includes(customerSearch.toLowerCase())) ||
        c.phone.includes(customerSearch) ||
        c.productName.toLowerCase().includes(customerSearch.toLowerCase())
      );
    });
  }, [allPendingCustomers, customerSearch]);

  const dailySheetTabs: PageTabItem<"calculator" | "deliveryBoys" | "customerPending" | "notes">[] = [
    ...(isTabAllowed("calculator")
      ? [{
          id: "calculator" as const,
          label: "1. Cylinder Calculator",
          icon: <Calculator className="w-4 h-4" />,
          activeClassName: "text-blue-600 dark:text-blue-400",
        }]
      : []),
    ...(isTabAllowed("deliveryBoys")
      ? [{
          id: "deliveryBoys" as const,
          label: "2. Delivery Boy Records",
          icon: <Truck className="w-4 h-4" />,
          activeClassName: "text-emerald-600 dark:text-emerald-400",
          badge: (
            <>
              {deliveryBoyReconciliations && deliveryBoyReconciliations.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  {deliveryBoyReconciliations.length}
                </span>
              )}
              {summary.totalBoyShortage > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 animate-pulse">
                  {summary.totalBoyShortage} Short
                </span>
              )}
            </>
          ),
        }]
      : []),
    ...(isTabAllowed("customerPending")
      ? [{
          id: "customerPending" as const,
          label: "3. Customer Pending",
          icon: <Users className="w-4 h-4" />,
          activeClassName: "text-amber-600 dark:text-amber-400",
          badge:
            allPendingCustomers && allPendingCustomers.length > 0 ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                {allPendingCustomers.length}
              </span>
            ) : undefined,
        }]
      : []),
    ...(isTabAllowed("notes")
      ? [{
          id: "notes" as const,
          label: "4. Closing & Notes",
          icon: <FileSpreadsheet className="w-4 h-4" />,
          activeClassName: "text-purple-600 dark:text-purple-400",
        }]
      : []),
  ];

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* ── TOP ACTION & MULTI-TAB NAVIGATION BAR ───────────────────────────── */}
      <div className="rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 px-4 py-3.5 space-y-3">
        {/* Row 1: Date Navigator & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Date:
            </span>
            <DateNavigationHeader selectedDate={selectedDate} />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <ExportActions
              onExportPDF={handleExportPDF}
              onExportExcel={handleExportExcel}
              size="md"
            />

            <button
              onClick={handleSaveSheet}
              disabled={isPending}
              type="button"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isPending ? "Saving..." : "Save Sheet"}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Single-Row Segmented Tabs */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
          <PageTabs
            tabs={dailySheetTabs}
            activeTab={effectiveTab as "calculator" | "deliveryBoys" | "customerPending" | "notes"}
            onChange={(id) => setActiveTab(id)}
            rightSlot={
              <div
                title="Modular architecture: New customer tabs can be added here"
                className="hidden xl:inline-flex items-center gap-1 px-2.5 h-8 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700"
              >
                <PlusCircle className="w-3 h-3" />
                <span>Custom Tab</span>
              </div>
            }
          />
        </div>
      </div>

      {/* ── HIGH-LEVEL METRICS STRIP ─────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <ErpMiniStatTile
          label="Allocated"
          value={summary.totalAllocated}
          subtext="Loaded on vehicles"
          icon={<Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Delivered"
          value={summary.totalDelivered}
          subtext="Given to customers"
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Empty Return"
          value={summary.totalEmptyReturned}
          subtext="Empties at godown"
          icon={<RotateCcw className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
          accentColor="#7C3AED"
        />
        <ErpMiniStatTile
          label="Full Return"
          value={summary.totalFullReturned}
          subtext="Unsold full cylinders"
          icon={<Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor="#D97706"
        />
        <ErpMiniStatTile
          label="Customer Pending"
          value={summary.totalCustomerPending || 0}
          subtext="Awaiting empty return"
          icon={<Users className="w-4 h-4 text-orange-600 dark:text-orange-400" />}
          accentColor="#EA580C"
        />
        <ErpMiniStatTile
          label="Shortage / Balance"
          value={
            summary.totalShort > 0
              ? `-${summary.totalShort} Short`
              : summary.totalShort < 0
                ? `+${Math.abs(summary.totalShort)} Excess`
                : "0 Balanced"
          }
          subtext={summary.totalShort > 0 ? "Pending with boys" : "Math fully matched"}
          icon={
            summary.totalShort > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            )
          }
          accentColor={summary.totalShort > 0 ? "#E11D48" : summary.totalShort < 0 ? "#7C3AED" : "#10B981"}
        />
      </div>

      {noTabsPermitted && <NoTabsPermittedBanner pageName="Daily Sheet" />}
      {/* ── TAB 1: MASTER 5-COLUMN PRODUCT CALCULATOR ────────────────────────── */}
      {effectiveTab === "calculator" && (
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Master Cylinder Delivery &amp; Empty Return Calculator</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Formula: <code className="bg-slate-200/80 dark:bg-slate-800 px-1.5 py-0.5 rounded font-mono text-[11px]">Total = Empty Return + Full Return</code> and <code className="bg-slate-200/80 dark:bg-slate-800 px-1.5 py-0.5 rounded font-mono text-[11px]">Short = Allocated - Total</code>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded text-xs font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 tabular-nums">
                  {selectedDate}
                </span>
                <span
                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                    summary.totalShort === 0
                      ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800"
                      : "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800"
                  }`}
                >
                  {summary.totalShort === 0 ? "✓ Sheet Balanced" : `${summary.totalShort} Cylinder Short`}
                </span>
              </div>
            </div>

            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {productRows.length === 0 ? (
                <div className="py-12 px-4 text-center text-slate-500 dark:text-slate-400 text-xs">
                  <Package className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="font-semibold text-slate-700 dark:text-slate-200">No cylinders allocated for this date</p>
                </div>
              ) : productRows.map((row) => (
                <div key={`mob-ds-${row.productId}`} className={`p-3.5 space-y-2 text-xs ${row.shortQty > 0 ? "bg-rose-50/40 dark:bg-rose-950/20" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{row.productName}</p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        Allocated: <strong className="text-blue-600 dark:text-blue-400">{row.allocatedQty}</strong>
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border tabular-nums ${
                        row.shortQty > 0
                          ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                          : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                      }`}
                    >
                      {row.shortQty > 0 ? `Short: ${row.shortQty}` : "Balanced"}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center font-mono tabular-nums">
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Del</p><p className="font-semibold text-slate-900 dark:text-white">{row.deliveredQty}</p></div>
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Empty</p><p className="font-semibold text-slate-900 dark:text-white">{row.emptyReturnQty}</p></div>
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Full Ret</p><p className="font-semibold text-slate-900 dark:text-white">{row.fullReturnQty}</p></div>
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Accounted</p><p className="font-semibold text-violet-600 dark:text-violet-400">{row.totalAccountedQty}</p></div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Cylinder Product</th>
                    <th className="py-2.5 px-4 text-center bg-blue-50/50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-x border-slate-200 dark:border-slate-800">
                      Allocated (Loaded)
                    </th>
                    <th className="py-2.5 px-4 text-center">1. Delivered</th>
                    <th className="py-2.5 px-4 text-center">2. Empty Return</th>
                    <th className="py-2.5 px-4 text-center">3. Full Return</th>
                    <th className="py-2.5 px-4 text-center bg-violet-50/50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border-x border-slate-200 dark:border-slate-800">
                      4. Total (Accounted)
                    </th>
                    <th className="py-2.5 px-4 text-center">5. Short (Difference)</th>
                    <th className="py-2.5 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {productRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500 dark:text-slate-400">
                        <Package className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                        <p className="font-semibold text-slate-700 dark:text-slate-200">No cylinders allocated for this date</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Assign cylinders to delivery vehicles in Godown &amp; Fleet to calculate daily sheets.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    productRows.map((row) => (
                      <tr
                        key={row.productId}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                          row.shortQty > 0 ? "bg-rose-50/30 dark:bg-rose-950/20" : ""
                        }`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{row.productName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.isCylinder ? "LPG Cylinder" : "General Product"}
                          </p>
                        </td>

                        {/* Allocated */}
                        <td className="py-3 px-4 text-center font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/20 border-x border-slate-200 dark:border-slate-800 text-[13px] tabular-nums">
                          {row.allocatedQty}
                        </td>

                        {/* Col 1: Delivered */}
                        <td className="py-3 px-4 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 text-[13px] tabular-nums">
                          {row.deliveredQty}
                        </td>

                        {/* Col 2: Empty Return */}
                        <td className="py-3 px-4 text-center font-mono font-semibold text-violet-600 dark:text-violet-400 text-[13px] tabular-nums">
                          {row.emptyReturnQty}
                        </td>

                        {/* Col 3: Full Return */}
                        <td className="py-3 px-4 text-center font-mono font-semibold text-amber-600 dark:text-amber-400 text-[13px] tabular-nums">
                          {row.fullReturnQty}
                        </td>

                        {/* Col 4: Total Accounted */}
                        <td className="py-3 px-4 text-center font-mono font-bold text-violet-700 dark:text-violet-300 bg-violet-50/30 dark:bg-violet-950/20 border-x border-slate-200 dark:border-slate-800 text-[13px] tabular-nums">
                          {row.totalAccountedQty}
                        </td>

                        {/* Col 5: Short */}
                        <td className="py-3 px-4 text-center font-mono font-semibold text-xs tabular-nums">
                          {row.shortQty > 0 ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded font-semibold">
                              -{row.shortQty} Short
                            </span>
                          ) : row.shortQty < 0 ? (
                            <span className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 px-2 py-0.5 rounded font-semibold">
                              +{Math.abs(row.shortQty)} Excess
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded font-semibold">
                              0 Balanced
                            </span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-3 px-4 text-center">
                          {row.status === "BALANCED" ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              Matched
                            </span>
                          ) : row.status === "SHORT" ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800">
                              Missing Addition
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800">
                              Surplus Return
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>

                {/* Table Footer Totals */}
                {productRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-slate-900/80 font-semibold border-t border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white">
                      <td className="py-3 px-4">Total Sum</td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-blue-600 dark:text-blue-400 border-x border-slate-200 dark:border-slate-800 text-sm tabular-nums">
                        {summary.totalAllocated}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                        {summary.totalDelivered}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-violet-600 dark:text-violet-400 text-sm tabular-nums">
                        {summary.totalEmptyReturned}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-amber-600 dark:text-amber-400 text-sm tabular-nums">
                        {summary.totalFullReturned}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-violet-700 dark:text-violet-300 border-x border-slate-200 dark:border-slate-800 text-sm tabular-nums">
                        {summary.totalAccounted}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-sm tabular-nums">
                        {summary.totalShort > 0 ? (
                          <span className="text-rose-600 dark:text-rose-400">-{summary.totalShort} Short</span>
                        ) : summary.totalShort < 0 ? (
                          <span className="text-violet-600 dark:text-violet-400">+{Math.abs(summary.totalShort)} Excess</span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">0 Balanced</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 font-medium">100% Calculated</span>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: DELIVERY BOY & VEHICLE RECONCILIATION (SHEET 2) ─────────────── */}
      {effectiveTab === "deliveryBoys" && (
        <div className="space-y-4">
          {/* Controls Bar: Search & Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={driverSearch}
                onChange={(e) => setDriverSearch(e.target.value)}
                placeholder="Search delivery boy name, vehicle number..."
                className="w-full pl-9 pr-4 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
              {driverSearch && (
                <button
                  type="button"
                  onClick={() => setDriverSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex-wrap">
              <button
                type="button"
                onClick={() => setDriverFilter("ALL")}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  driverFilter === "ALL"
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                All ({deliveryBoyReconciliations.length})
              </button>
              <button
                type="button"
                onClick={() => setDriverFilter("SHORTAGE")}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                  driverFilter === "SHORTAGE"
                    ? "bg-rose-600 text-white"
                    : "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                }`}
              >
                <span>Shortage / Pending</span>
              </button>
              <button
                type="button"
                onClick={() => setDriverFilter("PENDING_CUSTOMERS")}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  driverFilter === "PENDING_CUSTOMERS"
                    ? "bg-amber-600 text-white"
                    : "text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                }`}
              >
                Pending Customers ({summary.totalCustomerPending || 0})
              </button>
              <button
                type="button"
                onClick={() => setDriverFilter("BALANCED")}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  driverFilter === "BALANCED"
                    ? "bg-emerald-600 text-white"
                    : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                }`}
              >
                Balanced
              </button>
            </div>
          </div>

          {/* Real-time sync banner */}
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/80 text-xs text-blue-900 dark:text-blue-200">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-medium">
                Live Synchronization: Connected directly to Godown Vehicle Departure/Return &amp; Delivery Boy Mobile Submissions.
              </span>
            </div>
            <span className="text-[11px] font-mono text-blue-700 dark:text-blue-300">Auto-updating</span>
          </div>

          {/* List of Delivery Boy Reconciliation Cards */}
          {filteredDeliveryBoys.length === 0 ? (
            <div className="p-12 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A]">
              <Truck className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <h4 className="font-semibold text-slate-900 dark:text-white text-sm">
                No delivery boy records found
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                No delivery boy activity matches the selected filter for {selectedDate}. Assign vehicles in Godown or record deliveries in the Delivery Boy portal.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredDeliveryBoys.map((boy) => {
                const isExpanded = expandedDriverId === boy.deliveryBoyId;
                const isShort = boy.totalShort > 0;
                const isExcess = boy.totalShort < 0;
                const isBalanced = boy.totalShort === 0;
                const customerMode = viewCustomerMode[boy.deliveryBoyId] || "PENDING";
                const shownCustomers =
                  customerMode === "PENDING" ? boy.pendingCustomers : boy.customerDeliveries;

                return (
                  <div
                    key={boy.deliveryBoyId}
                    className={`rounded-lg border transition-colors bg-white dark:bg-[#0F172A] overflow-hidden ${
                      isShort
                        ? "border-rose-300 dark:border-rose-800"
                        : "border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    {/* Card Header Bar */}
                    <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                      {/* Driver & Vehicle Identity */}
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 border ${
                            isShort
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800"
                              : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800"
                          }`}
                        >
                          <User className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                              {boy.deliveryBoyName}
                            </h4>
                            <span className="font-mono font-semibold text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                              {boy.vehicleNo}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              ({boy.vehicleName} · {boy.vehicleType})
                            </span>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                                boy.tripStatus === "RETURNED"
                                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                                  : boy.tripStatus === "PARTIAL_RETURN"
                                  ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                                  : boy.tripStatus === "LOADED" || boy.tripStatus === "OUT_FOR_DELIVERY"
                                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              {boy.tripStatus}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400 flex-wrap font-mono tabular-nums">
                            {boy.deliveryBoyPhone && (
                              <a
                                href={`tel:${boy.deliveryBoyPhone}`}
                                className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{boy.deliveryBoyPhone}</span>
                              </a>
                            )}
                            {boy.departureTime && (
                              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                                <Clock className="w-3 h-3 text-slate-400" />
                                <span>
                                  Out: {new Date(boy.departureTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </span>
                            )}
                            {boy.returnTime && (
                              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                                <RotateCcw className="w-3 h-3 text-slate-400" />
                                <span>
                                  In: {new Date(boy.returnTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Header Quick Status Badges & Toggle */}
                      <div className="flex items-center gap-2.5 self-stretch lg:self-auto justify-between lg:justify-end border-t lg:border-t-0 pt-3 lg:pt-0 border-slate-200 dark:border-slate-800 flex-wrap">
                        {/* Shortage Flag */}
                        {isShort ? (
                          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800">
                            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            <div className="text-left">
                              <p className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                Short / Pending Cylinder
                              </p>
                              <p className="text-xs font-mono font-bold tabular-nums">
                                {boy.totalShort} Cylinder{boy.totalShort !== 1 ? "s" : ""} Added to Boy Pending
                              </p>
                            </div>
                          </div>
                        ) : isExcess ? (
                          <div className="px-3 py-1.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-800 dark:text-violet-200 border border-violet-200 dark:border-violet-800 text-left">
                            <p className="text-[10px] font-semibold text-violet-700 dark:text-violet-300">Surplus Return</p>
                            <p className="text-xs font-mono font-bold tabular-nums">+{Math.abs(boy.totalShort)} Cylinders Excess</p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <div className="text-left">
                              <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">Reconciliation</p>
                              <p className="text-xs font-mono font-bold tabular-nums">100% Balanced (0 Short)</p>
                            </div>
                          </div>
                        )}

                        {/* Customer Pending Badge */}
                        {boy.totalCustomerPending > 0 && (
                          <div className="px-2.5 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-left">
                            <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">Pending Customers</p>
                            <p className="text-xs font-mono font-bold tabular-nums">{boy.totalCustomerPending} Empties Due</p>
                          </div>
                        )}

                        {/* Expand Button */}
                        <button
                          type="button"
                          onClick={() => setExpandedDriverId(isExpanded ? null : boy.deliveryBoyId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <span>{isExpanded ? "Collapse Details" : "View Breakdown"}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Quick Metric Ribbon */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y sm:divide-y-0 divide-slate-200 dark:divide-slate-800 bg-slate-50/40 dark:bg-slate-900/40 text-center text-xs">
                      <div className="p-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">1. Assigned (Loaded)</p>
                        <p className="text-base font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">{boy.totalLoaded}</p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">2. Delivered</p>
                        <p className="text-base font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">{boy.totalDelivered}</p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">3. Full Return</p>
                        <p className="text-base font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">{boy.totalFullReturned}</p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">4. Empty Return</p>
                        <p className="text-base font-mono font-bold text-violet-600 dark:text-violet-400 tabular-nums mt-0.5">{boy.totalEmptyReturned}</p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">5. Pending Customer</p>
                        <p className="text-base font-mono font-bold text-orange-600 dark:text-orange-400 tabular-nums mt-0.5">{boy.totalCustomerPending}</p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">6. Delivery Boy Short</p>
                        <p
                          className={`text-base font-mono font-bold tabular-nums mt-0.5 ${
                            isShort
                              ? "text-rose-600 dark:text-rose-400"
                              : isBalanced
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-violet-600 dark:text-violet-400"
                          }`}
                        >
                          {isShort ? `-${boy.totalShort}` : isBalanced ? "0" : `+${Math.abs(boy.totalShort)}`}
                        </p>
                      </div>
                    </div>

                    {/* Cash & Credit Collection Ribbon */}
                    <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 flex-wrap gap-2">
                      <div className="flex items-center gap-4 font-mono tabular-nums">
                        <span className="flex items-center gap-1 font-medium">
                          <IndianRupee className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="font-sans">Cash Collected:</span>
                          <strong className="text-emerald-600 dark:text-emerald-400">₹{boy.totalCashCollected.toLocaleString()}</strong>
                        </span>
                        {boy.totalCreditAmount > 0 && (
                          <span className="flex items-center gap-1 font-medium">
                            <CreditCard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            <span className="font-sans">Credit (Udhari):</span>
                            <strong className="text-amber-600 dark:text-amber-400">₹{boy.totalCreditAmount.toLocaleString()}</strong>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {boy.customerDeliveries.length} customer deliveries recorded today
                      </span>
                    </div>

                    {/* Expandable Breakdown Sections */}
                    {isExpanded && (
                      <div className="p-4 space-y-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                        {/* ── Section A: Assigned Products & Quantities Matrix ── */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <h5 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              <span>Product-wise Allocation &amp; Return Calculator — {boy.deliveryBoyName}</span>
                            </h5>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Matched = (Full Return + Empty Return + Customer Pending)
                            </span>
                          </div>

                          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  <th className="py-2.5 px-3.5">Product Type</th>
                                  <th className="py-2.5 px-3 text-center bg-blue-50/50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-x border-slate-200 dark:border-slate-800">
                                    Assigned (Loaded)
                                  </th>
                                  <th className="py-2.5 px-3 text-center">Delivered</th>
                                  <th className="py-2.5 px-3 text-center">Full Return (Unsold)</th>
                                  <th className="py-2.5 px-3 text-center">Empty Return</th>
                                  <th className="py-2.5 px-3 text-center bg-amber-50/50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-x border-slate-200 dark:border-slate-800">
                                    Customer Pending
                                  </th>
                                  <th className="py-2.5 px-3 text-center bg-violet-50/50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border-r border-slate-200 dark:border-slate-800">
                                    Total Accounted
                                  </th>
                                  <th className="py-2.5 px-3 text-center">Shortage (Boy Pending)</th>
                                  <th className="py-2.5 px-3 text-center">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {boy.products.length === 0 ? (
                                  <tr>
                                    <td colSpan={9} className="py-6 text-center text-slate-500 dark:text-slate-400">
                                      No products assigned or recorded for this driver today.
                                    </td>
                                  </tr>
                                ) : (
                                  boy.products.map((p) => (
                                    <tr
                                      key={p.productId}
                                      className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/40 ${
                                        p.shortQty > 0 ? "bg-rose-50/30 dark:bg-rose-950/20" : ""
                                      }`}
                                    >
                                      <td className="py-2.5 px-3.5 font-semibold text-slate-900 dark:text-white">
                                        {p.productName}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/20 border-x border-slate-200 dark:border-slate-800 tabular-nums">
                                        {p.loadedQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                        {p.deliveredQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                        {p.fullReturnQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                                        {p.emptyReturnQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-orange-600 dark:text-orange-400 bg-amber-50/30 dark:bg-amber-950/20 border-x border-slate-200 dark:border-slate-800 tabular-nums">
                                        {p.customerPendingQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-bold text-violet-700 dark:text-violet-300 bg-violet-50/30 dark:bg-violet-950/20 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                                        {p.totalAccountedQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold tabular-nums">
                                        {p.shortQty > 0 ? (
                                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded text-[11px]">
                                            -{p.shortQty} Short (Added)
                                          </span>
                                        ) : p.shortQty < 0 ? (
                                          <span className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 px-2 py-0.5 rounded text-[11px]">
                                            +{Math.abs(p.shortQty)} Excess
                                          </span>
                                        ) : (
                                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">✓ Matched</span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 text-center">
                                        {p.status === "BALANCED" ? (
                                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                            Balanced
                                          </span>
                                        ) : p.status === "SHORT" ? (
                                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800">
                                            Pending with Boy
                                          </span>
                                        ) : (
                                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800">
                                            Surplus
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* ── Section B: Real-Time Customer Pending Empty Cylinders ── */}
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                            <div>
                              <h5 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>Customer Deliveries &amp; Pending Cylinders — {boy.deliveryBoyName}</span>
                              </h5>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Real-time customer records where empty cylinder was not collected during delivery
                              </p>
                            </div>

                            {/* Toggle: Pending vs All Deliveries */}
                            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  setViewCustomerMode((prev) => ({ ...prev, [boy.deliveryBoyId]: "PENDING" }))
                                }
                                className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                                  customerMode === "PENDING"
                                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                Pending Empties ({boy.pendingCustomers.length})
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setViewCustomerMode((prev) => ({ ...prev, [boy.deliveryBoyId]: "ALL" }))
                                }
                                className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                                  customerMode === "ALL"
                                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                All Deliveries ({boy.customerDeliveries.length})
                              </button>
                            </div>
                          </div>

                          {/* Customer Deliveries Table */}
                          {shownCustomers.length === 0 ? (
                            <div className="p-6 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A]">
                              {customerMode === "PENDING" ? (
                                <div className="space-y-1">
                                  <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-500" />
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                    No pending cylinders with customers
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Every customer delivered by {boy.deliveryBoyName} today returned their empty cylinder.
                                  </p>
                                </div>
                              ) : (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  No customer deliveries recorded for this driver yet.
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    <th className="py-2.5 px-3">Customer Name</th>
                                    <th className="py-2.5 px-3">Contact &amp; Address</th>
                                    <th className="py-2.5 px-3">Product</th>
                                    <th className="py-2.5 px-3 text-center">Delivered Full</th>
                                    <th className="py-2.5 px-3 text-center">Empty Given</th>
                                    <th className="py-2.5 px-3 text-center bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-semibold border-x border-slate-200 dark:border-slate-800">
                                      Pending Empty
                                    </th>
                                    <th className="py-2.5 px-3">Payment</th>
                                    <th className="py-2.5 px-3">Time &amp; Notes</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                  {shownCustomers.map((c) => (
                                    <tr
                                      key={c.id}
                                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                                        c.pendingEmptyQty > 0 ? "bg-amber-50/20 dark:bg-amber-950/10" : ""
                                      }`}
                                    >
                                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                                        <p>{c.customerName}</p>
                                        {c.customerCode && (
                                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{c.customerCode}</p>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                        {c.phone && c.phone !== "-" ? (
                                          <a
                                            href={`tel:${c.phone}`}
                                            className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-mono font-medium"
                                          >
                                            <Phone className="w-3 h-3" />
                                            <span>{c.phone}</span>
                                          </a>
                                        ) : (
                                          <span className="text-slate-400">—</span>
                                        )}
                                        {c.address && (
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[150px]">
                                            {c.address}
                                          </p>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">{c.productName}</td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                        {c.deliveredQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                                        {c.returnedQty}
                                      </td>
                                      <td className="py-2.5 px-3 text-center bg-amber-50/30 dark:bg-amber-950/20 border-x border-slate-200 dark:border-slate-800">
                                        {c.pendingEmptyQty > 0 ? (
                                          <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded font-mono font-semibold text-[11px] tabular-nums">
                                            <AlertCircle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                            <span>{c.pendingEmptyQty} Empty Due</span>
                                          </span>
                                        ) : (
                                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">✓ Received</span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 font-mono tabular-nums">
                                        <span className="font-sans font-semibold text-slate-900 dark:text-white">
                                          {c.paymentMode} {c.cashCollected > 0 && `₹${c.cashCollected}`}
                                        </span>
                                        {c.creditAmount > 0 && (
                                          <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                            Credit: ₹{c.creditAmount}
                                          </p>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                                        <p className="text-[11px] font-mono tabular-nums">{c.time}</p>
                                        {c.notes && (
                                          <p className="text-[11px] text-slate-600 dark:text-slate-300 italic truncate max-w-[140px]">
                                            {c.notes}
                                          </p>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: CUSTOMER PENDING EMPTIES MASTER REGISTER ──────────────────── */}
      {effectiveTab === "customerPending" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Master Customer Pending Cylinders Register</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Agency list of customers who received gas cylinders today without returning empties
                </p>
              </div>

              {/* Search */}
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customer name, code, phone..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            {/* Total Empties Banner */}
            <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>{allPendingCustomers.length} Customers</strong> currently owe empty cylinders from today&apos;s deliveries ({selectedDate}).
                </span>
              </div>
              <span className="font-mono font-bold text-amber-800 dark:text-amber-300 text-sm tabular-nums">
                Total Due: {summary.totalCustomerPending || 0} Cylinders
              </span>
            </div>

            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {filteredCustomers.length === 0 ? (
                <div className="py-10 px-4 text-center text-slate-500 dark:text-slate-400 text-xs">
                  <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-500" />
                  <p className="font-semibold text-slate-700 dark:text-slate-200">No pending empty cylinders found</p>
                </div>
              ) : filteredCustomers.map((c) => (
                <div key={`mob-dsc-${c.id}`} className="p-3.5 space-y-2 text-xs bg-amber-50/10 dark:bg-amber-950/10">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{c.customerName}</p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {c.phone !== "-" ? c.phone : ""}{c.customerCode ? ` · ${c.customerCode}` : ""}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0 tabular-nums">
                      Pending: {c.pendingEmptyQty}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Product</p><p className="font-sans text-slate-800 dark:text-slate-200 truncate">{c.productName}</p></div>
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Delivered</p><p className="font-semibold text-slate-900 dark:text-white">{c.deliveredQty}</p></div>
                    <div><p className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Returned</p><p className="font-semibold text-slate-900 dark:text-white">{c.returnedQty}</p></div>
                  </div>
                </div>
              ))}
            </div>

            {/* Customers Table */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Customer Details</th>
                    <th className="py-2.5 px-4">Phone / Contact</th>
                    <th className="py-2.5 px-4">Address</th>
                    <th className="py-2.5 px-4">Cylinder Product</th>
                    <th className="py-2.5 px-4 text-center">Delivered Qty</th>
                    <th className="py-2.5 px-4 text-center">Empty Returned</th>
                    <th className="py-2.5 px-4 text-center bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-semibold border-x border-slate-200 dark:border-slate-800">
                      Pending Empty
                    </th>
                    <th className="py-2.5 px-4">Payment</th>
                    <th className="py-2.5 px-4">Time &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-500" />
                        <p className="font-semibold text-slate-700 dark:text-slate-200">No pending empty cylinders found</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          All customers delivered today returned their empty cylinders successfully.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredCustomers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 bg-amber-50/10 dark:bg-amber-950/10">
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                          <p>{c.customerName}</p>
                          {c.customerCode && (
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                              Code: {c.customerCode}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {c.phone && c.phone !== "-" ? (
                            <a
                              href={`tel:${c.phone}`}
                              className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-mono font-medium"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              <span>{c.phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-[200px] truncate">
                          {c.address || "—"}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200">{c.productName}</td>
                        <td className="py-3 px-4 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{c.deliveredQty}</td>
                        <td className="py-3 px-4 text-center font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">{c.returnedQty}</td>
                        <td className="py-3 px-4 text-center bg-amber-50/40 dark:bg-amber-950/20 border-x border-slate-200 dark:border-slate-800">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-mono font-semibold text-xs tabular-nums">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            <span>{c.pendingEmptyQty} Empty Due</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          <p className="font-sans font-semibold">{c.paymentMode}</p>
                          {c.cashCollected > 0 && <p className="text-slate-500 dark:text-slate-400">Cash: ₹{c.cashCollected}</p>}
                          {c.creditAmount > 0 && (
                            <p className="text-amber-600 dark:text-amber-400 font-semibold text-[11px]">Udhari: ₹{c.creditAmount}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                          <p className="font-mono text-[11px] tabular-nums">{c.time}</p>
                          {c.notes && <p className="text-[11px] text-slate-600 dark:text-slate-300 italic truncate max-w-[160px]">{c.notes}</p>}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: CLOSING NOTES & AUDIT ─────────────────────────────────────── */}
      {effectiveTab === "notes" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daily Closing Remarks &amp; Audit</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Record end-of-day supervisor observations, driver shortage explanations, or physical godown tally notes.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Supervisor Remarks for {selectedDate}
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={5}
                placeholder="Enter daily closing remarks, driver shortage explanations, or physical tally notes..."
                className="w-full text-xs resize-none p-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {data.savedAt ? `Last saved on ${new Date(data.savedAt).toLocaleString()}` : "Sheet not locked yet"}
              </span>
              <button
                type="button"
                onClick={handleSaveSheet}
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-2 px-4 transition disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isPending ? "Saving..." : "Lock & Save Daily Sheet"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
