"use client";

import React, { useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { formatCurrency } from "@/lib/utils";
import {
  Truck,
  Users,
  Search,
  Filter,
  X,
  CreditCard,
  Layers,
  UserCheck,
  ToggleLeft,
  Map,
  List,
  Navigation,
  IndianRupee,
  Clock,
} from "lucide-react";

import { DeliveryPhotoBackupPanel } from "@/components/delivery/DeliveryPhotoBackupPanel";
import { Camera, Image as ImageIcon, ChevronDown, ChevronUp, Eye, ExternalLink } from "lucide-react";
import { getPhotoDisplayUrl, getPhotoFullResUrl } from "@/lib/photo-utils";
import { PhotoPreviewModal } from "@/components/ui/PhotoPreviewModal";

import { CylinderLoader } from "@/components/ui/CylinderLoader";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

const AdminDeliveryMap = dynamic(
  () => import("@/components/attendance/AdminDeliveryMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[600px] bg-slate-50 dark:bg-slate-900 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800">
        <CylinderLoader size="md" color="blue" message="Loading Live Delivery Map" subtitle="Connecting to delivery boy GPS and route status..." />
      </div>
    ),
  }
);

interface Delivery {
  id: string;
  date: string | Date;
  createdAt: string | Date;
  notes: string | null;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  cashCollected: number;
  creditAmount: number | null;
  paymentMode: string;
  status: string;
  customer: {
    name: string;
    phone: string;
    address: string | null;
    type: string;
  };
  product: {
    name: string;
  };
  deliveredBy: {
    name: string;
  };
  deliveryLat: number | null;
  deliveryLng: number | null;
  deliveryAccuracy: number | null;
  // ── Delivery Proof Photos (Phase 1 + 2) ──
  paymentReceiptUrl?: string | null;
  customerCardUrl?: string | null;
  additionalImageUrl?: string | null;
  photosCapturedAt?: string | Date | null;
}

interface DeliveryPlanClientProps {
  deliveries: Delivery[];
  selectedDate: string;
}

export function DeliveryPlanClient({ deliveries, selectedDate }: DeliveryPlanClientProps) {
  // Filters state
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [productFilter, setProductFilter] = useState("ALL");
  const [deliveryBoyFilter, setDeliveryBoyFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [gpsFilter, setGpsFilter] = useState("ALL"); // ALL | WITH_GPS | NO_GPS

  // Proof Photos interaction state
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Get unique lists for filter options based on current date's deliveries
  const productOptions = useMemo(() => {
    const names = new Set<string>();
    deliveries.forEach((d) => names.add(d.product.name));
    return Array.from(names).sort();
  }, [deliveries]);

  const deliveryBoyOptions = useMemo(() => {
    const names = new Set<string>();
    deliveries.forEach((d) => names.add(d.deliveredBy.name));
    return Array.from(names).sort();
  }, [deliveries]);

  const statusOptions = useMemo(() => {
    const statuses = new Set<string>();
    deliveries.forEach((d) => statuses.add(d.status));
    return Array.from(statuses).sort();
  }, [deliveries]);

  const paymentOptions = useMemo(() => {
    const modes = new Set<string>();
    deliveries.forEach((d) => modes.add(d.paymentMode));
    return Array.from(modes).sort();
  }, [deliveries]);

  // Apply filters
  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((d) => {
      const matchesSearch =
        d.customer.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.customer.phone.includes(searchQuery);

      const matchesProduct = productFilter === "ALL" || d.product.name === productFilter;
      const matchesDeliveryBoy =
        deliveryBoyFilter === "ALL" || d.deliveredBy.name === deliveryBoyFilter;
      const matchesStatus = statusFilter === "ALL" || d.status === statusFilter;
      const matchesPayment = paymentFilter === "ALL" || d.paymentMode === paymentFilter;

      const hasGps = d.deliveryLat !== null && d.deliveryLng !== null;
      const matchesGps =
        gpsFilter === "ALL" ||
        (gpsFilter === "WITH_GPS" && hasGps) ||
        (gpsFilter === "NO_GPS" && !hasGps);

      return (
        matchesSearch &&
        matchesProduct &&
        matchesDeliveryBoy &&
        matchesStatus &&
        matchesPayment &&
        matchesGps
      );
    });
  }, [deliveries, searchQuery, productFilter, deliveryBoyFilter, statusFilter, paymentFilter, gpsFilter]);

  // Calculations for filtered statistics
  const totalDelivered = useMemo(() => {
    return filteredDeliveries.reduce((a, d) => a + d.deliveredQty, 0);
  }, [filteredDeliveries]);

  const totalReturned = useMemo(() => {
    return filteredDeliveries.reduce((a, d) => a + d.returnedQty, 0);
  }, [filteredDeliveries]);

  const totalPending = useMemo(() => {
    return filteredDeliveries.reduce((a, d) => a + d.pendingQty, 0);
  }, [filteredDeliveries]);

  const pendingCount = useMemo(() => {
    return filteredDeliveries.filter((d) => d.pendingQty > 0).length;
  }, [filteredDeliveries]);

  const totals = useMemo(() => {
    return filteredDeliveries.reduce(
      (acc, d) => {
        const isDom = d.customer.type === "DOMESTIC";
        const isPartial = d.paymentMode === "PARTIAL";
        const isCredit = d.paymentMode === "CREDIT";
        const isCash = d.paymentMode === "CASH";

        let cashVal = 0;
        let onlineVal = 0;
        let creditVal = 0;

        if (isCash) {
          cashVal = d.cashCollected;
        } else if (isCredit) {
          creditVal = d.creditAmount || 0;
        } else if (isPartial) {
          cashVal = d.cashCollected;
          if (isDom) {
            onlineVal = d.creditAmount || 0;
          } else {
            creditVal = d.creditAmount || 0;
          }
        } else {
          onlineVal = d.cashCollected;
        }

        acc.cash += cashVal;
        acc.online += onlineVal;
        acc.udhari += creditVal;
        return acc;
      },
      { cash: 0, online: 0, udhari: 0 }
    );
  }, [filteredDeliveries]);

  const hasActiveFilters =
    searchQuery !== "" ||
    productFilter !== "ALL" ||
    deliveryBoyFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    paymentFilter !== "ALL" ||
    gpsFilter !== "ALL";

  const clearFilters = () => {
    setSearchQuery("");
    setProductFilter("ALL");
    setDeliveryBoyFilter("ALL");
    setStatusFilter("ALL");
    setPaymentFilter("ALL");
    setGpsFilter("ALL");
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* ── Phase 2: AWS S3 Photo Backup Panel ── */}
      <DeliveryPhotoBackupPanel />

      {/* Stats Widget (dynamically updates with filters) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpMiniStatTile
          label="Total Deliveries"
          value={`${totalDelivered} cyl`}
          subtext={hasActiveFilters ? `Filtered from ${deliveries.reduce((a, d) => a + d.deliveredQty, 0)} total` : "Confirmed route drops"}
          icon={<Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Collected (Cash + Online)"
          value={formatCurrency(totals.cash + totals.online)}
          subtext={`Cash: ${formatCurrency(totals.cash)} · Online: ${formatCurrency(totals.online)}`}
          icon={<IndianRupee className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Credit / Udhari"
          value={formatCurrency(totals.udhari)}
          subtext="Commercial & ledger credit"
          icon={<CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor="#D97706"
        />
        <ErpMiniStatTile
          label="Pending Empties"
          value={`${pendingCount} cust`}
          subtext={`${totalPending} pending cylinder${totalPending === 1 ? "" : "s"}`}
          icon={<Clock className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
          accentColor="#E11D48"
        />
      </div>

      {/* Filter Control Board */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm">Filters &amp; Search</h3>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800 transition cursor-pointer"
            >
              <X className="w-3 h-3" /> Clear Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search customer name/phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Product Dropdown */}
          <div className="relative">
            <Layers className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 appearance-none font-medium"
            >
              <option value="ALL">All Cylinder Types</option>
              {productOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Delivery Boy Dropdown */}
          <div className="relative">
            <UserCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <select
              value={deliveryBoyFilter}
              onChange={(e) => setDeliveryBoyFilter(e.target.value)}
              className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 appearance-none font-medium"
            >
              <option value="ALL">All Delivery Boys</option>
              {deliveryBoyOptions.map((db) => (
                <option key={db} value={db}>
                  {db}
                </option>
              ))}
            </select>
          </div>

          {/* Status Dropdown */}
          <div className="relative">
            <ToggleLeft className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 appearance-none font-medium"
            >
              <option value="ALL">All Statuses</option>
              {statusOptions.map((st) => (
                <option key={st} value={st}>
                  {st === "COMPLETED"
                    ? "Completed"
                    : st === "PENDING"
                    ? "Pending"
                    : st === "CANCELLED"
                    ? "Cancelled"
                    : st}
                </option>
              ))}
            </select>
          </div>

          {/* Payment Mode Dropdown */}
          <div className="relative">
            <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 appearance-none font-medium"
            >
              <option value="ALL">All Payment Modes</option>
              {paymentOptions.map((pm) => (
                <option key={pm} value={pm}>
                  {pm === "CREDIT"
                    ? "Credit / Udhari"
                    : pm === "CASH"
                    ? "Cash"
                    : pm === "ONLINE"
                    ? "Online"
                    : pm === "PARTIAL"
                    ? "Partial Payment"
                    : pm}
                </option>
              ))}
            </select>
          </div>

          {/* GPS Tracking Dropdown */}
          <div className="relative">
            <Navigation className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <select
              value={gpsFilter}
              onChange={(e) => setGpsFilter(e.target.value)}
              className="w-full pl-8 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 appearance-none font-medium"
            >
              <option value="ALL">All GPS Logs</option>
              <option value="WITH_GPS">With GPS Coordinates</option>
              <option value="NO_GPS">No GPS logs / Offline</option>
            </select>
          </div>
        </div>
      </div>

      {/* Deliveries Table/Map Card */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex-wrap gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Deliveries List (<span className="font-mono tabular-nums">{filteredDeliveries.length}</span> records)
          </h2>
          <div className="flex items-center gap-2 flex-wrap">
            <ExportActions
              onExportPDF={async () => {
                const agency = await getClientAgencyHeader();
                await buildPdfReport({
                  agencyName: agency.name,
                  agencySubtitle: agency.subtitle,
                  title: "Daily Delivery Route & Collection Sheet",
                  subtitle: `Date: ${selectedDate} | ${filteredDeliveries.length} deliveries`,
                  filename: `Delivery_Plan_${selectedDate}.pdf`,
                  orientation: "landscape",
                  kpis: [
                    { label: "Delivered", value: `${pdfInt(totalDelivered)} cyl`, tone: "info" },
                    { label: "Returned", value: `${pdfInt(totalReturned)} cyl`, tone: "positive" },
                    { label: "Pending MT", value: `${pdfInt(totalPending)} cyl`, tone: "warning" },
                    { label: "Cash Collected", value: pdfCurrency(totals.cash), tone: "positive" },
                    { label: "Online / Udhari", value: `${pdfCurrency(totals.online)} / ${pdfCurrency(totals.udhari)}`, tone: "neutral" },
                  ],
                  sections: [
                    {
                      kind: "table",
                      head: [["Customer", "Phone", "Product", "Deliv.", "Ret.", "Pend.", "Cash", "Online", "Udhari", "Delivery Boy"]],
                      body: filteredDeliveries.map((d) => {
                        const isDom = d.customer.type === "DOMESTIC";
                        const isPartial = d.paymentMode === "PARTIAL";
                        const isCredit = d.paymentMode === "CREDIT";
                        const isCash = d.paymentMode === "CASH";
                        let cashVal = 0, onlineVal = 0, creditVal = 0;
                        if (isCash) cashVal = d.cashCollected;
                        else if (isCredit) creditVal = d.creditAmount || 0;
                        else if (isPartial) {
                          cashVal = d.cashCollected;
                          if (isDom) onlineVal = d.creditAmount || 0;
                          else creditVal = d.creditAmount || 0;
                        } else onlineVal = d.cashCollected;

                        return [
                          d.customer.name,
                          d.customer.phone || "-",
                          d.product.name,
                          pdfInt(d.deliveredQty),
                          pdfInt(d.returnedQty),
                          pdfInt(d.pendingQty),
                          pdfCurrency(cashVal),
                          pdfCurrency(onlineVal),
                          pdfCurrency(creditVal),
                          d.deliveredBy.name,
                        ];
                      }),
                      foot: [[
                        "TOTAL",
                        `${pdfInt(filteredDeliveries.length)} drops`,
                        "",
                        pdfInt(totalDelivered),
                        pdfInt(totalReturned),
                        pdfInt(totalPending),
                        pdfCurrency(totals.cash),
                        pdfCurrency(totals.online),
                        pdfCurrency(totals.udhari),
                        "",
                      ]],
                      columnStyles: {
                        3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" },
                        6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" },
                      },
                    },
                  ],
                  signatures: ["Dispatcher / Godown", "Cashier / Manager"],
                });
              }}
              onExportExcel={async () => {
                await exportSheetsToExcel(`Delivery_Plan_${selectedDate}.xlsx`, [
                  {
                    name: "Delivery Plan",
                    title: `Daily Delivery Route Sheet (${selectedDate})`,
                    orientation: "landscape",
                    kpis: [
                      { label: "Delivered", value: totalDelivered, type: "int" },
                      { label: "Returned", value: totalReturned, type: "int" },
                      { label: "Pending", value: totalPending, type: "int" },
                      { label: "Cash", value: totals.cash, type: "currency" },
                      { label: "Online", value: totals.online, type: "currency" },
                      { label: "Udhari", value: totals.udhari, type: "currency" },
                    ],
                    columns: [
                      { header: "Customer", key: "customer", type: "text", width: 24 },
                      { header: "Phone", key: "phone", type: "text" },
                      { header: "Type", key: "custType", type: "text" },
                      { header: "Product", key: "product", type: "text" },
                      { header: "Delivered", key: "delivered", type: "int", sumTotal: true },
                      { header: "Returned", key: "returned", type: "int", sumTotal: true },
                      { header: "Pending", key: "pending", type: "int", sumTotal: true },
                      { header: "Cash", key: "cash", type: "currency", sumTotal: true },
                      { header: "Online", key: "online", type: "currency", sumTotal: true },
                      { header: "Udhari", key: "udhari", type: "currency", sumTotal: true },
                      { header: "Delivery Boy", key: "boy", type: "text" },
                    ],
                    rows: filteredDeliveries.map((d) => {
                      const isDom = d.customer.type === "DOMESTIC";
                      const isPartial = d.paymentMode === "PARTIAL";
                      const isCredit = d.paymentMode === "CREDIT";
                      const isCash = d.paymentMode === "CASH";
                      let cashVal = 0, onlineVal = 0, creditVal = 0;
                      if (isCash) cashVal = d.cashCollected;
                      else if (isCredit) creditVal = d.creditAmount || 0;
                      else if (isPartial) {
                        cashVal = d.cashCollected;
                        if (isDom) onlineVal = d.creditAmount || 0;
                        else creditVal = d.creditAmount || 0;
                      } else onlineVal = d.cashCollected;

                      return {
                        customer: d.customer.name,
                        phone: d.customer.phone ?? "",
                        custType: d.customer.type,
                        product: d.product.name,
                        delivered: d.deliveredQty,
                        returned: d.returnedQty,
                        pending: d.pendingQty,
                        cash: cashVal,
                        online: onlineVal,
                        udhari: creditVal,
                        boy: d.deliveredBy.name,
                      };
                    }),
                  },
                ]);
              }}
              disabled={filteredDeliveries.length === 0}
            />
          <div className="inline-flex gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                viewMode === "list"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <List className="w-3.5 h-3.5" /> List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                viewMode === "map"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Map className="w-3.5 h-3.5" /> Map View
            </button>
          </div>
          </div>
        </div>

        {viewMode === "map" ? (
          <div className="p-4 bg-slate-50/30 dark:bg-slate-900/30">
            <AdminDeliveryMap
              initialDeliveries={filteredDeliveries}
              initialLiveLocations={[]}
              initialAttendance={[]}
              selectedDate={selectedDate}
            />
          </div>
        ) : (
          <div>
            {/* MOBILE CARDS VIEW (<768px) */}
            <div className="block md:hidden space-y-3 p-3.5">
              {filteredDeliveries.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-800">
                  <Truck className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="font-semibold text-slate-700 dark:text-slate-200 text-sm">No records found matching filters</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Try relaxing your search terms or clearing selections</p>
                </div>
              ) : (
                filteredDeliveries.map((d) => {
                  const isDom = d.customer.type === "DOMESTIC";
                  const isPartial = d.paymentMode === "PARTIAL";
                  const isCredit = d.paymentMode === "CREDIT";
                  const isCash = d.paymentMode === "CASH";

                  let cashVal = 0;
                  let onlineVal = 0;
                  let creditVal = 0;

                  if (isCash) {
                    cashVal = d.cashCollected;
                  } else if (isCredit) {
                    creditVal = d.creditAmount || 0;
                  } else if (isPartial) {
                    cashVal = d.cashCollected;
                    if (isDom) onlineVal = d.creditAmount || 0;
                    else creditVal = d.creditAmount || 0;
                  } else {
                    onlineVal = d.cashCollected;
                  }

                  const hasPhotos = !!(d.paymentReceiptUrl || d.customerCardUrl || d.additionalImageUrl);
                  const photoCount = (d.paymentReceiptUrl ? 1 : 0) + (d.customerCardUrl ? 1 : 0) + (d.additionalImageUrl ? 1 : 0);
                  const isExpanded = expandedRowId === d.id;

                  return (
                    <div
                      key={`mob-${d.id}`}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5"
                    >
                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white text-sm leading-snug">
                            {d.customer.name}
                          </p>
                          <a
                            href={`tel:${d.customer.phone}`}
                            className="font-mono tabular-nums text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {d.customer.phone}
                          </a>
                        </div>
                        <StatusBadge status={d.status} />
                      </div>

                      {/* Product & Staff */}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase tracking-wider font-semibold">Product</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{d.product.name}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase tracking-wider font-semibold">Delivered By</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{d.deliveredBy.name}</span>
                        </div>
                      </div>

                      {/* Quantities Pills */}
                      <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                        <div className="p-1.5 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/60">
                          <span className="text-[10px] text-blue-600 dark:text-blue-400 block font-semibold">Delivered</span>
                          <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-300 text-sm">{d.deliveredQty}</span>
                        </div>
                        <div className="p-1.5 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold">Returned</span>
                          <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 text-sm">{d.returnedQty}</span>
                        </div>
                        <div className="p-1.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-800/60">
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 block font-semibold">Pending</span>
                          <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300 text-sm">{d.pendingQty}</span>
                        </div>
                      </div>

                      {/* Financial Breakdown */}
                      <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-900/70 p-2 rounded-md border border-slate-100 dark:border-slate-800">
                        <div className="text-center flex-1">
                          <span className="text-[10px] text-slate-400 block">Cash</span>
                          <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                            {cashVal > 0 ? formatCurrency(cashVal) : "—"}
                          </span>
                        </div>
                        <div className="w-px h-6 bg-slate-200 dark:bg-slate-800" />
                        <div className="text-center flex-1">
                          <span className="text-[10px] text-slate-400 block">Online</span>
                          <span className="font-mono tabular-nums font-bold text-purple-600 dark:text-purple-400">
                            {onlineVal > 0 ? formatCurrency(onlineVal) : "—"}
                          </span>
                        </div>
                        <div className="w-px h-6 bg-slate-200 dark:bg-slate-800" />
                        <div className="text-center flex-1">
                          <span className="text-[10px] text-slate-400 block">Udhari</span>
                          <span className="font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                            {creditVal > 0 ? formatCurrency(creditVal) : "—"}
                          </span>
                        </div>
                      </div>

                      {/* Card Actions Footer */}
                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800">
                        {hasPhotos ? (
                          <button
                            type="button"
                            onClick={() => setExpandedRowId(isExpanded ? null : d.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            {photoCount} Proof{photoCount > 1 ? "s" : ""}
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">No proof photos</span>
                        )}

                        {d.deliveryLat && d.deliveryLng && (
                          <a
                            href={`https://www.google.com/maps?q=${d.deliveryLat},${d.deliveryLng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Maps
                          </a>
                        )}
                      </div>

                      {/* Proof Drawer inside Mobile Card */}
                      {isExpanded && hasPhotos && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            Verified Proof Photos:
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            {d.paymentReceiptUrl && (
                              <div
                                onClick={() => setLightboxUrl(d.paymentReceiptUrl!)}
                                className="aspect-video bg-slate-900 rounded-md overflow-hidden relative cursor-pointer"
                              >
                                <img src={getPhotoDisplayUrl(d.paymentReceiptUrl)} alt="Receipt" className="w-full h-full object-cover" />
                                <span className="absolute bottom-1 left-1 text-[9px] bg-black/60 text-white px-1 rounded font-medium">Receipt</span>
                              </div>
                            )}
                            {d.customerCardUrl && (
                              <div
                                onClick={() => setLightboxUrl(d.customerCardUrl!)}
                                className="aspect-video bg-slate-900 rounded-md overflow-hidden relative cursor-pointer"
                              >
                                <img src={getPhotoDisplayUrl(d.customerCardUrl)} alt="Customer Card" className="w-full h-full object-cover" />
                                <span className="absolute bottom-1 left-1 text-[9px] bg-black/60 text-white px-1 rounded font-medium">Card</span>
                              </div>
                            )}
                            {d.additionalImageUrl && (
                              <div
                                onClick={() => setLightboxUrl(d.additionalImageUrl!)}
                                className="aspect-video bg-slate-900 rounded-md overflow-hidden relative cursor-pointer"
                              >
                                <img src={getPhotoDisplayUrl(d.additionalImageUrl)} alt="Additional" className="w-full h-full object-cover" />
                                <span className="absolute bottom-1 left-1 text-[9px] bg-black/60 text-white px-1 rounded font-medium">Photo 3</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* DESKTOP TABLE VIEW (>=768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    <th className="px-4 py-2.5 text-left">Customer</th>
                    <th className="px-4 py-2.5 text-left">Product</th>
                    <th className="px-4 py-2.5 text-center w-20">Delivered</th>
                    <th className="px-4 py-2.5 text-center w-20">Returned</th>
                    <th className="px-4 py-2.5 text-center w-20">Pending</th>
                    <th className="px-4 py-2.5 text-right w-24">Cash</th>
                    <th className="px-4 py-2.5 text-right w-24">Online</th>
                    <th className="px-4 py-2.5 text-right w-24">Udhari</th>
                    <th className="px-4 py-2.5 text-left">Delivery Boy</th>
                    <th className="px-4 py-2.5 text-center w-24">Proof Photos</th>
                    <th className="px-4 py-2.5 text-center w-16">GPS</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDeliveries.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-5 py-16 text-center text-slate-400">
                        <Truck className="w-10 h-10 mx-auto mb-2.5 opacity-30" />
                        <p className="font-semibold text-slate-700 dark:text-slate-200 text-sm">No records found matching filters</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Try relaxing your search terms or clearing the dropdown selections</p>
                      </td>
                    </tr>
                  ) : (
                    filteredDeliveries.map((d) => {
                      const isDom = d.customer.type === "DOMESTIC";
                      const isPartial = d.paymentMode === "PARTIAL";
                      const isCredit = d.paymentMode === "CREDIT";
                      const isCash = d.paymentMode === "CASH";

                      let cashVal = 0;
                      let onlineVal = 0;
                      let creditVal = 0;

                      if (isCash) {
                        cashVal = d.cashCollected;
                      } else if (isCredit) {
                        creditVal = d.creditAmount || 0;
                      } else if (isPartial) {
                        cashVal = d.cashCollected;
                        if (isDom) {
                          onlineVal = d.creditAmount || 0;
                        } else {
                          creditVal = d.creditAmount || 0;
                        }
                      } else {
                        onlineVal = d.cashCollected;
                      }

                      const hasPhotos = !!(d.paymentReceiptUrl || d.customerCardUrl || d.additionalImageUrl);
                      const photoCount = (d.paymentReceiptUrl ? 1 : 0) + (d.customerCardUrl ? 1 : 0) + (d.additionalImageUrl ? 1 : 0);
                      const isExpanded = expandedRowId === d.id;

                      return (
                        <React.Fragment key={d.id}>
                          <tr className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">{d.customer.name}</p>
                              <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{d.customer.phone}</p>
                            </td>
                            <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300 font-medium">{d.product.name}</td>
                            <td className="px-4 py-2.5 text-center font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 text-sm">
                              {d.deliveredQty}
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
                              {d.returnedQty}
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono tabular-nums text-amber-600 dark:text-amber-400 font-bold">
                              {d.pendingQty}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                              {cashVal > 0 ? formatCurrency(cashVal) : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-purple-700 dark:text-purple-400">
                              {onlineVal > 0 ? formatCurrency(onlineVal) : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                              {creditVal > 0 ? formatCurrency(creditVal) : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300 font-medium">{d.deliveredBy.name}</td>

                            {/* Proof Photos Cell */}
                            <td className="px-4 py-2.5 text-center">
                              {hasPhotos ? (
                                <button
                                  type="button"
                                  onClick={() => setExpandedRowId(isExpanded ? null : d.id)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition border cursor-pointer ${
                                    isExpanded
                                      ? "bg-blue-600 text-white border-blue-600"
                                      : "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                                  }`}
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                  {photoCount} Proof{photoCount > 1 ? "s" : ""}
                                  {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                </button>
                              ) : (
                                <span className="text-slate-400 text-xs font-medium">—</span>
                              )}
                            </td>

                            {/* GPS Cell */}
                            <td className="px-4 py-2.5 text-center">
                              {d.deliveryLat && d.deliveryLng ? (
                                <a
                                  href={`https://www.google.com/maps?q=${d.deliveryLat},${d.deliveryLng}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center justify-center p-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition border border-emerald-200 dark:border-emerald-800"
                                  title={`Accuracy: ±${d.deliveryAccuracy?.toFixed(0)}m`}
                                >
                                  <Navigation className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                </a>
                              ) : (
                                <span className="text-slate-400 font-bold">—</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge status={d.status} />
                            </td>
                          </tr>

                          {/* Expanded Proof Photos Drawer */}
                          {isExpanded && hasPhotos && (
                            <tr className="bg-slate-50/80 dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800">
                              <td colSpan={12} className="px-6 py-4">
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                        Verified Delivery Proof Photos — {d.customer.name}
                                      </span>
                                    </div>
                                    {d.photosCapturedAt && (
                                      <span className="font-mono tabular-nums text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        Captured at: {new Date(d.photosCapturedAt).toLocaleString("en-IN")}
                                      </span>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    {d.paymentReceiptUrl && (
                                      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                                        <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between">
                                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">1. Payment Receipt</span>
                                          <button
                                            type="button"
                                            onClick={() => setLightboxUrl(d.paymentReceiptUrl!)}
                                            className="text-xs text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                                          >
                                            <Eye className="w-3 h-3" /> Zoom
                                          </button>
                                        </div>
                                        <div
                                          onClick={() => setLightboxUrl(d.paymentReceiptUrl!)}
                                          className="aspect-video bg-slate-900 cursor-pointer overflow-hidden relative group"
                                        >
                                          <img src={getPhotoDisplayUrl(d.paymentReceiptUrl)} alt="Payment Receipt" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                                            <Eye className="w-4 h-4" /> Expand
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {d.customerCardUrl && (
                                      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                                        <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between">
                                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">2. Customer Card Entry</span>
                                          <button
                                            type="button"
                                            onClick={() => setLightboxUrl(d.customerCardUrl!)}
                                            className="text-xs text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                                          >
                                            <Eye className="w-3 h-3" /> Zoom
                                          </button>
                                        </div>
                                        <div
                                          onClick={() => setLightboxUrl(d.customerCardUrl!)}
                                          className="aspect-video bg-slate-900 cursor-pointer overflow-hidden relative group"
                                        >
                                          <img src={getPhotoDisplayUrl(d.customerCardUrl)} alt="Customer Card" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                                            <Eye className="w-4 h-4" /> Expand
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {d.additionalImageUrl && (
                                      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                                        <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between">
                                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">3. Additional Photo</span>
                                          <button
                                            type="button"
                                            onClick={() => setLightboxUrl(d.additionalImageUrl!)}
                                            className="text-xs text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                                          >
                                            <Eye className="w-3 h-3" /> Zoom
                                          </button>
                                        </div>
                                        <div
                                          onClick={() => setLightboxUrl(d.additionalImageUrl!)}
                                          className="aspect-video bg-slate-900 cursor-pointer overflow-hidden relative group"
                                        >
                                          <img src={getPhotoDisplayUrl(d.additionalImageUrl)} alt="Additional Proof" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                                            <Eye className="w-4 h-4" /> Expand
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                {filteredDeliveries.length > 0 && (
                  <tfoot className="bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white text-xs">
                    <tr>
                      <td colSpan={2} className="px-4 py-3 text-left font-bold">
                        Total Daily Summary (<span className="font-mono tabular-nums">{filteredDeliveries.length}</span> entries)
                      </td>
                      <td className="px-4 py-3 text-center font-mono tabular-nums text-blue-600 dark:text-blue-400 text-sm">{totalDelivered}</td>
                      <td className="px-4 py-3 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">{totalReturned}</td>
                      <td className="px-4 py-3 text-center font-mono tabular-nums text-amber-600 dark:text-amber-400">{totalPending}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {totals.cash > 0 ? formatCurrency(totals.cash) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">
                        {totals.online > 0 ? formatCurrency(totals.online) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {totals.udhari > 0 ? formatCurrency(totals.udhari) : "—"}
                      </td>
                      <td colSpan={4} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Premium Photo Preview Modal */}
      <PhotoPreviewModal
        url={lightboxUrl}
        title="Delivery Proof Photo"
        subtitle="Watermarked verified delivery photo from agency records"
        onClose={() => setLightboxUrl(null)}
      />
    </div>
  );
}
