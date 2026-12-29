"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { SelectWithAdd, type SelectOption } from "@/components/ui/SelectWithAdd";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  Plus, Receipt, Trash2, Search, CheckCircle2, XCircle, User,
  Building2, Phone, MapPin, Hash, Check, RotateCcw, AlertCircle, Clock, Calendar,
  PackageX, Sparkles, ShoppingBag, Landmark, ArrowRight, ArrowLeft, Filter, X, CalendarDays, Wallet
} from "lucide-react";
import { createOfficeTransaction, deleteOfficeTransaction, verifyRegulatorNumber } from "@/app/actions/office-transactions";
import { OfficeTransactionSchema } from "@/lib/validation/transactions";
import { firstError } from "@/lib/validation/common";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import type { Product } from "@/generated/prisma";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfCurrency, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

interface Transaction {
  id: string;
  date: Date | string;
  type: string;
  description: string | null;
  qty: number;
  unitRate: number;
  amount: number;
  paymentMode: string;
  remarks: string | null;
  product: { name: string } | null;
  addedBy: { name: string };
  customer?: { name: string; phone: string } | null;
  createdAt: Date | string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  type: "DOMESTIC" | "COMMERCIAL";
  customerCode: string | null;
  contactPerson: string | null;
  businessType: string | null;
}

interface OfficeTransactionsClientProps {
  initialTransactions: Transaction[];
  products: Product[];
  stockMap?: Record<string, { officeStock: number; godownStock: number }>;
  customers: CustomerRecord[];
  userId: string;
  canEdit: boolean;
}

const getPaymentModeDisplay = (mode: string) => {
  if (mode === "CASH") return "Cash";
  if (mode === "ONLINE") return "Online";
  if (mode === "CREDIT") return "Credit";
  return mode;
};

const TABS = ["Inventory", "Cylinder / Gas New Connection"] as const;

const INVENTORY_TYPE_OPTIONS: SelectOption[] = [
  { value: "OTHER",             label: "Other Inventory" },
  { value: "REGULATOR",         label: "Regulator — New Issue" },
  { value: "REGULATOR_REPLACE", label: "Regulator — Replacement" },
  { value: "PIPE",              label: "Pipe Fitting" },
];

const CYLINDER_TYPE_OPTIONS: SelectOption[] = [
  { value: "NEW_CONNECTION",  label: "New Connection (NC)" },
  { value: "CYLINDER_REFILL", label: "Cylinder Refill" },
];

// Step Indicator Component
function StepIndicator({ step }: { step: 1 | 2 | 3 }) {
  const steps = ["Select Customer", "Transaction Details", "Confirm & Review"];
  return (
    <div className="flex items-center gap-0 mb-5 px-1">
      {steps.map((label, i) => {
        const num = i + 1;
        const done = step > num;
        const active = step === num;
        return (
          <div key={num} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1.5">
              <div
                className={cn(
                  "w-7 h-7 rounded-md flex items-center justify-center text-xs font-mono font-bold transition-colors",
                  done
                    ? "bg-emerald-600 text-white"
                    : active
                    ? "bg-blue-600 text-white ring-2 ring-blue-500/20"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                )}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : num}
              </div>
              <span
                className={cn(
                  "text-[11px] font-medium whitespace-nowrap",
                  active
                    ? "text-blue-600 dark:text-blue-400"
                    : done
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-500 dark:text-slate-400"
                )}
              >
                {label}
              </span>
            </div>
            {i < 2 && (
              <div
                className={cn(
                  "flex-1 h-[2px] mx-2 mb-4 transition-colors",
                  step > num ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-800"
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// Customer Card Component
function CustomerCard({ c, selected, onClick }: { c: CustomerRecord; selected?: boolean; onClick?: () => void }) {
  const isDomestic = c.type === "DOMESTIC";
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left rounded-lg p-3.5 transition-colors border cursor-pointer",
        selected
          ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/30"
          : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/60 dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/60"
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "w-8 h-8 rounded-md flex items-center justify-center font-semibold text-xs text-white flex-shrink-0",
            isDomestic ? "bg-blue-600" : "bg-violet-600"
          )}
        >
          {c.name.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-900 dark:text-white text-sm">{c.name}</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold border",
                isDomestic
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                  : "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800"
              )}
            >
              {isDomestic ? <User className="w-2.5 h-2.5" /> : <Building2 className="w-2.5 h-2.5" />}
              {isDomestic ? "Regular" : "Commercial"}
            </span>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 font-mono tabular-nums">
            <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <Phone className="w-3 h-3" /> {c.phone}
            </span>
            {c.customerCode && (
              <span className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                <Hash className="w-3 h-3" /> {c.customerCode}
              </span>
            )}
          </div>
          {c.address && (
            <div className="flex items-center gap-1 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              <MapPin className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{c.address}</span>
            </div>
          )}
        </div>
        {selected && <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-blue-600 dark:text-blue-400" />}
      </div>
    </button>
  );
}

const getLocalDateTimeStrings = () => {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return { dateStr, timeStr };
};

export function OfficeTransactionsClient({
  initialTransactions,
  products,
  stockMap = {},
  customers = [],
  userId,
  canEdit = true,
}: OfficeTransactionsClientProps) {
  const [transactions, setTransactions] = useState(initialTransactions);
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<typeof TABS[number]>("Inventory");
  const { filterStringTabs, resolveActive, noTabsPermitted } = useTabAccess("transactions");
  const visibleTabs = filterStringTabs(TABS);
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);
  const [modalOpen, setModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [filterSearch, setFilterSearch] = useState("");
  const [filterType, setFilterType] = useState("ALL");
  const [filterPayment, setFilterPayment] = useState("ALL");
  const [dateScope, setDateScope] = useState<"SINGLE" | "ALL">("SINGLE");
  const [otherPaymentApp, setOtherPaymentApp] = useState("");
  const [inventoryTypeOptions, setInventoryTypeOptions] = useState<SelectOption[]>(INVENTORY_TYPE_OPTIONS);
  const [cylinderTypeOptions, setCylinderTypeOptions] = useState<SelectOption[]>(CYLINDER_TYPE_OPTIONS);
  
  // Wizard States
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  
  // Customer Search States
  const [searchMode, setSearchMode] = useState<"conn" | "name">("name");
  const [connNo, setConnNo] = useState("");
  const [nameQuery, setNameQuery] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);
  const connInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState(() => {
    const { dateStr, timeStr } = getLocalDateTimeStrings();
    return {
      type: "OTHER",
      inventoryId: "",
      description: "",
      qty: "1",
      unitRate: "",
      paymentMode: "CASH",
      remarks: "",
      regulatorNo: "",
      oldRegulatorNo: "",
      newRegulatorNo: "",
      txnDate: dateStr,
      txnTime: timeStr,
    };
  });

  const [regulatorCheckLoading, setRegulatorCheckLoading] = useState(false);
  const [oldRegulatorRecord, setOldRegulatorRecord] = useState<any | null>(null);
  const [oldRegulatorError, setOldRegulatorError] = useState<string | null>(null);

  const handleVerifyOldRegulator = async (val?: string) => {
    const targetNo = (val ?? form.oldRegulatorNo).trim();
    if (!targetNo) return;
    setRegulatorCheckLoading(true);
    setOldRegulatorError(null);
    setOldRegulatorRecord(null);

    const res = await verifyRegulatorNumber(targetNo);
    setRegulatorCheckLoading(false);

    if (res.error) {
      setOldRegulatorError(res.error);
    } else if (res.record) {
      setOldRegulatorRecord(res.record);
      if (res.record.customer && !selectedCustomer) {
        const found = customers.find((c) => c.id === res.record.customerId);
        if (found) setSelectedCustomer(found);
      }
    }
  };

  useEffect(() => {
    if (modalOpen) {
      if (searchMode === "name") {
        nameInputRef.current?.focus();
      } else {
        connInputRef.current?.focus();
      }
    }
  }, [modalOpen, searchMode]);

  useEffect(() => {
    if (selectedCustomer?.type !== "COMMERCIAL" && form.paymentMode === "CREDIT") {
      setForm((prev) => ({ ...prev, paymentMode: "CASH" }));
    }
  }, [selectedCustomer, form.paymentMode]);

  // Filtered Customer Search
  const connResults = connNo.trim()
    ? customers.filter((c) =>
        c.customerCode?.toLowerCase().includes(connNo.trim().toLowerCase())
      )
    : [];

  const nameResults = nameQuery.trim().length >= 2
    ? customers.filter((c) => {
        const q = nameQuery.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          c.customerCode?.toLowerCase().includes(q) ||
          (c.contactPerson ?? "").toLowerCase().includes(q)
        );
      }).slice(0, 5)
    : [];

  // Build a unified type map from both option lists for display in the table
  const typeMap: Record<string, string> = Object.fromEntries(
    [...inventoryTypeOptions, ...cylinderTypeOptions].map((o) => [o.value, o.label])
  );

  const filteredTxns = transactions.filter((t) => {
    // 1. Tab Match
    const tabMatch = activeTab === "Inventory"
      ? ["OTHER", "REGULATOR", "REGULATOR_REPLACE", "PIPE"].includes(t.type)
      : ["NEW_CONNECTION", "CYLINDER_REFILL"].includes(t.type);
    if (!tabMatch) return false;

    // 2. Date Scope Match
    if (dateScope === "SINGLE") {
      const dateMatch = new Date(t.date).toDateString() === new Date(selectedDate).toDateString();
      if (!dateMatch) return false;
    }

    // 3. Subtype Filter Match
    if (filterType !== "ALL" && t.type !== filterType) {
      return false;
    }

    // 4. Payment Mode Filter Match
    if (filterPayment !== "ALL") {
      if (filterPayment === "ONLINE") {
        if (["CASH", "CREDIT"].includes(t.paymentMode)) return false;
      } else if (t.paymentMode !== filterPayment) {
        return false;
      }
    }

    // 5. Search Query Match
    if (filterSearch.trim()) {
      const q = filterSearch.toLowerCase().trim();
      const matchCustName = t.customer?.name?.toLowerCase().includes(q) ?? false;
      const matchCustPhone = t.customer?.phone?.includes(q) ?? false;
      const matchProd = t.product?.name?.toLowerCase().includes(q) ?? false;
      const matchDesc = t.description?.toLowerCase().includes(q) ?? false;
      const matchRemarks = t.remarks?.toLowerCase().includes(q) ?? false;
      const matchTypeLabel = (typeMap[t.type] ?? t.type).toLowerCase().includes(q);
      const matchPayment = t.paymentMode.toLowerCase().includes(q);
      if (!matchCustName && !matchCustPhone && !matchProd && !matchDesc && !matchRemarks && !matchTypeLabel && !matchPayment) {
        return false;
      }
    }

    return true;
  });

  // Derive stock info for the currently selected product
  const selectedProductStock = form.inventoryId ? (stockMap[form.inventoryId] ?? null) : null;
  const requestedQty = Number(form.qty) || 1;
  const isOverStock = selectedProductStock !== null && requestedQty > selectedProductStock.officeStock;

  const handleProductChange = (prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    setForm((prev) => ({
      ...prev,
      inventoryId: prodId,
      unitRate: prod ? String(prod.saleRate) : "",
    }));
  };

  const handleOpenAddModal = () => {
    setError("");
    setStep(1);
    setSelectedCustomer(null);
    setConnNo("");
    setNameQuery("");
    const { dateStr, timeStr } = getLocalDateTimeStrings();
    setForm({
      type: activeTab === "Inventory" ? "OTHER" : "NEW_CONNECTION",
      inventoryId: "",
      description: "",
      qty: "1",
      unitRate: "",
      paymentMode: "CASH",
      remarks: "",
      regulatorNo: "",
      oldRegulatorNo: "",
      newRegulatorNo: "",
      txnDate: dateStr,
      txnTime: timeStr,
    });
    setOtherPaymentApp("");
    setOldRegulatorRecord(null);
    setOldRegulatorError(null);
    setModalOpen(true);
  };

  function handleSubmit() {
    if (!form.unitRate || Number(form.unitRate) <= 0) {
      setError("Rate is required");
      return;
    }

    if (form.type === "REGULATOR" || form.type === "REGULATOR_REPLACE") {
      if (!selectedCustomer) {
        setError("Customer selection is mandatory for Regulator transactions.");
        return;
      }
    }

    if (form.type === "REGULATOR" && !form.regulatorNo.trim()) {
      setError("Regulator Serial Number is required.");
      return;
    }

    if (form.type === "REGULATOR_REPLACE") {
      if (!form.oldRegulatorNo.trim()) {
        setError("Returned (Old) Regulator Serial Number is required.");
        return;
      }
      if (!form.newRegulatorNo.trim()) {
        setError("New Regulator Serial Number is required.");
        return;
      }
    }

    const finalPaymentMode = form.paymentMode === "Others" ? otherPaymentApp.trim() : form.paymentMode;
    if (form.paymentMode === "Others" && !otherPaymentApp.trim()) {
      setError("Please specify the payment app name");
      return;
    }
    if (form.inventoryId && isOverStock) {
      const prod = products.find((p) => p.id === form.inventoryId);
      setError(`Insufficient office stock for "${prod?.name ?? "selected product"}". Requested: ${requestedQty}, Available: ${selectedProductStock?.officeStock ?? 0}.`);
      return;
    }

    const qty = Number(form.qty) || 1;
    const rate = Number(form.unitRate);
    const fd = new FormData();
    fd.append("type", form.type);
    fd.append("inventoryId", form.inventoryId);
    fd.append("description", form.description);
    fd.append("qty", String(qty));
    fd.append("unitRate", String(rate));
    fd.append("amount", String(qty * rate));
    fd.append("paymentMode", finalPaymentMode);
    fd.append("remarks", form.remarks);
    
    // Combine date and time
    const combinedDateObj = new Date(`${form.txnDate || selectedDate}T${form.txnTime || "12:00"}:00`);
    const parsedTxn = OfficeTransactionSchema.safeParse({
      type: form.type,
      inventoryId: form.inventoryId || null,
      customerId: selectedCustomer?.id || null,
      qty: form.qty,
      unitRate: form.unitRate,
      paymentMode: finalPaymentMode,
      description: form.description,
      remarks: form.remarks,
      date: combinedDateObj,
      regulatorNo: form.type === "REGULATOR" ? form.regulatorNo.trim() : null,
      oldRegulatorNo: form.type === "REGULATOR_REPLACE" ? form.oldRegulatorNo.trim() : null,
      newRegulatorNo: form.type === "REGULATOR_REPLACE" ? form.newRegulatorNo.trim() : null,
    });
    if (!parsedTxn.success) {
      setError(firstError(parsedTxn.error));
      return;
    }
    fd.append("date", combinedDateObj.toISOString());
    fd.append("addedById", userId);
    if (form.type === "REGULATOR") {
      fd.append("regulatorNo", form.regulatorNo.trim());
    }
    if (form.type === "REGULATOR_REPLACE") {
      fd.append("oldRegulatorNo", form.oldRegulatorNo.trim());
      fd.append("newRegulatorNo", form.newRegulatorNo.trim());
    }
    if (selectedCustomer) {
      fd.append("customerId", selectedCustomer.id);
    }

    startTransition(async () => {
      const result = await createOfficeTransaction(fd);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.transaction) {
        setTransactions((prev) => [result.transaction!, ...prev]);
        setModalOpen(false);
      }
    });
  }

  async function handleDelete(id: string) {
    const ok = await confirm({
      title: "Delete Transaction?",
      message: "Are you sure you want to delete this office transaction? This will reverse its balance impact.",
      confirmText: "Delete Transaction",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    const fd = new FormData();
    fd.append("id", id);
    startTransition(async () => {
      const result = await deleteOfficeTransaction(fd);
      if (result.success) setTransactions((prev) => prev.filter((t) => t.id !== id));
    });
  }

  const dayTotal = filteredTxns.reduce((a, t) => a + t.amount, 0);

  async function handleExportOfficePDF() {
    const agency = await getClientAgencyHeader();
    const scope = dateScope === "SINGLE" ? `Date: ${selectedDate}` : "All Dates";
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Office Transactions Ledger (${activeTab})`,
      subtitle: `${scope} | Filter: ${filterType} / ${filterPayment}`,
      filename: `Office_Transactions_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Entries", value: pdfInt(filteredTxns.length), tone: "info" },
        { label: "Total Revenue", value: pdfCurrency(dayTotal), tone: "positive" },
      ],
      sections: [
        {
          kind: "table",
          head: [["Date", "Type", "Customer", "Description / Product", "Qty", "Unit Rate", "Mode", "Amount", "Remarks"]],
          body: filteredTxns.map((t) => [
            formatDate(t.date),
            t.type,
            t.customer?.name || "-",
            t.product?.name || t.description || "-",
            pdfInt(t.qty),
            pdfCurrency(t.unitRate),
            getPaymentModeDisplay(t.paymentMode),
            pdfCurrency(t.amount),
            t.remarks || "-",
          ]),
          foot: [[
            "TOTAL",
            `${pdfInt(filteredTxns.length)} txns`,
            "",
            "",
            pdfInt(filteredTxns.reduce((s, t) => s + t.qty, 0)),
            "",
            "",
            pdfCurrency(dayTotal),
            "",
          ]],
          columnStyles: { 4: { halign: "right" }, 5: { halign: "right" }, 7: { halign: "right", fontStyle: "bold" } },
        },
      ],
      signatures: ["Office Staff", "Manager Verification"],
    });
  }

  async function handleExportOfficeExcel() {
    const scope = dateScope === "SINGLE" ? `Date: ${selectedDate}` : "All Dates";
    await exportSheetsToExcel(`Office_Transactions_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Office Transactions",
        title: `Office Counter Transactions (${activeTab})`,
        subtitle: `${scope} | Payment: ${filterPayment}`,
        orientation: "landscape",
        kpis: [
          { label: "Transactions", value: filteredTxns.length, type: "int" },
          { label: "Total Amount", value: dayTotal, type: "currency" },
        ],
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Type", key: "type", type: "text" },
          { header: "Customer", key: "customer", type: "text", width: 22 },
          { header: "Phone", key: "phone", type: "text" },
          { header: "Product / Item", key: "product", type: "text", width: 22 },
          { header: "Qty", key: "qty", type: "int", sumTotal: true },
          { header: "Unit Rate", key: "unitRate", type: "currency" },
          { header: "Amount", key: "amount", type: "currency", sumTotal: true },
          { header: "Payment Mode", key: "mode", type: "text" },
          { header: "Added By", key: "addedBy", type: "text" },
          { header: "Remarks", key: "remarks", type: "text", wrap: true, width: 24 },
        ],
        rows: filteredTxns.map((t) => ({
          date: formatDate(t.date),
          type: t.type,
          customer: t.customer?.name ?? "",
          phone: t.customer?.phone ?? "",
          product: t.product?.name ?? t.description ?? "",
          qty: t.qty,
          unitRate: t.unitRate,
          amount: t.amount,
          mode: getPaymentModeDisplay(t.paymentMode),
          addedBy: t.addedBy?.name ?? "",
          remarks: t.remarks ?? "",
        })),
      },
    ]);
  }

  const selectedProduct = products.find((p) => p.id === form.inventoryId);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Top Navigation & KPI Summary Bar */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {noTabsPermitted ? (
            <NoTabsPermittedBanner pageName="Office Transactions" />
          ) : (
            <div className="inline-flex gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
              {visibleTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab);
                    setFilterType("ALL");
                    setForm((f) => ({ ...f, type: tab === "Inventory" ? "OTHER" : "NEW_CONNECTION" }));
                  }}
                  className={cn(
                    "px-3.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer",
                    effectiveTab === tab
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="bg-slate-50 dark:bg-slate-900/70 rounded-md border border-slate-200 dark:border-slate-800 px-3.5 py-1.5 flex items-center gap-3">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Txns</p>
              <p className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {filteredTxns.length}
              </p>
            </div>
            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Amount</p>
              <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatCurrency(dayTotal)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Transaction
          </button>
        </div>
      </div>

      {/* Priority Filters Control Bar */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              placeholder="Search customer, phone, serial no, item, remarks..."
              className="w-full pl-9 pr-8 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
            {filterSearch && (
              <button
                type="button"
                onClick={() => setFilterSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter Dropdowns Grid */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Date Scope & Date Picker */}
            <div className="inline-flex items-center gap-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setDateScope("SINGLE")}
                className={cn(
                  "px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer",
                  dateScope === "SINGLE"
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Single Date
              </button>
              <button
                type="button"
                onClick={() => setDateScope("ALL")}
                className={cn(
                  "px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer",
                  dateScope === "ALL"
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                All Dates
              </button>
            </div>

            {dateScope === "SINGLE" && (
              <CalendarPicker value={selectedDate} onChange={setSelectedDate} />
            )}

            {/* Subtype Filter */}
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="ALL">All Types</option>
              {activeTab === "Inventory" ? (
                <>
                  <option value="REGULATOR">Regulator — New Issue</option>
                  <option value="REGULATOR_REPLACE">Regulator — Replacement</option>
                  <option value="PIPE">Pipe Fitting</option>
                  <option value="OTHER">Other Inventory</option>
                </>
              ) : (
                <>
                  <option value="NEW_CONNECTION">New Connection (NC)</option>
                  <option value="CYLINDER_REFILL">Cylinder Refill</option>
                </>
              )}
            </select>

            {/* Payment Mode Filter */}
            <select
              value={filterPayment}
              onChange={(e) => setFilterPayment(e.target.value)}
              className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="ALL">All Payments</option>
              <option value="CASH">Cash</option>
              <option value="CREDIT">Credit / Udhaari</option>
              <option value="ONLINE">Online / UPI (All)</option>
              <option value="PhonePe">PhonePe</option>
              <option value="GPay">GPay</option>
              <option value="Paytm">Paytm</option>
              <option value="Paybook">Paybook</option>
            </select>

            {/* Reset Filters Button */}
            {(filterSearch || filterType !== "ALL" || filterPayment !== "ALL" || dateScope !== "SINGLE") && (
              <button
                type="button"
                onClick={() => {
                  setFilterSearch("");
                  setFilterType("ALL");
                  setFilterPayment("ALL");
                  setDateScope("SINGLE");
                }}
                className="px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 rounded-md transition flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            )}

            <ExportActions
              onExportPDF={handleExportOfficePDF}
              onExportExcel={handleExportOfficeExcel}
              disabled={filteredTxns.length === 0}
            />
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filteredTxns.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <Receipt className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
              <p className="text-slate-500 dark:text-slate-400 text-xs">No transactions for this date</p>
            </div>
          ) : filteredTxns.map((t) => (
            <div key={`mob-otx-${t.id}`} className="p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded font-semibold">
                      {typeMap[t.type] ?? t.type}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(t.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900 dark:text-white text-sm mt-1">
                    {t.customer ? `${t.customer.name}${t.customer.phone ? ` · ${t.customer.phone}` : ""}` : "Walk-in Customer"}
                  </p>
                </div>
                <p className="font-mono font-bold text-sm text-slate-900 dark:text-white shrink-0 tabular-nums">
                  {formatCurrency(t.amount)}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Item / Description</p>
                  <p className="text-slate-700 dark:text-slate-200 break-words">{t.product?.name ?? t.description ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Qty × Rate</p>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {t.qty} × {formatCurrency(t.unitRate)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-0.5 rounded font-semibold">
                  {getPaymentModeDisplay(t.paymentMode)}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleDelete(t.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {t.remarks && <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">{t.remarks}</p>}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                <th className="px-4 py-2.5 text-left">Type</th>
                <th className="px-4 py-2.5 text-left">Customer</th>
                <th className="px-4 py-2.5 text-left">Description / Inventory</th>
                <th className="px-4 py-2.5 text-center">Qty</th>
                <th className="px-4 py-2.5 text-right">Unit Rate</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-left">Payment</th>
                <th className="px-4 py-2.5 text-left">Remarks</th>
                {canEdit && <th className="px-4 py-2.5 text-center">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredTxns.length === 0 ? (
                <tr><td colSpan={canEdit ? 9 : 8} className="px-4 py-12 text-center">
                  <Receipt className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
                  <p className="text-slate-500 dark:text-slate-400 text-xs">No transactions for this date</p>
                </td></tr>
              ) : filteredTxns.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <span className="text-[11px] bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded font-semibold">
                      {typeMap[t.type] ?? t.type}
                    </span>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {new Date(t.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {t.customer ? (
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{t.customer.name}</div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{t.customer.phone}</div>
                      </div>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 italic">Walk-in Customer</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200 font-medium">
                    {(t.type === "REGULATOR" || t.type === "REGULATOR_REPLACE") && t.description ? (() => {
                      // Extract serial number(s) from auto-generated description
                      const issuedMatch = t.description.match(/S\/N:\s*([^\)]+)\)/);
                      const oldMatch = t.description.match(/Old:\s*([^\s]+)\s*➔/);
                      const newMatch = t.description.match(/➔\s*New:\s*([^\)]+)\)/);
                      return (
                        <div className="space-y-1">
                          {issuedMatch && (
                            <span className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded text-[11px] font-mono font-semibold">
                              S/N: {issuedMatch[1].trim()}
                            </span>
                          )}
                          {oldMatch && newMatch && (
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded text-[11px] font-mono font-semibold">
                                Returned: {oldMatch[1].trim()}
                              </span>
                              <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded text-[11px] font-mono font-semibold">
                                Issued: {newMatch[1].trim()}
                              </span>
                            </div>
                          )}
                          {!issuedMatch && !oldMatch && (
                            <span className="text-slate-600 dark:text-slate-300">{t.description}</span>
                          )}
                        </div>
                      );
                    })() : (
                      t.product?.name ?? t.description ?? "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-center font-mono font-semibold text-slate-900 dark:text-white tabular-nums">{t.qty}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">{formatCurrency(t.unitRate)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">{formatCurrency(t.amount)}</td>
                  <td className="px-4 py-3">
                    <span className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-0.5 rounded font-semibold">
                      {getPaymentModeDisplay(t.paymentMode)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{t.remarks ?? "—"}</td>
                  {canEdit && <td className="px-4 py-3 text-center">
                    <button
                      type="button"
                      onClick={() => handleDelete(t.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>}
                </tr>
              ))}
              {filteredTxns.length > 0 && <tr className="bg-slate-50 dark:bg-slate-900/70 font-semibold border-t border-slate-200 dark:border-slate-800">
                <td colSpan={5} className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">Total</td>
                <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white text-sm tabular-nums">{formatCurrency(dayTotal)}</td>
                <td colSpan={canEdit ? 3 : 2}></td>
              </tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={step === 1 ? "Select Customer" : step === 2 ? `Add ${activeTab} Details` : "Confirm & Review"}
        size="md"
      >
        <div className="space-y-4">
          <StepIndicator step={step} />

          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: SELECT CUSTOMER */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md w-fit border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setSearchMode("name")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer",
                    searchMode === "name"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  <Search className="w-3.5 h-3.5" /> Name / Phone
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode("conn")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer",
                    searchMode === "conn"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  <Hash className="w-3.5 h-3.5" /> Connection No.
                </button>
              </div>

              {searchMode === "name" ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={nameQuery}
                      onChange={(e) => {
                        setNameQuery(e.target.value);
                        if (selectedCustomer) setSelectedCustomer(null);
                      }}
                      placeholder="Search by customer name, phone, code..."
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900"
                    />
                  </div>

                  {nameQuery.trim().length >= 2 && nameResults.length === 0 && (
                    <div className="text-center py-6 text-slate-500 dark:text-slate-400 text-xs font-medium bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                      No matching customer found.
                    </div>
                  )}

                  {nameResults.length > 0 && !selectedCustomer && (
                    <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                      {nameResults.map((c) => (
                        <CustomerCard key={c.id} c={c} onClick={() => setSelectedCustomer(c)} />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      ref={connInputRef}
                      type="text"
                      value={connNo}
                      onChange={(e) => {
                        setConnNo(e.target.value);
                        if (selectedCustomer) setSelectedCustomer(null);
                      }}
                      placeholder="Enter connection number..."
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900"
                    />
                  </div>

                  {connNo.trim() && connResults.length === 0 && (
                    <div className="text-center py-6 text-slate-500 dark:text-slate-400 text-xs font-medium bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                      No customer found with connection number &quot;{connNo}&quot;
                    </div>
                  )}

                  {connResults.length > 0 && !selectedCustomer && (
                    <div className="space-y-2">
                      {connResults.map((c) => (
                        <CustomerCard key={c.id} c={c} onClick={() => setSelectedCustomer(c)} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {selectedCustomer && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" /> Customer Verified
                  </div>
                  <CustomerCard c={selectedCustomer} selected />
                  <button
                    type="button"
                    onClick={() => { setSelectedCustomer(null); setNameQuery(""); setConnNo(""); }}
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white flex items-center gap-1 mt-1 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Select different customer
                  </button>
                </div>
              )}

              <div className="pt-3 flex justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    setStep(2);
                  }}
                  className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  Skip — Walk-in Customer <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {selectedCustomer && (
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    Continue <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: TRANSACTION DETAILS */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Customer Strip */}
              {selectedCustomer ? (
                <div className="flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-md bg-emerald-600 text-white flex items-center justify-center text-xs font-semibold">
                      {selectedCustomer.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{selectedCustomer.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{selectedCustomer.phone}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 italic">Walk-in Customer (No customer linked)</span>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Link Customer
                  </button>
                </div>
              )}

              {/* Editable Date & Time Fields */}
              <div className="grid grid-cols-2 gap-3 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/70 rounded-lg p-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Transaction Date *
                  </label>
                  <CalendarPicker
                    value={form.txnDate}
                    onChange={(d) => setForm({ ...form, txnDate: d })}
                    clearable={false}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Transaction Time *
                  </label>
                  <input
                    required
                    type="time"
                    value={form.txnTime}
                    onChange={(e) => setForm({ ...form, txnTime: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Type *</label>
                  {activeTab === "Cylinder / Gas New Connection" ? (
                    <SelectWithAdd
                      value={form.type}
                      onChange={(val) => setForm({ ...form, type: val })}
                      options={cylinderTypeOptions}
                      addLabel="Type"
                      onAdd={(label, value) =>
                        setCylinderTypeOptions((prev) => [...prev, { value, label }])
                      }
                    />
                  ) : (
                    <SelectWithAdd
                      value={form.type}
                      onChange={(val) => setForm({ ...form, type: val })}
                      options={inventoryTypeOptions}
                      addLabel="Type"
                      onAdd={(label, value) =>
                        setInventoryTypeOptions((prev) => [...prev, { value, label }])
                      }
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Inventory / Product</label>
                  <select
                    value={form.inventoryId}
                    onChange={(e) => handleProductChange(e.target.value)}
                    className={cn(
                      "w-full px-3 py-2 border rounded-md text-xs focus:outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100",
                      isOverStock
                        ? "border-rose-400 focus:ring-2 focus:ring-rose-500/20"
                        : "border-slate-200 dark:border-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                    )}
                  >
                    <option value="">Select (optional)...</option>
                    {products.map((p) => {
                      const pStock = stockMap[p.id]?.officeStock ?? null;
                      const outOfStock = pStock !== null && pStock === 0;
                      return (
                        <option key={p.id} value={p.id} disabled={outOfStock}>
                          {p.name}{pStock !== null ? ` — Office: ${pStock} units` : ""}{outOfStock ? " (Out of stock)" : ""}
                        </option>
                      );
                    })}
                  </select>

                  {/* Stock Badges */}
                  {form.inventoryId && selectedProductStock && (
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap font-mono tabular-nums">
                      <span className={cn(
                        "text-[11px] font-semibold px-2 py-0.5 rounded border",
                        selectedProductStock.officeStock === 0
                          ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                          : isOverStock
                          ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                          : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                      )}>
                        Office: {selectedProductStock.officeStock} units
                      </span>
                      {selectedProductStock.godownStock > 0 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          Godown: {selectedProductStock.godownStock} units
                        </span>
                      )}
                    </div>
                  )}

                  {form.inventoryId && selectedProductStock?.officeStock === 0 && (
                    <div className="flex items-center gap-1 mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      <PackageX className="w-3.5 h-3.5" /> Out of Stock
                    </div>
                  )}
                  {isOverStock && selectedProductStock!.officeStock > 0 && (
                    <div className="flex items-center gap-1 mt-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <AlertCircle className="w-3.5 h-3.5" /> Exceeds stock ({selectedProductStock!.officeStock} units available)
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Additional details (e.g. Serial number, specifications)..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900"
                />
              </div>

              {/* Mandatory Customer Warning for Regulators */}
              {(form.type === "REGULATOR" || form.type === "REGULATOR_REPLACE") && !selectedCustomer && (
                <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                    <span>Customer selection is required for Regulator transactions.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-3 py-1 bg-amber-600 text-white text-xs font-semibold rounded-md hover:bg-amber-700 transition cursor-pointer"
                  >
                    Select Customer
                  </button>
                </div>
              )}

              {/* REGULATOR — NEW ISSUE SUB-FORM */}
              {form.type === "REGULATOR" && (
                <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3.5 space-y-2">
                  <label className="block text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center justify-between">
                    <span>Regulator Serial Number *</span>
                    <span className="text-[11px] font-normal text-blue-700 dark:text-blue-300">Printed on physical unit</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={form.regulatorNo}
                    onChange={(e) => setForm({ ...form, regulatorNo: e.target.value })}
                    placeholder="Enter serial number (e.g. REG-109283)..."
                    className="w-full px-3 py-2 border border-blue-200 dark:border-blue-800 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              )}

              {/* REGULATOR — REPLACEMENT SUB-FORM */}
              {form.type === "REGULATOR_REPLACE" && (
                <div className="bg-violet-50/60 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 rounded-lg p-3.5 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-violet-900 dark:text-violet-200 mb-1">
                      Returned (Old) Regulator Serial Number *
                    </label>
                    <div className="flex gap-2">
                      <input
                        required
                        type="text"
                        value={form.oldRegulatorNo}
                        onChange={(e) => {
                          setForm({ ...form, oldRegulatorNo: e.target.value });
                          setOldRegulatorRecord(null);
                          setOldRegulatorError(null);
                        }}
                        placeholder="Enter returned serial number..."
                        className="w-full px-3 py-2 border border-violet-200 dark:border-violet-800 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                      />
                      <button
                        type="button"
                        onClick={() => handleVerifyOldRegulator()}
                        disabled={regulatorCheckLoading || !form.oldRegulatorNo.trim()}
                        className="px-3 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-md text-xs font-semibold transition disabled:opacity-50 flex-shrink-0 cursor-pointer"
                      >
                        {regulatorCheckLoading ? "Checking..." : "Verify"}
                      </button>
                    </div>

                    {oldRegulatorError && (
                      <div className="mt-1.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                        <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">{oldRegulatorError}</p>
                      </div>
                    )}

                    {/* Verified customer card — expanded details */}
                    {oldRegulatorRecord && (
                      <div className="mt-2 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3">
                        <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 mb-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Regulator Verified — Customer Details
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="bg-white dark:bg-[#0F172A] border border-emerald-200 dark:border-emerald-800 rounded-md px-2.5 py-1.5">
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Customer Name</p>
                            <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">{oldRegulatorRecord.customer?.name ?? "—"}</p>
                          </div>
                          <div className="bg-white dark:bg-[#0F172A] border border-emerald-200 dark:border-emerald-800 rounded-md px-2.5 py-1.5">
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Consumer No.</p>
                            <p className="text-xs font-mono font-semibold text-slate-900 dark:text-white mt-0.5">{oldRegulatorRecord.customer?.customerCode ?? "N/A"}</p>
                          </div>
                          <div className="bg-white dark:bg-[#0F172A] border border-emerald-200 dark:border-emerald-800 rounded-md px-2.5 py-1.5">
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Mobile No.</p>
                            <p className="text-xs font-mono font-semibold text-slate-900 dark:text-white mt-0.5">{oldRegulatorRecord.customer?.phone ?? "—"}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Prompt to verify first before filling new number */}
                    {!oldRegulatorRecord && !oldRegulatorError && form.oldRegulatorNo.trim() && (
                      <p className="text-[11px] font-medium text-violet-700 dark:text-violet-300 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> Click &quot;Verify&quot; to confirm this serial number before proceeding.
                      </p>
                    )}
                  </div>

                  {/* New serial — only shown after successful verification */}
                  <div className={cn("transition-opacity", !oldRegulatorRecord ? "opacity-40 pointer-events-none" : "")}>
                    <label className="block text-xs font-semibold text-violet-900 dark:text-violet-200 mb-1">
                      New Regulator Serial Number (Issuing) *
                      {!oldRegulatorRecord && <span className="ml-1 text-[11px] font-normal text-violet-500 dark:text-violet-400">(Verify old number first)</span>}
                    </label>
                    <input
                      required
                      type="text"
                      value={form.newRegulatorNo}
                      onChange={(e) => setForm({ ...form, newRegulatorNo: e.target.value })}
                      placeholder={oldRegulatorRecord ? "Enter new serial number..." : "Verify old number first..."}
                      className="w-full px-3 py-2 border border-violet-200 dark:border-violet-800 rounded-md text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={form.qty}
                    onChange={(e) => setForm({ ...form, qty: e.target.value })}
                    className={cn(
                      "w-full px-3 py-2 border rounded-md text-xs focus:outline-none text-center font-mono font-semibold text-slate-900 dark:text-white tabular-nums",
                      isOverStock
                        ? "border-rose-400 bg-rose-50 dark:bg-rose-950/40 focus:ring-2 focus:ring-rose-500/20 text-rose-700 dark:text-rose-300"
                        : "border-slate-200 dark:border-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900"
                    )}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Unit Rate (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    value={form.unitRate}
                    onChange={(e) => setForm({ ...form, unitRate: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 font-mono font-semibold tabular-nums"
                  />
                </div>
              </div>

              {/* Payment Mode Selection (Chips) */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Payment Mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: "CASH", label: "Cash" },
                    { val: "PhonePe", label: "PhonePe" },
                    { val: "GPay", label: "GPay" },
                    { val: "Paytm", label: "Paytm" },
                    { val: "Paybook", label: "Paybook" },
                    ...(selectedCustomer?.type === "COMMERCIAL"
                      ? [{ val: "CREDIT", label: "Credit" }]
                      : []),
                    { val: "Others", label: "Others" }
                  ].map(({ val, label }) => {
                    const active = form.paymentMode === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setForm({ ...form, paymentMode: val });
                          if (val !== "Others") setOtherPaymentApp("");
                        }}
                        className={cn(
                          "flex items-center justify-center px-3 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer",
                          active
                            ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                            : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        )}
                      >
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.paymentMode === "Others" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Specify Payment App *</label>
                  <input
                    required
                    value={otherPaymentApp}
                    onChange={(e) => setOtherPaymentApp(e.target.value)}
                    placeholder="Enter payment app name (e.g. Bhim UPI, WhatsApp Pay)..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900"
                  />
                </div>
              )}

              {form.qty && form.unitRate && (
                <div className={cn(
                  "border rounded-lg px-3.5 py-2.5 text-xs flex flex-col gap-1.5",
                  form.paymentMode === "CREDIT"
                    ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
                    : "bg-slate-50 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                )}>
                  <div className="flex justify-between items-center">
                    <span className={form.paymentMode === "CREDIT" ? "text-amber-700 dark:text-amber-300 font-semibold" : "text-slate-500 dark:text-slate-400 font-medium"}>
                      Total Amount:
                    </span>
                    <span className={cn(
                      "text-sm font-mono font-bold tabular-nums",
                      form.paymentMode === "CREDIT" ? "text-amber-800 dark:text-amber-200" : "text-slate-900 dark:text-white"
                    )}>
                      {formatCurrency(Number(form.qty) * Number(form.unitRate))}
                    </span>
                  </div>
                  {form.paymentMode === "CREDIT" && (
                    <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1 mt-0.5">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>This amount will be added to {selectedCustomer?.name}&apos;s Credit Ledger (Udhaari).</span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Remarks</label>
                <input
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Any internal remarks..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  disabled={isOverStock || (form.type === "REGULATOR_REPLACE" && !oldRegulatorRecord)}
                  title={form.type === "REGULATOR_REPLACE" && !oldRegulatorRecord ? "You must verify the returned regulator serial number before continuing" : undefined}
                  onClick={() => setStep(3)}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  Continue <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: CONFIRM & REVIEW */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Transaction Summary
                </h4>

                <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Customer</p>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {selectedCustomer ? selectedCustomer.name : "Walk-in Customer"}
                    </p>
                    {selectedCustomer && <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{selectedCustomer.phone}</p>}
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Transaction Type</p>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {typeMap[form.type] ?? form.type}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Product</p>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {selectedProduct ? selectedProduct.name : form.description || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Quantity × Rate</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {form.qty} × {formatCurrency(Number(form.unitRate))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Total Amount</p>
                    <p className="font-mono font-bold text-blue-600 dark:text-blue-400 text-sm tabular-nums">
                      {formatCurrency(Number(form.qty) * Number(form.unitRate))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Payment Mode</p>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      {form.paymentMode === "Others" ? otherPaymentApp : getPaymentModeDisplay(form.paymentMode)}
                    </span>
                  </div>
                  {form.type === "REGULATOR" && form.regulatorNo && (
                    <div className="col-span-2 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md p-2.5 text-xs text-blue-900 dark:text-blue-200 font-medium">
                      Issued Regulator Serial No: <span className="font-mono font-bold">{form.regulatorNo}</span>
                    </div>
                  )}

                  {form.type === "REGULATOR_REPLACE" && (
                    <div className="col-span-2 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 rounded-md p-2.5 text-xs text-violet-900 dark:text-violet-200 space-y-1">
                      <p className="font-medium">
                        Returned Serial No: <span className="font-mono font-bold">{form.oldRegulatorNo}</span>
                      </p>
                      <p className="font-medium">
                        New Serial No: <span className="font-mono font-bold">{form.newRegulatorNo}</span>
                      </p>
                    </div>
                  )}

                  <div className="col-span-2">
                    <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Transaction Date &amp; Time</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-white flex items-center gap-1 tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      {form.txnDate ? formatDate(form.txnDate) : formatDate(new Date())} at{" "}
                      {form.txnTime
                        ? new Date(`2000-01-01T${form.txnTime}`).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
                        : new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}
                    </p>
                  </div>
                  {form.remarks && (
                    <div className="col-span-2">
                      <p className="text-slate-500 dark:text-slate-400 font-medium mb-0.5">Remarks</p>
                      <p className="text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md p-2 italic">
                        &ldquo;{form.remarks}&rdquo;
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSubmit}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {isPending ? "Processing..." : "Confirm & Save"}
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
