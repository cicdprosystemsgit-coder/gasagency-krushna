"use client";

import { useState, useTransition, useMemo } from "react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { ErpMiniStatTile, ErpStatusChip } from "@/components/dashboard/DashboardErpPrimitives";
import { Modal } from "@/components/ui/Modal";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { formatCurrency, formatDate } from "@/lib/utils";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  Plus,
  ShoppingCart,
  Trash2,
  BookOpen,
  Calendar,
  Filter,
  Search,
  User,
  UserPlus,
  Hash,
  Phone,
  MapPin,
  ArrowUpCircle,
  ArrowDownCircle,
  AlertCircle,
  FileText,
  Download,
  CheckCircle,
  TrendingUp,
  TrendingDown,
  Users,
} from "lucide-react";
import { createCommercialSale, deleteCommercialSale } from "@/app/actions/commercial-sales";
import { CommercialSaleSchema } from "@/lib/validation/sales";
import { firstError } from "@/lib/validation/common";
import type { Customer, Product } from "@/generated/prisma";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { ExportActions } from "@/components/ui/ExportActions";
import { PageTabs, type PageTabItem } from "@/components/ui/PageTabs";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

interface Sale {
  id: string;
  date: Date | string;
  qty: number;
  rate: number;
  amount: number;
  cashCollected: number;
  udhariNew: number;
  udhariPrev: number;
  balance: number;
  customer: { name: string; type: string };
  product: { name: string };
  addedBy: { name: string };
  deliveredBy?: { name: string } | null;
}

interface CustomerWithDeliveries extends Customer {
  deliveries: Array<{
    id: string;
    date: Date | string;
    productId: string;
    product: { name: string };
    deliveredQty: number;
    returnedQty: number;
    pendingQty: number;
    paymentMode: string;
    creditAmount: number;
    status: string;
    notes: string | null;
    deliveredBy: { name: string };
  }>;
}

interface CommercialDelivery {
  id: string;
  date: Date | string;
  deliveredQty: number;
  cashCollected: number;
  creditAmount: number;
  paymentMode: string;
  customer: { name: string; type: string };
  product: { name: string; saleRate: number };
  deliveredBy: { name: string } | null;
}

interface CommercialSalesClientProps {
  initialSales: Sale[];
  customers: CustomerWithDeliveries[];
  products: Product[];
  deliveryBoys: Array<{ id: string; name: string }>;
  commercialDeliveries?: CommercialDelivery[];
  canEdit: boolean;
  userId: string;
}

type TabType = "sales" | "cylinders";

export function CommercialSalesClient({
  initialSales,
  customers,
  products,
  deliveryBoys,
  commercialDeliveries = [],
  canEdit,
  userId,
}: CommercialSalesClientProps) {
  // Tabs state
  const [activeTab, setActiveTab] = useState<TabType>("sales");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("commercialSales");
  const CS_TABS = ["sales", "cylinders"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, CS_TABS);

  // Sales tab states
  const [sales, setSales] = useState(initialSales);
  const confirm = useConfirm();
  const [modalOpen, setModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [form, setForm] = useState({
    customerId: "",
    productId: "",
    qty: "1",
    rate: "",
    cashCollected: "",
    udhariPrev: "0",
    remarks: "",
    deliveredById: "",
  });

  // Cylinder tab states
  const [cylinderSearch, setCylinderSearch] = useState("");
  const [cylinderFilterStatus, setCylinderFilterStatus] = useState<"ALL" | "PENDING">("ALL");
  const [selectedCylCustomer, setSelectedCylCustomer] = useState<CustomerWithDeliveries | null>(
    customers[0] || null
  );
  const [cylDateFrom, setCylDateFrom] = useState("");
  const [cylDateTo, setCylDateTo] = useState("");

  // Combine CommercialSale and DeliveryRecord
  const combinedSales = useMemo(() => {
    const saleItems = sales.map((s) => ({
      ...s,
      isOfficeSale: true,
      entrySource: "Office Log",
    }));

    const deliveryItems = (commercialDeliveries || []).map((d) => {
      const qty = d.deliveredQty;
      const rate = d.product?.saleRate || 0;
      const amount = qty * rate;
      const cashCollected = d.cashCollected || 0;
      const udhariNew = d.creditAmount || 0;
      const balance = udhariNew;

      return {
        id: d.id,
        date: d.date,
        qty,
        rate,
        amount,
        cashCollected,
        udhariNew,
        udhariPrev: 0,
        balance,
        customer: { name: d.customer.name, type: d.customer.type },
        product: { name: d.product.name },
        addedBy: { name: d.deliveredBy?.name || "Delivery Boy" },
        deliveredBy: d.deliveredBy,
        isOfficeSale: false,
        entrySource: "Delivery Boy",
      };
    });

    return [...saleItems, ...deliveryItems].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [sales, commercialDeliveries]);

  // Day total calculation for sales log
  const dayTotal = useMemo(() => {
    return combinedSales
      .filter((s) => new Date(s.date).toDateString() === new Date(selectedDate).toDateString())
      .reduce((a, s) => a + s.amount, 0);
  }, [combinedSales, selectedDate]);

  function handleRateFromProduct(productId: string) {
    const p = products.find((p) => p.id === productId);
    if (p) setForm((f) => ({ ...f, productId, rate: String(p.saleRate) }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.customerId) {
      setError("Please select a customer");
      return;
    }
    if (!form.productId) {
      setError("Please select a product");
      return;
    }
    if (!form.qty || Number(form.qty) <= 0) {
      setError("Quantity must be greater than 0");
      return;
    }
    if (!form.rate || Number(form.rate) <= 0) {
      setError("Rate must be greater than 0");
      return;
    }

    const qty = Number(form.qty);
    const rate = Number(form.rate);
    const amount = qty * rate;
    const cashCollected = Number(form.cashCollected) || 0;
    const udhariPrev = Number(form.udhariPrev) || 0;
    const udhariNew = amount - cashCollected;
    const balance = udhariPrev + udhariNew;

    const clientCheck = CommercialSaleSchema.safeParse({
      customerId: form.customerId,
      productId: form.productId,
      deliveredById: form.deliveredById || null,
      qty: form.qty,
      rate: form.rate,
      cashCollected: form.cashCollected || 0,
      udhariPrev: form.udhariPrev || 0,
      date: selectedDate,
    });
    if (!clientCheck.success) {
      setError(firstError(clientCheck.error));
      return;
    }

    const fd = new FormData();
    fd.append("customerId", form.customerId);
    fd.append("productId", form.productId);
    fd.append("qty", String(qty));
    fd.append("rate", String(rate));
    fd.append("amount", String(amount));
    fd.append("cashCollected", String(cashCollected));
    fd.append("udhariNew", String(udhariNew));
    fd.append("udhariPrev", String(udhariPrev));
    fd.append("balance", String(balance));
    fd.append("date", selectedDate);
    fd.append("addedById", userId);
    fd.append("deliveredById", form.deliveredById);

    startTransition(async () => {
      const result = await createCommercialSale(fd);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.sale) {
        setSales((prev) => [result.sale!, ...prev]);
        setModalOpen(false);
        setForm({
          customerId: "",
          productId: "",
          qty: "1",
          rate: "",
          cashCollected: "",
          udhariPrev: "0",
          remarks: "",
          deliveredById: "",
        });
      }
    });
  }

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Remove Commercial Sale Entry?",
      message: "Are you sure you want to remove this commercial sale entry? This will update accounting balances.",
      confirmText: "Remove Entry",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    const fd = new FormData();
    fd.append("id", id);
    startTransition(async () => {
      const result = await deleteCommercialSale(fd);
      if (result.success) setSales((prev) => prev.filter((s) => s.id !== id));
    });
  }

  const filteredSales = useMemo(() => {
    return combinedSales.filter(
      (s) => new Date(s.date).toDateString() === new Date(selectedDate).toDateString()
    );
  }, [combinedSales, selectedDate]);

  // Cylinder Filtering Logic
  const filteredCylCustomers = useMemo(() => {
    return customers.filter((c) => {
      const matchSearch =
        c.name.toLowerCase().includes(cylinderSearch.toLowerCase()) ||
        (c.customerCode && c.customerCode.toLowerCase().includes(cylinderSearch.toLowerCase()));

      if (!matchSearch) return false;

      if (cylinderFilterStatus === "PENDING") {
        const totalDelivered = c.deliveries?.reduce((acc, d) => acc + d.deliveredQty, 0) || 0;
        const totalReturned = c.deliveries?.reduce((acc, d) => acc + d.returnedQty, 0) || 0;
        return totalDelivered - totalReturned > 0;
      }
      return true;
    });
  }, [customers, cylinderSearch, cylinderFilterStatus]);

  // If selected Customer is not in filtered list, auto-select first from filtered list
  useMemo(() => {
    if (selectedCylCustomer && !filteredCylCustomers.some((c) => c.id === selectedCylCustomer.id)) {
      setSelectedCylCustomer(filteredCylCustomers[0] || null);
    }
  }, [filteredCylCustomers, selectedCylCustomer]);

  // Selected customer deliveries filtered by Date Range
  const filteredCylDeliveries = useMemo(() => {
    if (!selectedCylCustomer) return [];
    let list = selectedCylCustomer.deliveries || [];

    if (cylDateFrom) {
      const fromTime = new Date(cylDateFrom).getTime();
      list = list.filter((d) => new Date(d.date).getTime() >= fromTime);
    }
    if (cylDateTo) {
      const toTime = new Date(cylDateTo).getTime() + 86400000;
      list = list.filter((d) => new Date(d.date).getTime() <= toTime);
    }

    return list;
  }, [selectedCylCustomer, cylDateFrom, cylDateTo]);

  // Selected Customer Cylinder stats
  const selectedCylStats = useMemo(() => {
    let delivered = 0;
    let returned = 0;
    filteredCylDeliveries.forEach((d) => {
      delivered += d.deliveredQty;
      returned += d.returnedQty;
    });
    return {
      delivered,
      returned,
      pending: Math.max(0, delivered - returned),
    };
  }, [filteredCylDeliveries]);

  // Overall Cylinder stats across ALL commercial accounts matching Date filters
  const overallCylStats = useMemo(() => {
    let delivered = 0;
    let returned = 0;
    customers.forEach((c) => {
      c.deliveries?.forEach((d) => {
        const dDate = new Date(d.date).toISOString().split("T")[0];
        if (cylDateFrom && dDate < cylDateFrom) return;
        if (cylDateTo && dDate > cylDateTo) return;
        delivered += d.deliveredQty;
        returned += d.returnedQty;
      });
    });
    return {
      delivered,
      returned,
      pending: Math.max(0, delivered - returned),
    };
  }, [customers, cylDateFrom, cylDateTo]);

  // Chronological running balance helper
  const deliveriesWithRunningBalance = useMemo(() => {
    if (filteredCylDeliveries.length === 0) return [];
    // Sort chronologically ascending to calculate running balance correctly
    const sorted = [...filteredCylDeliveries].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    let running = 0;
    const mapped = sorted.map((d) => {
      running += d.deliveredQty - d.returnedQty;
      return { ...d, runningPending: running };
    });

    // Return descending for UI presentation
    return mapped.reverse();
  }, [filteredCylDeliveries]);

  // PDF Export logic for Customer Cylinders Statement (opens Preview & Customization Studio)
  async function handleExportCylinderPDF() {
    if (!selectedCylCustomer) return;
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Customer Cylinder Statement - ${selectedCylCustomer.name}`,
      subtitle: `Consumer No: ${selectedCylCustomer.customerCode ?? "N/A"} | Phone: ${selectedCylCustomer.phone}`,
      filename: `cylinders_${selectedCylCustomer.name.replace(/\s+/g, "_")}.pdf`,
      orientation: "portrait",
      accentColor: [79, 70, 229],
      kpis: [
        { label: "Total Refills Delivered", value: `${selectedCylStats.delivered} pcs`, tone: "info" },
        { label: "Total Empty Returned", value: `${selectedCylStats.returned} pcs`, tone: "positive" },
        { label: "Pending Liability", value: `${selectedCylStats.pending} pcs`, tone: "warning" },
      ],
      sections: [
        {
          kind: "keyValue",
          heading: "Customer Details",
          pairs: [
            { label: "Customer Name", value: selectedCylCustomer.name },
            { label: "Type", value: selectedCylCustomer.type },
            { label: "Consumer Code", value: selectedCylCustomer.customerCode ?? "N/A" },
            { label: "Phone", value: selectedCylCustomer.phone },
            { label: "Address", value: selectedCylCustomer.address ?? "No address recorded" },
          ],
          columns: 2,
        },
        {
          kind: "table",
          heading: "Cylinder Delivery & Return Log",
          head: [["Date", "Product", "Delivered", "Returned", "Pending Change", "Delivery Boy", "Status/Notes"]],
          body: [...deliveriesWithRunningBalance].map((d) => [
            new Date(d.date).toLocaleDateString("en-IN"),
            d.product?.name ?? "Cylinder",
            pdfInt(d.deliveredQty),
            pdfInt(d.returnedQty),
            pdfInt(d.deliveredQty - d.returnedQty),
            d.deliveredBy?.name ?? "-",
            d.notes || d.status || "DELIVERED",
          ]),
          foot: [[
            "TOTAL",
            "",
            pdfInt(selectedCylStats.delivered),
            pdfInt(selectedCylStats.returned),
            pdfInt(selectedCylStats.pending),
            "",
            "",
          ]],
          columnStyles: {
            2: { halign: "right" },
            3: { halign: "right" },
            4: { halign: "right", fontStyle: "bold" },
          },
        },
      ],
      signatures: ["Customer Sign", "Authorized Signatory"],
    });
  }

  async function handleExportCylinderExcel() {
    if (!selectedCylCustomer) return;
    await exportSheetsToExcel(`Cylinders_${selectedCylCustomer.name.replace(/\s+/g, "_")}.xlsx`, [
      {
        name: "Cylinder Statement",
        title: `Customer Cylinder Statement - ${selectedCylCustomer.name}`,
        subtitle: `Phone: ${selectedCylCustomer.phone} | Code: ${selectedCylCustomer.customerCode ?? "N/A"}`,
        orientation: "landscape",
        kpis: [
          { label: "Refills Delivered", value: selectedCylStats.delivered, type: "int" },
          { label: "Empty Returned", value: selectedCylStats.returned, type: "int" },
          { label: "Pending Liability", value: selectedCylStats.pending, type: "int" },
        ],
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Product", key: "product", type: "text" },
          { header: "Delivered Qty", key: "deliveredQty", type: "int", sumTotal: true },
          { header: "Returned Qty", key: "returnedQty", type: "int", sumTotal: true },
          { header: "Pending Change", key: "pendingChange", type: "int", sumTotal: true },
          { header: "Delivery Boy", key: "deliveredBy", type: "text" },
          { header: "Status / Notes", key: "notes", type: "text", wrap: true, width: 28 },
        ],
        rows: deliveriesWithRunningBalance.map((d) => ({
          date: new Date(d.date).toLocaleDateString("en-IN"),
          product: d.product?.name ?? "Cylinder",
          deliveredQty: d.deliveredQty,
          returnedQty: d.returnedQty,
          pendingChange: d.deliveredQty - d.returnedQty,
          deliveredBy: d.deliveredBy?.name ?? "",
          notes: d.notes || d.status || "DELIVERED",
        })),
      },
    ]);
  }

  async function handleExportCommercialSalesPDF() {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Commercial Sales Ledger",
      subtitle: `Date: ${formatDate(selectedDate)} (${filteredSales.length} sales)`,
      filename: `Commercial_Sales_${selectedDate}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Sales", value: pdfInt(filteredSales.length), tone: "info" },
        { label: "Total Amount", value: pdfCurrency(filteredSales.reduce((s: number, x: any) => s + x.amount, 0)), tone: "neutral" },
        { label: "Cash Collected", value: pdfCurrency(filteredSales.reduce((s: number, x: any) => s + x.cashCollected, 0)), tone: "positive" },
        { label: "New Udhari", value: pdfCurrency(filteredSales.reduce((s: number, x: any) => s + x.udhariNew, 0)), tone: "warning" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Customer", "Product", "Qty", "Rate", "Amount", "Cash", "New Udhari", "Balance", "Channel / Boy"]],
          body: filteredSales.map((s: any) => [
            s.customer.name,
            s.product.name,
            pdfInt(s.qty),
            pdfCurrency(s.rate),
            pdfCurrency(s.amount),
            pdfCurrency(s.cashCollected),
            pdfCurrency(s.udhariNew),
            pdfCurrency(s.balance),
            s.isOfficeSale ? "Office Invoice" : s.deliveredBy?.name || "Delivery",
          ]),
          foot: [[
            "TOTAL",
            "",
            pdfInt(filteredSales.reduce((sum: number, s: any) => sum + s.qty, 0)),
            "",
            pdfCurrency(filteredSales.reduce((sum: number, s: any) => sum + s.amount, 0)),
            pdfCurrency(filteredSales.reduce((sum: number, s: any) => sum + s.cashCollected, 0)),
            pdfCurrency(filteredSales.reduce((sum: number, s: any) => sum + s.udhariNew, 0)),
            pdfCurrency(filteredSales.reduce((sum: number, s: any) => sum + s.balance, 0)),
            "",
          ]],
          columnStyles: {
            2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" },
            5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" },
          },
        },
      ],
    });
  }

  async function handleExportCommercialSalesExcel() {
    await exportSheetsToExcel(`Commercial_Sales_${selectedDate}.xlsx`, [
      {
        name: "Commercial Sales",
        title: `Commercial Sales Ledger - ${formatDate(selectedDate)}`,
        orientation: "landscape",
        columns: [
          { header: "Customer", key: "customer", type: "text", width: 24 },
          { header: "Product", key: "product", type: "text", width: 22 },
          { header: "Qty", key: "qty", type: "int", sumTotal: true },
          { header: "Rate", key: "rate", type: "currency" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          { header: "Cash Collected", key: "cash", type: "currency", sumTotal: true },
          { header: "New Udhari", key: "udhari", type: "currency", sumTotal: true },
          { header: "Balance", key: "balance", type: "currency", sumTotal: true },
          { header: "Channel / Delivery Boy", key: "channel", type: "text" },
        ],
        rows: filteredSales.map((s: any) => ({
          customer: s.customer.name,
          product: s.product.name,
          qty: s.qty,
          rate: s.rate,
          amount: s.amount,
          cash: s.cashCollected,
          udhari: s.udhariNew,
          balance: s.balance,
          channel: s.isOfficeSale ? "Office Invoice" : s.deliveredBy?.name || "Delivery",
        })),
      },
    ]);
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5 pb-8">
      {/* Unified Segmented Tab Selector */}
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Commercial Sales" />
      ) : (
        <div>
          <PageTabs
            tabs={[
              ...(isTabAllowed("sales")
                ? [{
                    id: "sales" as const,
                    label: "Sales Operations",
                    icon: <ShoppingCart className="w-4 h-4" />,
                  }]
                : []),
              ...(isTabAllowed("cylinders")
                ? [{
                    id: "cylinders" as const,
                    label: "Customer Cylinder Info",
                    icon: <Users className="w-4 h-4" />,
                  }]
                : []),
            ] as PageTabItem<TabType>[]}
            activeTab={(effectiveTab ?? "sales") as TabType}
            onChange={(id) => setActiveTab(id)}
          />
        </div>
      )}

      {!noTabsPermitted && effectiveTab === "sales" ? (
        <>
          {/* Date + Totals bar */}
          <div
            className="flex flex-col md:flex-row md:items-center justify-between bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-4 gap-4"
            style={{ borderTopWidth: "2px", borderTopColor: "#2563EB" }}
          >
            <div className="flex items-center gap-5 flex-wrap">
              <div className="flex flex-col gap-1">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Sale Date
                </label>
                <CalendarPicker value={selectedDate} onChange={setSelectedDate} />
              </div>
              <div className="pl-5 border-l border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Deliveries Logged
                </p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {filteredSales.length}
                </p>
              </div>
              <div className="pl-5 border-l border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Total Day Sales
                </p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(dayTotal)}
                </p>
              </div>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 h-9 bg-blue-600 hover:bg-blue-700 text-white px-4 rounded-md text-xs font-semibold transition-colors cursor-pointer self-stretch md:self-auto"
              >
                <Plus className="w-3.5 h-3.5" /> Log Commercial Sale
              </button>
            )}
          </div>

          {/* Sales Table / Cards */}
          <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Sales Ledger Statement
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {formatDate(selectedDate)}
                </p>
              </div>
              <ExportActions
                onExportPDF={handleExportCommercialSalesPDF}
                onExportExcel={handleExportCommercialSalesExcel}
                disabled={filteredSales.length === 0}
              />
            </div>

            {/* MOBILE STACKED CARDS (<768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSales.length === 0 ? (
                <div className="px-6 py-12 text-center text-slate-400">
                  <ShoppingCart className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="font-semibold text-slate-700 dark:text-slate-200 text-xs">
                    No Sales Documented
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    No commercial invoices recorded for chosen date.
                  </p>
                </div>
              ) : (
                filteredSales.map((s: any) => (
                  <div key={`mob-sale-${s.id}`} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white text-sm">
                          {s.customer.name}
                        </p>
                        <div className="mt-1">
                          <ErpStatusChip
                            status={s.isOfficeSale ? "UNPUNCHED" : "LOADED"}
                            label={s.isOfficeSale ? "Office Invoice" : "Mobile Delivery"}
                          />
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white text-sm block">
                          {formatCurrency(s.amount)}
                        </span>
                        <span className="text-[11px] font-mono bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-500/30 font-semibold px-2 py-0.5 rounded inline-block mt-0.5">
                          {s.qty} {s.product.name} @ ₹{s.rate}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 text-center text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 font-medium block">Cash</span>
                        <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(s.cashCollected)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-medium block">New Udhari</span>
                        <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                          {formatCurrency(s.udhariNew)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-medium block">Balance</span>
                        <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                          {formatCurrency(s.balance)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                      <span>Delivered By: {s.deliveredBy?.name || "Office/Staff"}</span>
                      {canEdit && s.isOfficeSale && (
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id)}
                          className="text-rose-600 dark:text-rose-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* DESKTOP TABLE VIEW (>=768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                    <th className="px-4 py-3 text-left">Customer</th>
                    <th className="px-4 py-3 text-left">Product</th>
                    <th className="px-4 py-3 text-left">Delivered By</th>
                    <th className="px-4 py-3 text-center">Qty</th>
                    <th className="px-4 py-3 text-right">Rate</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Cash</th>
                    <th className="px-4 py-3 text-right">Udhari (New)</th>
                    <th className="px-4 py-3 text-right">Udhari (Prev)</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    {canEdit && <th className="px-4 py-3 text-center">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? 11 : 10} className="px-6 py-16 text-center">
                        <div className="w-12 h-12 bg-slate-50 dark:bg-slate-800 rounded-md flex items-center justify-center mx-auto mb-3 border border-slate-200 dark:border-slate-700">
                          <ShoppingCart className="w-6 h-6 text-slate-400" />
                        </div>
                        <p className="font-semibold text-slate-800 dark:text-slate-100 text-xs">
                          No Sales Documented
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                          There are no commercial invoices recorded for the chosen date.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((s: any) => (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {s.customer.name}
                          </div>
                          <div className="mt-1">
                            <ErpStatusChip
                              status={s.isOfficeSale ? "UNPUNCHED" : "LOADED"}
                              label={s.isOfficeSale ? "Office Invoice" : "Mobile Delivery"}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200 font-medium">
                          {s.product.name}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-medium">
                          {s.deliveredBy?.name || "Office/Staff"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-500/30 font-mono font-semibold text-xs px-2 py-0.5 rounded">
                            {s.qty}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300 font-mono tabular-nums font-medium">
                          {formatCurrency(s.rate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatCurrency(s.amount)}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400 font-mono tabular-nums font-semibold">
                          {formatCurrency(s.cashCollected)}
                        </td>
                        <td className="px-4 py-3 text-right text-amber-600 dark:text-amber-400 font-mono tabular-nums font-semibold">
                          {formatCurrency(s.udhariNew)}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {formatCurrency(s.udhariPrev)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                          {formatCurrency(s.balance)}
                        </td>
                        {canEdit && (
                          <td className="px-4 py-3 text-center">
                            {s.isOfficeSale ? (
                              <button
                                type="button"
                                onClick={() => handleDelete(s.id)}
                                title="Delete entry"
                                className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <ErpStatusChip status="LOADED" label="App Sync" />
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                  {filteredSales.length > 0 && (
                    <tr className="bg-slate-50/70 dark:bg-slate-900/60 font-semibold text-slate-800 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800">
                      <td
                        colSpan={5}
                        className="px-4 py-3 text-right text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400"
                      >
                        Total Day Summary
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCurrency(filteredSales.reduce((a, s) => a + s.amount, 0))}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                        {formatCurrency(filteredSales.reduce((a, s) => a + s.cashCollected, 0))}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                        {formatCurrency(filteredSales.reduce((a, s) => a + s.udhariNew, 0))}
                      </td>
                      <td className="px-4 py-3"></td>
                      <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                        {formatCurrency(filteredSales.reduce((a, s) => a + s.balance, 0))}
                      </td>
                      {canEdit && <td></td>}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Tab 2: Cylinder Directory and ledger statement */
        <div className="space-y-4">
          {/* Cylinder Analytics Cards Panel */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ErpMiniStatTile
              label="Total Cylinders Delivered"
              value={`${overallCylStats.delivered} pcs`}
              subtext="Refills dispatched to clients"
              icon={<ArrowUpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
              accentColor="#2563EB"
            />
            <ErpMiniStatTile
              label="Total Empty Returned"
              value={`${overallCylStats.returned} pcs`}
              subtext="Empty cylinders recovered back"
              icon={<ArrowDownCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
              accentColor="#10B981"
            />
            <ErpMiniStatTile
              label="Total Empty Pending"
              value={`${overallCylStats.pending} pcs`}
              subtext="Cylinder liabilities outstanding"
              icon={<AlertCircle className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
              accentColor="#7C3AED"
            />
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            {/* Left directory panel */}
            <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Account Selection
                </h3>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    value={cylinderSearch}
                    onChange={(e) => setCylinderSearch(e.target.value)}
                    placeholder="Search by name or connection code..."
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
                <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setCylinderFilterStatus("ALL")}
                    className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                      cylinderFilterStatus === "ALL"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    All Accounts
                  </button>
                  <button
                    type="button"
                    onClick={() => setCylinderFilterStatus("PENDING")}
                    className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                      cylinderFilterStatus === "PENDING"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    Pending Empties
                  </button>
                </div>
              </div>

              {/* Customer Directory List */}
              <div className="overflow-y-auto max-h-[450px] min-h-[300px] divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCylCustomers.map((c) => {
                  const isSelected = selectedCylCustomer?.id === c.id;
                  const totalDelivered = c.deliveries?.reduce((acc, d) => acc + d.deliveredQty, 0) || 0;
                  const totalReturned = c.deliveries?.reduce((acc, d) => acc + d.returnedQty, 0) || 0;
                  const pending = totalDelivered - totalReturned;

                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => {
                        setSelectedCylCustomer(c);
                        setCylDateFrom("");
                        setCylDateTo("");
                      }}
                      className={`w-full px-4 py-3 flex items-center justify-between text-left border-l-2 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-blue-50/60 dark:bg-blue-500/10 border-l-blue-600"
                          : "border-l-transparent hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-md flex items-center justify-center font-semibold text-xs flex-shrink-0 bg-slate-900 dark:bg-slate-800 text-white">
                          {c.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="overflow-hidden">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {c.name}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                            #{c.customerCode || "NO CODE"}
                          </p>
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0 pl-2">
                        {pending > 0 ? (
                          <ErpStatusChip status="VERIFIED_BY_GODOWN" label={`${pending} pending`} />
                        ) : (
                          <ErpStatusChip status="CONFIRMED" label="Settled" />
                        )}
                      </div>
                    </button>
                  );
                })}
                {filteredCylCustomers.length === 0 && (
                  <div className="px-4 py-16 text-center text-slate-400">
                    <User className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="font-semibold text-slate-700 dark:text-slate-200 text-xs">
                      No Profiles Found
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Right detailed timeline */}
            <div className="lg:col-span-2 bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden min-h-[500px]">
              {!selectedCylCustomer ? (
                <div className="flex flex-col items-center justify-center flex-1 py-28 text-center text-slate-400 px-6">
                  <ShoppingCart className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
                  <h4 className="font-semibold text-slate-700 dark:text-slate-200 text-sm">
                    No Profile Selected
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    Select a commercial customer from the directory to review detailed cylinder logs.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col flex-1">
                  <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-md flex items-center justify-center font-bold text-sm bg-blue-600 text-white shrink-0">
                        {selectedCylCustomer.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-900 dark:text-white text-sm sm:text-base">
                          {selectedCylCustomer.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap text-xs text-slate-500 dark:text-slate-400 font-mono">
                          <span className="flex items-center gap-1">
                            <Hash className="w-3 h-3" />
                            {selectedCylCustomer.customerCode || "No Code"}
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <Phone className="w-3 h-3" />
                            {selectedCylCustomer.phone}
                          </span>
                        </div>
                      </div>
                    </div>
                    <ExportActions
                      onExportPDF={handleExportCylinderPDF}
                      onExportExcel={handleExportCylinderExcel}
                      pdfLabel="Cylinder Statement PDF"
                      excelLabel="Statement Excel"
                    />
                  </div>

                  {/* Summary row */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30">
                    <div className="bg-white dark:bg-slate-900 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 text-center">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Refills Delivered
                      </span>
                      <p className="text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                        {selectedCylStats.delivered} pcs
                      </p>
                    </div>
                    <div className="bg-white dark:bg-slate-900 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 text-center">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Empty Returned
                      </span>
                      <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {selectedCylStats.returned} pcs
                      </p>
                    </div>
                    <div className="bg-white dark:bg-slate-900 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 text-center">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Pending Liability
                      </span>
                      <p className="text-lg font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400 mt-0.5">
                        {selectedCylStats.pending} pcs
                      </p>
                    </div>
                  </div>

                  {/* Date Filter */}
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <Calendar className="w-4 h-4 text-slate-400" />
                      Filter By Date
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <DateRangePicker
                        dateFrom={cylDateFrom}
                        dateTo={cylDateTo}
                        onChange={(from, to) => {
                          setCylDateFrom(from);
                          setCylDateTo(to);
                        }}
                        align="right"
                      />
                      {(cylDateFrom || cylDateTo) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCylDateFrom("");
                            setCylDateTo("");
                          }}
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium ml-1 cursor-pointer"
                        >
                          Clear Date
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Timeline logs */}
                  <div className="overflow-y-auto max-h-[380px] p-4 sm:p-5 bg-slate-50/40 dark:bg-slate-900/20">
                    {deliveriesWithRunningBalance.length === 0 ? (
                      <div className="text-center py-14 text-slate-400">
                        <FileText className="w-9 h-9 mx-auto mb-2 opacity-40" />
                        <p className="font-semibold text-slate-700 dark:text-slate-200 text-xs">
                          No Deliveries Found
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          No delivery records match the selected dates.
                        </p>
                      </div>
                    ) : (
                      <div className="relative border-l-2 border-slate-200 dark:border-slate-800 ml-3 pl-5 space-y-3">
                        {deliveriesWithRunningBalance.map((d) => {
                          const netChange = d.deliveredQty - d.returnedQty;
                          return (
                            <div key={d.id} className="relative">
                              <span className="absolute -left-[27px] top-2 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 bg-blue-600" />

                              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-medium px-2 py-0.5 rounded border bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700">
                                      {d.product?.name ?? "Cylinder"}
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-400">
                                      {formatDate(d.date)}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-4 mt-2">
                                    <div>
                                      <p className="text-[10px] text-slate-400">Delivered</p>
                                      <p className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                                        {d.deliveredQty} pcs
                                      </p>
                                    </div>
                                    <div className="pl-4 border-l border-slate-200 dark:border-slate-800">
                                      <p className="text-[10px] text-slate-400">Returned</p>
                                      <p className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                                        {d.returnedQty} pcs
                                      </p>
                                    </div>
                                    <div className="pl-4 border-l border-slate-200 dark:border-slate-800">
                                      <p className="text-[10px] text-slate-400">Change</p>
                                      <p
                                        className={`text-xs font-mono font-semibold ${
                                          netChange > 0
                                            ? "text-violet-600 dark:text-violet-400"
                                            : netChange < 0
                                            ? "text-emerald-600 dark:text-emerald-400"
                                            : "text-slate-400"
                                        }`}
                                      >
                                        {netChange > 0 ? `+${netChange}` : netChange}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                      Handled by {d.deliveredBy?.name || "Delivery Staff"}
                                    </span>
                                    {d.notes && (
                                      <span className="text-[10px] text-slate-400 italic">
                                        Note: {d.notes}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="text-right border-t md:border-t-0 border-slate-100 dark:border-slate-800 pt-2 md:pt-0 flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-1.5">
                                  <ErpStatusChip
                                    status={d.status || "DELIVERED"}
                                    label={d.status || "DELIVERED"}
                                  />
                                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                    Pending: {d.runningPending} pcs
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Sale Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Commercial Sale Record"
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Customer Account *
              </label>
              <select
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                required
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Product Refill *
              </label>
              <select
                value={form.productId}
                onChange={(e) => handleRateFromProduct(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                required
              >
                <option value="">Select product...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (₹{p.saleRate})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Delivered By (Delivery Boy)
            </label>
            <select
              value={form.deliveredById}
              onChange={(e) => setForm({ ...form, deliveredById: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">Select delivery boy...</option>
              {deliveryBoys.map((db) => (
                <option key={db.id} value={db.id}>
                  {db.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Quantity *
              </label>
              <input
                type="number"
                min="1"
                value={form.qty}
                onChange={(e) => setForm({ ...form, qty: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Rate (₹) *
              </label>
              <input
                type="number"
                min="0"
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Cash Collected (₹)
              </label>
              <input
                type="number"
                min="0"
                value={form.cashCollected}
                onChange={(e) => setForm({ ...form, cashCollected: e.target.value })}
                placeholder="0"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>
          {form.qty && form.rate && (
            <div className="bg-slate-50/70 dark:bg-slate-900/60 rounded-md p-3.5 border border-slate-200 dark:border-slate-800 text-xs font-medium space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Gross Invoice Amount:</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatCurrency(Number(form.qty) * Number(form.rate))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Outstanding Liability (Udhari):</span>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                  {formatCurrency(
                    Math.max(
                      0,
                      Number(form.qty) * Number(form.rate) - (Number(form.cashCollected) || 0)
                    )
                  )}
                </span>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isPending ? "Saving..." : "Save Sale"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
