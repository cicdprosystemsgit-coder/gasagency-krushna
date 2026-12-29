"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Plus, FileText, Eye, Trash2, Download, Building2, Phone, MapPin, Receipt, CheckCircle, AlertCircle, IndianRupee, Percent } from "lucide-react";
import { createGstInvoice } from "@/app/actions/gst-invoicing";
import { GstInvoiceSchema } from "@/lib/validation/gst";
import { firstError } from "@/lib/validation/common";
import { generateGstInvoicePDF } from "@/lib/generateGstInvoicePDF";
import type { Customer, Product } from "@/generated/prisma";
import { createCustomer } from "@/app/actions/customers";
import { createProduct } from "@/app/actions/products";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Invoice {
  id: string;
  date: Date | string;
  invoiceNo: string;
  customerId: string;
  items: unknown;
  subtotal: number;
  gstAmount: number;
  total: number;
  status: string;
}

interface InvoiceItem {
  productId: string;
  productName: string;
  hsnCode?: string;
  gstRate: number;      // Item-level GST % directly connected to product
  qty: number;
  rate: number;         // Taxable unit price
  amount: number;       // Taxable value = qty * rate
  cgstAmount?: number;  // amount * (gstRate / 200)
  sgstAmount?: number;  // amount * (gstRate / 200)
  totalAmount?: number; // amount + cgstAmount + sgstAmount
}

export interface AgencyInfo {
  name: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  gstin: string;
}

interface GstInvoicingClientProps {
  initialInvoices: Invoice[];
  customers: Customer[];
  products: Product[];
  agencyInfo: AgencyInfo;
  stockMap?: Record<string, { officeStock: number; godownStock: number }>;
  readonly?: boolean;
}

function computeLineTaxes(qty: number, rate: number, gstRate: number) {
  const safeQty = Math.max(0, qty);
  const safeRate = Math.max(0, rate);
  const safeGst = Math.max(0, gstRate);
  const amount = Number((safeQty * safeRate).toFixed(2));
  const cgstAmount = Number(((amount * (safeGst / 2)) / 100).toFixed(2));
  const sgstAmount = Number(((amount * (safeGst / 2)) / 100).toFixed(2));
  const totalAmount = Number((amount + cgstAmount + sgstAmount).toFixed(2));
  return { amount, cgstAmount, sgstAmount, totalAmount };
}

// ─── Component ────────────────────────────────────────────────────────────────

export function GstInvoicingClient({
  initialInvoices,
  customers,
  products,
  agencyInfo,
  stockMap = {},
  readonly = false,
}: GstInvoicingClientProps) {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [modalOpen, setModalOpen] = useState(false);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ customerId: "", date: new Date().toISOString().slice(0, 10) });
  const [customerSearch, setCustomerSearch] = useState("");
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [items, setItems] = useState<InvoiceItem[]>([
    { productId: "", productName: "", hsnCode: "", gstRate: 5, qty: 1, rate: 0, amount: 0, cgstAmount: 0, sgstAmount: 0, totalAmount: 0 },
  ]);

  const [localCustomers, setLocalCustomers] = useState(customers);
  const [localProducts, setLocalProducts] = useState(products);

  const [quickCustomerModal, setQuickCustomerModal] = useState(false);
  const [quickProductModal, setQuickProductModal] = useState(false);
  const [quickCustomerForm, setQuickCustomerForm] = useState({ name: "", phone: "", address: "", type: "DOMESTIC", email: "", customerCode: "" });
  const [quickProductForm, setQuickProductForm] = useState({ name: "", unitCost: "", saleRate: "", margin: "", isCylinder: "false", hsnCode: "", gstRate: "5" });
  const [quickError, setQuickError] = useState("");
  const [pendingItemIndex, setPendingItemIndex] = useState<number | null>(null);

  const searchWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(event.target as Node)) {
        setIsSearchDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    const cost = parseFloat(quickProductForm.unitCost) || 0;
    const rate = parseFloat(quickProductForm.saleRate) || 0;
    const computed = rate - cost;
    const computedStr = computed > 0 ? String(Number(computed.toFixed(2))) : "0";
    if (quickProductForm.margin !== computedStr) {
      setQuickProductForm((prev) => ({ ...prev, margin: computedStr }));
    }
  }, [quickProductForm.unitCost, quickProductForm.saleRate]);


  function handleQuickCustomerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setQuickError("");
    if (!quickCustomerForm.name.trim()) { setQuickError("Name is required"); return; }
    if (!quickCustomerForm.phone.trim()) { setQuickError("Phone is required"); return; }

    const fd = new FormData();
    fd.append("name", quickCustomerForm.name);
    fd.append("phone", quickCustomerForm.phone);
    if (quickCustomerForm.address) fd.append("address", quickCustomerForm.address);
    fd.append("type", quickCustomerForm.type);
    if (quickCustomerForm.email) fd.append("email", quickCustomerForm.email);
    if (quickCustomerForm.customerCode) fd.append("customerCode", quickCustomerForm.customerCode);

    startTransition(async () => {
      const res = await createCustomer(fd);
      if (res.error) { setQuickError(res.error); return; }
      if (res.customer) {
        const newCust = res.customer as any;
        setLocalCustomers(prev => [...prev, newCust]);
        setForm(prev => ({ ...prev, customerId: newCust.id }));
        setQuickCustomerModal(false);
        setQuickCustomerForm({ name: "", phone: "", address: "", type: "DOMESTIC", email: "", customerCode: "" });
      }
    });
  }

  function handleQuickProductSubmit(e: React.FormEvent) {
    e.preventDefault();
    setQuickError("");
    if (!quickProductForm.name.trim()) { setQuickError("Product name is required"); return; }

    const fd = new FormData();
    fd.append("name", quickProductForm.name);
    fd.append("unitCost", quickProductForm.unitCost || "0");
    fd.append("saleRate", quickProductForm.saleRate || "0");
    fd.append("margin", quickProductForm.margin || "0");
    fd.append("isCylinder", quickProductForm.isCylinder);
    fd.append("hsnCode", quickProductForm.hsnCode);
    fd.append("gstRate", quickProductForm.gstRate || "5");

    startTransition(async () => {
      const res = await createProduct(fd);
      if (res.error) { setQuickError(res.error); return; }
      if (res.product) {
        const newProd = res.product as any;
        setLocalProducts(prev => [...prev, newProd]);
        if (pendingItemIndex !== null) {
          setItems((prev) => {
            const updated = [...prev];
            const curQty = updated[pendingItemIndex].qty || 1;
            const pGst = Number(newProd.gstRate ?? 5);
            const pRate = Number(newProd.saleRate) || 0;
            const taxCalcs = computeLineTaxes(curQty, pRate, pGst);
            updated[pendingItemIndex] = {
              ...updated[pendingItemIndex],
              productId: newProd.id,
              productName: newProd.name,
              hsnCode: newProd.hsnCode || "",
              gstRate: pGst,
              rate: pRate,
              ...taxCalcs,
            };
            return updated;
          });
        }
        setQuickProductModal(false);
        setQuickProductForm({ name: "", unitCost: "", saleRate: "", margin: "", isCylinder: "false", hsnCode: "", gstRate: "5" });
        setPendingItemIndex(null);
      }
    });
  }

  function updateItem(index: number, field: keyof InvoiceItem, value: any) {
    setItems((prev) => {
      const updated = [...prev];
      const current = { ...updated[index], [field]: value };

      if (field === "productId") {
        const p = localProducts.find((prod) => prod.id === value);
        if (p) {
          current.productName = p.name;
          current.hsnCode = p.hsnCode ?? "2711";
          current.gstRate = Number((p as any).gstRate ?? 5);
          current.rate = p.saleRate;
        }
      }

      const qty = Number(current.qty) || 0;
      const rate = Number(current.rate) || 0;
      const gstRate = Number(current.gstRate) || 0;
      const taxCalcs = computeLineTaxes(qty, rate, gstRate);

      updated[index] = {
        ...current,
        ...taxCalcs,
      };
      return updated;
    });
  }

  function addItem() {
    setItems((prev) => [
      ...prev,
      { productId: "", productName: "", hsnCode: "", gstRate: 5, qty: 1, rate: 0, amount: 0, cgstAmount: 0, sgstAmount: 0, totalAmount: 0 },
    ]);
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  const subtotal = Number(items.reduce((a, i) => a + (i.amount || 0), 0).toFixed(2));
  const totalCgst = Number(items.reduce((a, i) => a + (i.cgstAmount ?? (i.amount * (i.gstRate || 0) / 200)), 0).toFixed(2));
  const totalSgst = Number(items.reduce((a, i) => a + (i.sgstAmount ?? (i.amount * (i.gstRate || 0) / 200)), 0).toFixed(2));
  const gstAmount = Number((totalCgst + totalSgst).toFixed(2));
  const total = Number((subtotal + gstAmount).toFixed(2));

  // Check if any item exceeds available office stock
  const hasStockError = items.some((item) => {
    if (!item.productId) return false;
    const officeStock = stockMap[item.productId]?.officeStock ?? null;
    return officeStock !== null && item.qty > officeStock;
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = GstInvoiceSchema.safeParse({
      customerId: form.customerId,
      date: form.date,
      items,
    });
    if (!parsed.success) {
      setError(firstError(parsed.error));
      return;
    }
    if (hasStockError) {
      setError("One or more items exceed available office stock. Please reduce quantities.");
      return;
    }
    const fd = new FormData();
    fd.append("customerId", form.customerId);
    fd.append("date", form.date);
    fd.append("items", JSON.stringify(items));
    fd.append("subtotal", String(subtotal));
    fd.append("gstAmount", String(gstAmount));
    fd.append("total", String(total));

    startTransition(async () => {
      const result = await createGstInvoice(fd);
      if (result.error) { setError(result.error); return; }
      if (result.invoice) {
        setInvoices((prev) => [result.invoice!, ...prev]);
        setModalOpen(false);
        setItems([
          { productId: "", productName: "", hsnCode: "", gstRate: 5, qty: 1, rate: 0, amount: 0, cgstAmount: 0, sgstAmount: 0, totalAmount: 0 },
        ]);
        setForm({ customerId: "", date: new Date().toISOString().slice(0, 10) });
      }
    });
  }

  async function handleDownload(inv: Invoice) {
    setIsDownloading(true);
    try {
      const customer = customers.find((c) => c.id === inv.customerId);
      const invItems = (inv.items as InvoiceItem[]) || [];

      // Calculate taxes per line or split 50/50 of gstAmount
      let cgst = 0;
      let sgst = 0;
      invItems.forEach((it) => {
        const gRate = it.gstRate ?? 5;
        const itemAmt = it.amount || (it.qty * it.rate);
        cgst += it.cgstAmount ?? (itemAmt * (gRate / 200));
        sgst += it.sgstAmount ?? (itemAmt * (gRate / 200));
      });
      if (cgst === 0 && inv.gstAmount > 0) {
        cgst = inv.gstAmount / 2;
        sgst = inv.gstAmount / 2;
      }

      await generateGstInvoicePDF({
        invoiceNo: inv.invoiceNo,
        invoiceDate: formatDate(inv.date),
        agencyName: agencyInfo.name,
        agencyAddress: agencyInfo.address,
        agencyCity: agencyInfo.city,
        agencyState: agencyInfo.state,
        agencyPhone: agencyInfo.phone,
        agencyGstin: agencyInfo.gstin,
        customerName: customer?.name ?? "—",
        customerPhone: customer?.phone ?? "",
        customerAddress: customer?.address ?? "",
        customerCode: customer?.customerCode ?? "",
        items: invItems.map((it) => ({
          productName: it.productName,
          hsnCode: it.hsnCode || "",
          gstRate: it.gstRate ?? 5,
          qty: it.qty,
          rate: it.rate,
          amount: it.amount,
        })),
        subtotal: inv.subtotal,
        cgst: Number(cgst.toFixed(2)),
        sgst: Number(sgst.toFixed(2)),
        totalTax: Number((cgst + sgst).toFixed(2)),
        grandTotal: inv.total,
      });
    } finally {
      setIsDownloading(false);
    }
  }

  const customerName = (id: string) => customers.find((c) => c.id === id)?.name ?? "—";
  const totalTaxableBilled = invoices.reduce((sum, inv) => sum + inv.subtotal, 0);
  const totalGstBilled = invoices.reduce((sum, inv) => sum + inv.gstAmount, 0);
  const totalInvoiceValue = invoices.reduce((sum, inv) => sum + inv.total, 0);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpMiniStatTile
          label="Total Invoices"
          value={invoices.length}
          subtext="GST Tax Registry"
          icon={<FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Taxable Value"
          value={formatCurrency(totalTaxableBilled)}
          subtext="Net of tax"
          icon={<IndianRupee className="w-4 h-4 text-slate-600 dark:text-slate-400" />}
          accentColor="#64748B"
        />
        <ErpMiniStatTile
          label="GST Collected"
          value={formatCurrency(totalGstBilled)}
          subtext="CGST + SGST split"
          icon={<Percent className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor="#D97706"
        />
        <ErpMiniStatTile
          label="Total Billed"
          value={formatCurrency(totalInvoiceValue)}
          subtext="Gross invoice value"
          icon={<Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-slate-900 dark:text-white">
            Tax Invoices (<span className="font-mono tabular-nums">{invoices.length}</span>)
          </span>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
            · Product-Linked GST Compliance (0%, 5%, 12%, 18%, 28%)
          </span>
        </div>
        {!readonly && (
          <button
            type="button"
            onClick={() => { setError(""); setModalOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> New GST Invoice
          </button>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {invoices.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <FileText className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">No invoices yet</p>
              {!readonly && (
                <button type="button" onClick={() => setModalOpen(true)} className="text-blue-600 dark:text-blue-400 text-xs font-semibold underline mt-2 cursor-pointer">
                  Create first invoice
                </button>
              )}
            </div>
          ) : invoices.map((inv) => (
            <div key={`mob-inv-${inv.id}`} className="p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 text-xs">{inv.invoiceNo}</p>
                  <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">{customerName(inv.customerId)}</p>
                  <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">{formatDate(inv.date)}</p>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded font-semibold uppercase tracking-wide bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                  {inv.status}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Taxable</p>
                  <p className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">{formatCurrency(inv.subtotal)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">GST</p>
                  <p className="font-mono tabular-nums font-medium text-amber-600 dark:text-amber-400">{formatCurrency(inv.gstAmount)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Total</p>
                  <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(inv.total)}</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setViewInvoice(inv)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> View
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(inv)}
                  disabled={isDownloading}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Invoice No.</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Date</th>
                <th className="px-4 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Customer</th>
                <th className="px-4 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Taxable Value</th>
                <th className="px-4 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">GST Tax</th>
                <th className="px-4 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Total</th>
                <th className="px-4 py-2.5 text-center font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Status</th>
                <th className="px-4 py-2.5 text-center font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center">
                    <FileText className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
                    <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">No invoices yet</p>
                    {!readonly && (
                      <button type="button" onClick={() => setModalOpen(true)} className="text-blue-600 dark:text-blue-400 text-xs font-semibold underline mt-2 cursor-pointer">
                        Create first invoice
                      </button>
                    )}
                  </td>
                </tr>
              ) : invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <td className="px-4 py-2.5 font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">{inv.invoiceNo}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(inv.date)}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{customerName(inv.customerId)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatCurrency(inv.subtotal)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">{formatCurrency(inv.gstAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatCurrency(inv.total)}</td>
                  <td className="px-4 py-2.5 text-center">
                    <span className="text-[10px] px-2 py-0.5 rounded font-semibold uppercase tracking-wide bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      {inv.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewInvoice(inv)}
                        title="View invoice"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-200 dark:hover:border-blue-800 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(inv)}
                        disabled={isDownloading}
                        title="Download PDF"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Create Invoice Modal ─────────────────────────────────── */}
      {!readonly && (
        <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New GST Invoice" size="xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs font-medium">{error}</div>}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Customer *</label>
                <div ref={searchWrapperRef} className="relative">
                  {form.customerId && localCustomers.find((c) => c.id === form.customerId) ? (
                    (() => {
                      const cust = localCustomers.find((c) => c.id === form.customerId)!;
                      return (
                        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-400 dark:border-emerald-700 rounded-lg p-3 flex justify-between items-start gap-2 transition-all">
                          <div className="space-y-1 min-w-0">
                            <p className="font-semibold text-emerald-950 dark:text-emerald-200 text-xs flex items-center gap-1.5 flex-wrap">
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                              <span>{cust.name}</span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-200 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                                {cust.type}
                              </span>
                            </p>
                            <div className="text-[11px] text-emerald-800 dark:text-emerald-300 space-y-0.5 font-medium">
                              <p className="flex items-center gap-1.5 font-mono tabular-nums"><Phone className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> {cust.phone}</p>
                              {cust.customerCode && <p className="flex items-center gap-1.5 font-mono tabular-nums"><strong>Consumer No:</strong> {cust.customerCode}</p>}
                              {cust.address && <p className="flex items-center gap-1.5"><MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> {cust.address}</p>}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setForm({ ...form, customerId: "" });
                              setCustomerSearch("");
                            }}
                            className="text-[11px] text-emerald-700 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-white font-semibold bg-emerald-100 dark:bg-emerald-900/60 hover:bg-emerald-200 dark:hover:bg-emerald-800 px-2.5 py-1 rounded-md transition-colors border border-emerald-200 dark:border-emerald-700 shrink-0 cursor-pointer"
                          >
                            Change
                          </button>
                        </div>
                      );
                    })()
                  ) : (
                    <div>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={customerSearch}
                            onChange={(e) => {
                              setCustomerSearch(e.target.value);
                              setIsSearchDropdownOpen(true);

                              const query = e.target.value.toLowerCase().trim();
                              if (query) {
                                const exactMatches = localCustomers.filter(
                                  (c) =>
                                    c.name.toLowerCase() === query ||
                                    c.phone === query ||
                                    (c.customerCode && c.customerCode.toLowerCase() === query)
                                );
                                if (exactMatches.length === 1) {
                                  setForm((prev) => ({ ...prev, customerId: exactMatches[0].id }));
                                  setCustomerSearch(exactMatches[0].name);
                                }
                              }
                            }}
                            onFocus={() => setIsSearchDropdownOpen(true)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                const q = customerSearch.toLowerCase().trim();
                                if (q) {
                                  const matches = localCustomers.filter((c) =>
                                    c.name.toLowerCase().includes(q) ||
                                    c.phone.includes(q) ||
                                    (c.customerCode ?? "").toLowerCase().includes(q)
                                  );
                                  if (matches.length > 0) {
                                    setForm((prev) => ({ ...prev, customerId: matches[0].id }));
                                    setCustomerSearch(matches[0].name);
                                    setIsSearchDropdownOpen(false);
                                  }
                                }
                              }
                            }}
                            placeholder="Search by Name, Mobile, or Consumer No..."
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                          />
                          {customerSearch && (
                            <button
                              type="button"
                              onClick={() => setCustomerSearch("")}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickError("");
                            setQuickCustomerModal(true);
                          }}
                          className="px-3 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-md flex items-center justify-center transition-colors font-semibold text-xs shrink-0 cursor-pointer"
                          title="Add new customer"
                        >
                          + Add New
                        </button>
                      </div>

                      {customerSearch && localCustomers.filter((c) => {
                        const q = customerSearch.toLowerCase().trim();
                        return (
                          c.name.toLowerCase().includes(q) ||
                          c.phone.includes(q) ||
                          (c.customerCode ?? "").toLowerCase().includes(q)
                        );
                      }).length === 0 && (
                          <div className="mt-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2 rounded-md">
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 flex-shrink-0" />
                            <span>No customer matches this search query. Please check Consumer Number, Name, or Mobile.</span>
                          </div>
                        )}

                      {isSearchDropdownOpen && (
                        <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-20 divide-y divide-slate-100 dark:divide-slate-800">
                          {localCustomers
                            .filter((c) => {
                              const q = customerSearch.toLowerCase().trim();
                              if (!q) return true;
                              return (
                                c.name.toLowerCase().includes(q) ||
                                c.phone.includes(q) ||
                                (c.customerCode ?? "").toLowerCase().includes(q)
                              );
                            })
                            .slice(0, 10)
                            .map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onMouseDown={(e) => {
                                  // Prevent blur or click-outside from closing before select is registered
                                  e.preventDefault();
                                  setForm({ ...form, customerId: c.id });
                                  setCustomerSearch(c.name);
                                  setIsSearchDropdownOpen(false);
                                }}
                                className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-900 flex items-center justify-between transition-colors cursor-pointer"
                              >
                                <div>
                                  <p className="font-semibold text-slate-900 dark:text-slate-100 text-xs">{c.name}</p>
                                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center gap-3">
                                    <span>{c.phone}</span>
                                    {c.customerCode && <span>Consumer No: {c.customerCode}</span>}
                                  </p>
                                </div>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase">
                                  {c.type}
                                </span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Invoice Date *</label>
                <CalendarPicker
                  value={form.date}
                  onChange={(d) => setForm({ ...form, date: d })}
                  clearable={false}
                  className="w-full"
                />
              </div>
            </div>


            {/* Items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Invoice Items *</label>
                <button type="button" onClick={addItem} className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-semibold text-[11px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                      <th className="px-3 py-2 text-left">Product</th>
                      <th className="px-2 py-2 text-center w-24">HSN/SAC</th>
                      <th className="px-2 py-2 text-center w-16">Qty</th>
                      <th className="px-2 py-2 text-right w-24">Rate (₹)</th>
                      <th className="px-2 py-2 text-right w-24">Taxable</th>
                      <th className="px-2 py-2 text-center w-28">GST %</th>
                      <th className="px-2 py-2 text-right w-28">Total</th>
                      <th className="px-2 py-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((item, i) => {
                      const officeStock = item.productId ? (stockMap[item.productId]?.officeStock ?? null) : null;
                      const godownStock = item.productId ? (stockMap[item.productId]?.godownStock ?? 0) : 0;
                      const isOverStock = officeStock !== null && item.qty > officeStock;
                      return (
                        <tr key={i} className={isOverStock ? "bg-rose-50 dark:bg-rose-950/30" : "bg-white dark:bg-[#0F172A]"}>
                          <td className="px-3 py-2">
                            <div className="flex flex-col gap-1">
                              <div className="flex gap-1">
                                <select
                                  value={item.productId}
                                  onChange={(e) => updateItem(i, "productId", e.target.value)}
                                  className={`flex-1 px-2 py-1.5 border rounded-md text-xs focus:outline-none focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 ${isOverStock ? "border-rose-400 dark:border-rose-700" : "border-slate-200 dark:border-slate-700"
                                    }`}
                                >
                                  <option value="">Select product...</option>
                                  {localProducts.map((p) => {
                                    const pStock = stockMap[p.id]?.officeStock ?? null;
                                    const gRate = (p as { gstRate?: number }).gstRate ?? 5;
                                    return (
                                      <option key={p.id} value={p.id}>
                                        {p.name} (GST: {gRate}%{pStock !== null ? ` · Stock: ${pStock}` : ""})
                                      </option>
                                    );
                                  })}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickError("");
                                    setPendingItemIndex(i);
                                    setQuickProductForm({ name: "", unitCost: "", saleRate: "", margin: "", isCylinder: "false", hsnCode: "", gstRate: "5" });
                                    setQuickProductModal(true);
                                  }}
                                  className="px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md flex items-center justify-center transition-colors font-bold text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                                  title="Add new product"
                                >
                                  +
                                </button>
                              </div>
                              {/* Stock availability badges */}
                              {item.productId && (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {officeStock !== null && (
                                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono tabular-nums ${officeStock === 0
                                        ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                        : isOverStock
                                          ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                                          : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                      }`}>
                                      Office: {officeStock}
                                    </span>
                                  )}
                                  {godownStock > 0 && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono tabular-nums bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                                      Godown: {godownStock}
                                    </span>
                                  )}
                                  {isOverStock && (
                                    <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                      Insufficient stock
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={item.hsnCode ?? ""}
                              onChange={(e) => updateItem(i, "hsnCode", e.target.value)}
                              placeholder="2711"
                              className="w-full px-1.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono text-center focus:outline-none focus:border-blue-600"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number" min="1" value={item.qty}
                              onChange={(e) => updateItem(i, "qty", Number(e.target.value))}
                              className={`w-full px-1.5 py-1.5 border rounded-md text-xs font-mono tabular-nums text-center focus:outline-none ${isOverStock
                                  ? "border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold"
                                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-blue-600"
                                }`}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number" min="0" step="0.01" value={item.rate}
                              onChange={(e) => updateItem(i, "rate", Number(e.target.value))}
                              className="w-full px-1.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums text-right focus:outline-none focus:border-blue-600 font-semibold"
                            />
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200 text-xs">
                            {formatCurrency(item.amount)}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center justify-center gap-1">
                              <select
                                value={item.gstRate}
                                onChange={(e) => updateItem(i, "gstRate", Number(e.target.value))}
                                className="px-1.5 py-1 border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 rounded-md text-xs font-mono font-bold text-blue-900 dark:text-blue-300 focus:outline-none focus:border-blue-600"
                              >
                                {[0, 5, 12, 18, 28].map((rate) => (
                                  <option key={rate} value={rate}>
                                    {rate}%
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400 text-xs">
                            {formatCurrency(item.totalAmount ?? (item.amount * (1 + item.gstRate / 100)))}
                          </td>
                          <td className="px-2 py-2 text-center">
                            {items.length > 1 && (
                              <button type="button" onClick={() => removeItem(i)} className="text-rose-500 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 cursor-pointer">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals preview */}
            <div className="bg-slate-50 dark:bg-slate-900/70 rounded-lg p-4 space-y-2 text-xs border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Taxable Value (Subtotal)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">CGST (Central Tax)</span>
                <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">+{formatCurrency(totalCgst)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">SGST (State Tax)</span>
                <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">+{formatCurrency(totalSgst)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1.5">
                <span className="text-slate-700 dark:text-slate-300 font-semibold">Total GST Tax</span>
                <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">+{formatCurrency(gstAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 dark:border-slate-700 pt-2 mt-1">
                <span className="font-bold text-slate-900 dark:text-white text-sm">Grand Total (Incl. Taxes)</span>
                <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 text-base">{formatCurrency(total)}</span>
              </div>

              {/* Dynamic Slab-wise breakdown */}
              {(() => {
                const slabs = new Map<number, { taxable: number; gst: number }>();
                items.forEach((it) => {
                  if (!it.productId || !it.amount) return;
                  const rate = it.gstRate ?? 5;
                  const cur = slabs.get(rate) || { taxable: 0, gst: 0 };
                  const itemGst = (it.cgstAmount ?? 0) + (it.sgstAmount ?? 0) || (it.amount * rate / 100);
                  slabs.set(rate, {
                    taxable: cur.taxable + it.amount,
                    gst: cur.gst + itemGst,
                  });
                });
                if (slabs.size <= 1) return null;
                return (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <p className="font-semibold text-slate-600 dark:text-slate-300 text-[11px] mb-1">Tax Slab Summary:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from(slabs.entries()).map(([rate, val]) => (
                        <span key={rate} className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300">
                          <strong>{rate}% GST:</strong> Taxable {formatCurrency(val.taxable)} · Tax {formatCurrency(val.gst)}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {hasStockError && (
              <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>One or more items exceed available office stock. Adjust quantities to proceed.</span>
              </div>
            )}
            <div className="flex justify-end gap-2.5 pt-1">
              <button type="button" onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={isPending || hasStockError}
                className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed transition cursor-pointer">
                {isPending ? "Creating..." : "Create Invoice"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── View Invoice Modal (Preview) ─────────────────────────── */}
      <Modal open={!!viewInvoice} onClose={() => setViewInvoice(null)} title="Invoice Preview" size="lg">
        {viewInvoice && (() => {
          const customer = customers.find((c) => c.id === viewInvoice.customerId);
          const invItems = (viewInvoice.items as InvoiceItem[]) || [];
          let cgst = 0;
          let sgst = 0;
          invItems.forEach((it) => {
            const gRate = it.gstRate ?? 5;
            const itemAmt = it.amount || (it.qty * it.rate);
            cgst += it.cgstAmount ?? (itemAmt * (gRate / 200));
            sgst += it.sgstAmount ?? (itemAmt * (gRate / 200));
          });
          if (cgst === 0 && viewInvoice.gstAmount > 0) {
            cgst = viewInvoice.gstAmount / 2;
            sgst = viewInvoice.gstAmount / 2;
          }

          return (
            <div>
              {/* Invoice preview card */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-[#0F172A]">

                {/* Header band */}
                <div className="bg-slate-900 dark:bg-slate-950 border-b border-slate-800 px-5 py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-white font-semibold text-sm leading-tight">{agencyInfo.name || "Gas Agency"}</p>
                      {agencyInfo.address && (
                        <div className="flex items-center gap-1.5 mt-1">
                          <MapPin className="w-3 h-3 text-blue-400 flex-shrink-0" />
                          <p className="text-slate-300 text-[11px]">
                            {[agencyInfo.address, agencyInfo.city, agencyInfo.state].filter(Boolean).join(", ")}
                          </p>
                        </div>
                      )}
                      {agencyInfo.phone && (
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Phone className="w-3 h-3 text-blue-400 flex-shrink-0" />
                          <p className="font-mono tabular-nums text-slate-300 text-[11px]">{agencyInfo.phone}</p>
                        </div>
                      )}
                      {agencyInfo.gstin && (
                        <p className="font-mono text-blue-300 text-[11px] mt-0.5">GSTIN: {agencyInfo.gstin}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-blue-400 font-semibold text-[11px] tracking-widest uppercase">Tax Invoice</p>
                      <p className="text-white font-bold text-base mt-0.5 font-mono tabular-nums">{viewInvoice.invoiceNo}</p>
                      <p className="font-mono tabular-nums text-slate-300 text-[11px] mt-0.5">{formatDate(viewInvoice.date)}</p>
                    </div>
                  </div>
                </div>

                {/* Bill To */}
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-start gap-2">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">Bill To</p>
                      <p className="font-semibold text-slate-900 dark:text-white text-xs">{customer?.name ?? "—"}</p>
                      {customer?.customerCode && (
                        <p className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold text-[11px] mt-0.5">
                          Consumer No: {customer.customerCode}
                        </p>
                      )}
                      {customer?.address && <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">{customer.address}</p>}
                      {customer?.phone && <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400 text-[11px]">Ph: {customer.phone}</p>}
                    </div>
                  </div>
                </div>

                {/* Items table */}
                <div className="px-5 py-3 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 text-left font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">#</th>
                        <th className="py-2 text-left font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">Description</th>
                        <th className="py-2 text-center font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">HSN/SAC</th>
                        <th className="py-2 text-center font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">Qty</th>
                        <th className="py-2 text-right font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">Unit Rate</th>
                        <th className="py-2 text-center font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">GST %</th>
                        <th className="py-2 text-right font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">Taxable Amt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {invItems.map((item, i) => (
                        <tr key={i}>
                          <td className="py-2 font-mono text-slate-400">{i + 1}</td>
                          <td className="py-2 font-medium text-slate-900 dark:text-slate-100">{item.productName}</td>
                          <td className="py-2 text-center font-mono text-slate-500 dark:text-slate-400 text-[11px]">{item.hsnCode || "—"}</td>
                          <td className="py-2 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">{item.qty}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatCurrency(item.rate)}</td>
                          <td className="py-2 text-center">
                            <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              {item.gstRate ?? 5}%
                            </span>
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{formatCurrency(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Tax summary */}
                <div className="px-5 pb-4">
                  <div className="ml-auto w-72 space-y-1.5 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">Taxable Value</span>
                      <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">{formatCurrency(viewInvoice.subtotal)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">CGST (Central Tax)</span>
                      <span className="font-mono tabular-nums font-medium text-amber-600 dark:text-amber-400">{formatCurrency(cgst)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">SGST (State Tax)</span>
                      <span className="font-mono tabular-nums font-medium text-amber-600 dark:text-amber-400">{formatCurrency(sgst)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">Total Tax (GST)</span>
                      <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">{formatCurrency(cgst + sgst)}</span>
                    </div>
                    <div className="flex justify-between py-2 bg-blue-600 rounded-md px-3 mt-2">
                      <span className="font-semibold text-white text-xs">Grand Total</span>
                      <span className="font-mono tabular-nums font-bold text-white text-xs">{formatCurrency(viewInvoice.total)}</span>
                    </div>
                  </div>
                </div>

                {/* Terms footer */}
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">Terms &amp; Conditions</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                    Goods once sold will not be taken back. Subject to local jurisdiction. This is a computer-generated invoice.
                  </p>
                </div>
              </div>

              {/* Download PDF button */}
              <button
                type="button"
                onClick={() => handleDownload(viewInvoice)}
                disabled={isDownloading}
                className="mt-4 w-full flex items-center justify-center gap-2 py-2.5 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {isDownloading ? "Generating PDF…" : "Download PDF"}
              </button>

              {/* Info line */}
              <p className="text-center text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-2 flex items-center justify-center gap-1">
                <Receipt className="w-3 h-3" />
                PDF downloads as &quot;GST_Invoice_{viewInvoice.invoiceNo}.pdf&quot;
              </p>
            </div>
          );
        })()}
      </Modal>

      {/* Quick Add Customer Modal */}
      <Modal open={quickCustomerModal} onClose={() => setQuickCustomerModal(false)} title="Quick Add Customer" size="sm">
        <form onSubmit={handleQuickCustomerSubmit} className="space-y-4">
          {quickError && <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs font-medium">{quickError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Name *</label>
            <input
              type="text"
              required
              value={quickCustomerForm.name}
              onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, name: e.target.value })}
              placeholder="e.g. John Doe"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Phone Number *</label>
            <input
              type="tel"
              required
              value={quickCustomerForm.phone}
              onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, phone: e.target.value })}
              placeholder="e.g. 9876543210"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Customer Type</label>
              <select
                value={quickCustomerForm.type}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, type: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="DOMESTIC">Domestic</option>
                <option value="COMMERCIAL">Commercial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Customer Code</label>
              <input
                type="text"
                value={quickCustomerForm.customerCode}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, customerCode: e.target.value })}
                placeholder="Optional"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Address</label>
            <textarea
              value={quickCustomerForm.address}
              onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, address: e.target.value })}
              placeholder="Optional address details"
              rows={2}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 resize-none"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setQuickCustomerModal(false)}
              className="px-3.5 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-3.5 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
            >
              {isPending ? "Adding..." : "Add Customer"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Product Modal */}
      <Modal open={quickProductModal} onClose={() => setQuickProductModal(false)} title="Quick Add Product" size="sm">
        <form onSubmit={handleQuickProductSubmit} className="space-y-4">
          {quickError && <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-md text-xs font-medium">{quickError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Product Name *</label>
            <input
              type="text"
              required
              value={quickProductForm.name}
              onChange={(e) => setQuickProductForm({ ...quickProductForm, name: e.target.value })}
              placeholder="e.g. 14.2kg Cylinder"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Base Rate (₹)</label>
              <input
                type="number"
                min="0"
                value={quickProductForm.unitCost}
                onChange={(e) => setQuickProductForm({ ...quickProductForm, unitCost: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Sale Rate (₹)</label>
              <input
                type="number"
                min="0"
                value={quickProductForm.saleRate}
                onChange={(e) => setQuickProductForm({ ...quickProductForm, saleRate: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">HSN Code</label>
              <input
                type="text"
                value={quickProductForm.hsnCode}
                onChange={(e) => setQuickProductForm({ ...quickProductForm, hsnCode: e.target.value })}
                placeholder="e.g. 2711"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">GST Rate (%)</label>
              <select
                value={quickProductForm.gstRate}
                onChange={(e) => setQuickProductForm({ ...quickProductForm, gstRate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs font-mono font-bold focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              >
                {[0, 5, 12, 18, 28].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}%
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Margin (₹)</label>
              <input
                type="number"
                min="0"
                value={quickProductForm.margin}
                onChange={(e) => setQuickProductForm({ ...quickProductForm, margin: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-mono tabular-nums bg-slate-100 dark:bg-slate-800/70 cursor-not-allowed opacity-80 font-semibold text-slate-600 dark:text-slate-400 focus:outline-none"
                readOnly
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Is Cylinder?</label>
              <select
                value={quickProductForm.isCylinder}
                onChange={(e) => setQuickProductForm({ ...quickProductForm, isCylinder: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="false">No</option>
                <option value="true">Yes</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setQuickProductModal(false)}
              className="px-3.5 py-2 rounded-md text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-3.5 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
            >
              {isPending ? "Adding..." : "Add Product"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
