"use client";

import { useState, useTransition, useMemo } from "react";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  Plus,
  CreditCard,
  Search,
  User,
  ArrowDownCircle,
  ArrowUpCircle,
  FileText,
  Download,
  Filter,
  CheckCircle,
  AlertCircle,
  BookOpen,
  DollarSign,
  UserPlus,
  Hash,
  Phone,
  MapPin,
  TrendingDown,
  TrendingUp,
  Pencil,
} from "lucide-react";
import { createCreditEntry, addCustomer, updateCreditEntry } from "@/app/actions/credit-ledger";
import { CreditEntrySchema } from "@/lib/validation/sales";
import { firstError } from "@/lib/validation/common";
import { ExportActions } from "@/components/ui/ExportActions";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { buildPdfReport, pdfCurrency } from "@/lib/pdf-builder";
import { ErpStatusChip } from "@/components/dashboard/DashboardErpPrimitives";

interface Entry {
  id: string;
  date: Date | string;
  createdAt?: Date | string;
  type: string;
  amount: number;
  description: string | null;
  customerId: string;
  customer: { name: string; phone: string };
  addedBy: { name: string };
}

interface CustomerWithDeliveries {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  type: string;
  customerCode: string | null;
  contactPerson?: string | null;
  isActive: boolean;
  deliveries?: {
    id: string;
    date: Date | string;
    deliveredQty: number;
    returnedQty: number;
    pendingQty: number;
  }[];
}

interface CreditLedgerClientProps {
  customers: CustomerWithDeliveries[];
  initialEntries: Entry[];
  canEdit: boolean;
  userId: string;
}

type SearchMode = "ALL" | "CODE" | "NAME" | "PHONE";
type TxFilter = "ALL" | "CREDIT" | "PAYMENT";

export function CreditLedgerClient({ customers, initialEntries, canEdit, userId }: CreditLedgerClientProps) {
  const [entries, setEntries] = useState(initialEntries);
  const [allCustomers, setAllCustomers] = useState<CustomerWithDeliveries[]>(customers);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerWithDeliveries | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [addCustomerModal, setAddCustomerModal] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [searchMode, setSearchMode] = useState<SearchMode>("ALL");
  const [txFilter, setTxFilter] = useState<TxFilter>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);

  const [form, setForm] = useState({
    customerId: "",
    type: "CREDIT",
    amount: "",
    description: "",
    date: new Date().toISOString().split("T")[0],
  });

  const [customerForm, setCustomerForm] = useState({
    name: "",
    phone: "",
    address: "",
    type: "COMMERCIAL",
    customerCode: "",
  });

  // Client-side search and filtering
  const filteredCustomers = useMemo(() => {
    return allCustomers.filter((c) => {
      const q = search.toLowerCase().trim();
      if (!q) return true;

      const codeMatch = c.customerCode?.toLowerCase().includes(q) ?? false;
      const nameMatch = c.name.toLowerCase().includes(q);
      const phoneMatch = c.phone.includes(q);

      if (searchMode === "CODE") return codeMatch;
      if (searchMode === "NAME") return nameMatch;
      if (searchMode === "PHONE") return phoneMatch;

      return codeMatch || nameMatch || phoneMatch;
    });
  }, [allCustomers, search, searchMode]);

  // Map of balances for all customers to display in the list
  const customerBalances = useMemo(() => {
    const balanceMap: Record<string, number> = {};
    allCustomers.forEach((c) => {
      balanceMap[c.id] = 0;
    });

    // Populate balances from entries — match by customerId (reliable, not name string)
    entries.forEach((e) => {
      if (e.customerId in balanceMap) {
        if (e.type === "CREDIT") {
          balanceMap[e.customerId] += e.amount;
        } else {
          balanceMap[e.customerId] -= e.amount;
        }
      }
    });

    return balanceMap;
  }, [allCustomers, entries]);

  // Selected customer statistics & transactions
  const customerStats = useMemo(() => {
    if (!selectedCustomer) return { totalCredit: 0, totalPayment: 0, netBalance: 0, count: 0 };

    // Match by customerId — avoids false negatives when names have slight differences
    const customerEntries = entries.filter(
      (e) => e.customerId === selectedCustomer.id
    );

    let totalCredit = 0;
    let totalPayment = 0;

    customerEntries.forEach((e) => {
      if (e.type === "CREDIT") {
        totalCredit += e.amount;
      } else {
        totalPayment += e.amount;
      }
    });

    return {
      totalCredit,
      totalPayment,
      netBalance: totalCredit - totalPayment,
      count: customerEntries.length,
    };
  }, [selectedCustomer, entries]);

  // Selected customer cylinder statistics filtered by date range
  const cylinderStats = useMemo(() => {
    if (!selectedCustomer || !selectedCustomer.deliveries) {
      return { totalDelivered: 0, totalReturned: 0, totalPending: 0 };
    }

    let list = selectedCustomer.deliveries;

    if (dateFrom) {
      const fromTime = new Date(dateFrom).getTime();
      list = list.filter((d) => new Date(d.date).getTime() >= fromTime);
    }

    if (dateTo) {
      const toTime = new Date(dateTo).getTime() + 86400000; // include full day
      list = list.filter((d) => new Date(d.date).getTime() <= toTime);
    }

    let totalDelivered = 0;
    let totalReturned = 0;

    list.forEach((d) => {
      totalDelivered += d.deliveredQty;
      totalReturned += d.returnedQty;
    });

    return {
      totalDelivered,
      totalReturned,
      totalPending: Math.max(0, totalDelivered - totalReturned),
    };
  }, [selectedCustomer, dateFrom, dateTo]);

  const filteredCustomerEntries = useMemo(() => {
    if (!selectedCustomer) return [];

    let list = entries.filter((e) => e.customerId === selectedCustomer.id);

    if (txFilter === "CREDIT") {
      list = list.filter((e) => e.type === "CREDIT");
    } else if (txFilter === "PAYMENT") {
      list = list.filter((e) => e.type === "PAYMENT");
    }

    if (dateFrom) {
      const fromTime = new Date(dateFrom).getTime();
      list = list.filter((e) => new Date(e.date).getTime() >= fromTime);
    }

    if (dateTo) {
      const toTime = new Date(dateTo).getTime() + 86400000; // include full day
      list = list.filter((e) => new Date(e.date).getTime() <= toTime);
    }

    // Sort chronologically ascending to calculate running balance correctly
    const chronological = [...list].sort((a, b) => {
      const timeA = new Date(a.date).getTime();
      const timeB = new Date(b.date).getTime();
      if (timeA !== timeB) return timeA - timeB;
      
      // If dates are identical (same day), sort by database createdAt time
      const createA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const createB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (createA !== createB) return createA - createB;

      // Safe fallback to id to keep the sorting stable
      return a.id.localeCompare(b.id);
    });

    // Calculate running balance
    let running = 0;
    const withRunningBalance = chronological.map((e) => {
      if (e.type === "CREDIT") {
        running += e.amount;
      } else {
        running -= e.amount;
      }
      return { ...e, runningBalance: running };
    });

    // Return descending for UI presentation
    return withRunningBalance.reverse();
  }, [selectedCustomer, entries, txFilter, dateFrom, dateTo]);

  async function handleExportPDF() {
    if (!selectedCustomer) return;
    const agency = await getClientAgencyHeader();
    const netText = customerStats.netBalance > 0 ? "Outstanding Due" : "Settled/Advance";
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: `Customer Credit Statement - ${selectedCustomer.name}`,
      subtitle: `Consumer No: ${selectedCustomer.customerCode ?? "N/A"} | Mobile: ${selectedCustomer.phone}`,
      filename: `statement_${selectedCustomer.name.replace(/\s+/g, "_")}.pdf`,
      orientation: "portrait",
      accentColor: [30, 58, 138],
      kpis: [
        { label: "Total Credit", value: pdfCurrency(customerStats.totalCredit), tone: "warning" },
        { label: "Total Paid", value: pdfCurrency(customerStats.totalPayment), tone: "positive" },
        { label: netText, value: pdfCurrency(Math.abs(customerStats.netBalance)), tone: customerStats.netBalance > 0 ? "negative" : "positive" },
      ],
      sections: [
        {
          kind: "keyValue",
          heading: "Customer Account Info",
          pairs: [
            { label: "Customer Name", value: selectedCustomer.name },
            { label: "Account Type", value: selectedCustomer.type },
            { label: "Consumer No", value: selectedCustomer.customerCode ?? "N/A" },
            { label: "Mobile", value: selectedCustomer.phone },
            { label: "Address", value: selectedCustomer.address ?? "No address recorded" },
          ],
          columns: 2,
        },
        {
          kind: "table",
          heading: "Transaction Ledger",
          head: [["Date", "Type", "Details", "Amount (Rs.)", "Running Balance (Rs.)"]],
          body: [...filteredCustomerEntries].reverse().map((e) => [
            new Date(e.date).toLocaleDateString("en-IN"),
            e.type === "CREDIT" ? "Credit Given" : "Payment Received",
            e.description ?? "-",
            pdfCurrency(e.amount),
            pdfCurrency(e.runningBalance),
          ]),
          columnStyles: { 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" } },
        },
      ],
      signatures: ["Customer Sign", "Authorized Signatory"],
    });
  }

  async function handleExportCreditExcel() {
    if (!selectedCustomer) return;
    await exportSheetsToExcel(`Credit_Statement_${selectedCustomer.name.replace(/\s+/g, "_")}.xlsx`, [
      {
        name: "Credit Statement",
        title: `Customer Credit Statement - ${selectedCustomer.name}`,
        subtitle: `Phone: ${selectedCustomer.phone} | Code: ${selectedCustomer.customerCode ?? "N/A"}`,
        orientation: "landscape",
        kpis: [
          { label: "Total Credit", value: customerStats.totalCredit, type: "currency" },
          { label: "Total Paid", value: customerStats.totalPayment, type: "currency" },
          { label: "Net Balance", value: customerStats.netBalance, type: "currency" },
        ],
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Type", key: "type", type: "text" },
          { header: "Details / Description", key: "description", type: "text", wrap: true, width: 32 },
          { header: "Credit (+)", key: "credit", type: "currency", sumTotal: true },
          { header: "Payment (-)", key: "payment", type: "currency", sumTotal: true },
          { header: "Running Balance", key: "runningBalance", type: "currency" },
        ],
        rows: [...filteredCustomerEntries].reverse().map((e) => ({
          date: new Date(e.date).toLocaleDateString("en-IN"),
          type: e.type === "CREDIT" ? "Credit Given" : "Payment Received",
          description: e.description ?? "",
          credit: e.type === "CREDIT" ? e.amount : 0,
          payment: e.type !== "CREDIT" ? e.amount : 0,
          runningBalance: e.runningBalance,
        })),
      },
    ]);
  }

  function handleEntry(e: React.FormEvent) {
    e.preventDefault();
    const parsed = CreditEntrySchema.safeParse(form);
    if (!parsed.success) {
      setError(firstError(parsed.error));
      return;
    }

    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    fd.append("addedById", userId);

    startTransition(async () => {
      const result = editingEntry
        ? await updateCreditEntry(editingEntry.id, fd)
        : await createCreditEntry(fd);

      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.entry) {
        if (editingEntry) {
          setEntries((prev) =>
            prev.map((item) => (item.id === editingEntry.id ? result.entry! : item))
          );
        } else {
          setEntries((prev) => [result.entry!, ...prev]);
        }
        setModalOpen(false);
        setEditingEntry(null);
        setForm({
          customerId: "",
          type: "CREDIT",
          amount: "",
          description: "",
          date: new Date().toISOString().split("T")[0],
        });
      }
    });
  }

  function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!customerForm.name.trim()) {
      setError("Name is required");
      return;
    }
    if (!/^[a-zA-Z\s]+$/.test(customerForm.name)) {
      setError("Name: only alphabetic characters allowed");
      return;
    }
    if (!customerForm.phone.trim()) {
      setError("Phone is required");
      return;
    }
    if (!/^\d{10}$/.test(customerForm.phone)) {
      setError("Phone: must be 10 digits only");
      return;
    }

    const fd = new FormData();
    Object.entries(customerForm).forEach(([k, v]) => fd.append(k, v));

    startTransition(async () => {
      const result = await addCustomer(fd);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.customer) {
        const newCust: CustomerWithDeliveries = {
          ...result.customer,
          deliveries: [],
        };
        setAllCustomers((prev) => [...prev, newCust]);
        setAddCustomerModal(false);
        setCustomerForm({ name: "", phone: "", address: "", type: "COMMERCIAL", customerCode: "" });
      }
    });
  }

  const quickAmounts = [500, 1000, 2000, 5000, 10000];

  return (
    <div className="max-w-[1600px] mx-auto grid lg:grid-cols-3 gap-4 pb-8">
      {/* Left Column: Customer Directory */}
      <div
        className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        style={{ borderTopWidth: "2px", borderTopColor: "#2563EB" }}
      >
        {/* Header and Controls */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="flex items-center justify-between mb-3.5 gap-2">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Customer Directory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {filteredCustomers.length} active commercial accounts
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setAddCustomerModal(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-md font-semibold transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add New
              </button>
            )}
          </div>

          {/* Search Type Filter pills */}
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-900 p-0.5 rounded-md mb-3 border border-slate-200 dark:border-slate-700">
            {(["ALL", "CODE", "NAME", "PHONE"] as SearchMode[]).map((mode) => (
              <button
                type="button"
                key={mode}
                onClick={() => setSearchMode(mode)}
                className={`flex-1 py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  searchMode === mode
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {mode === "ALL" && "All"}
                {mode === "CODE" && "Cons. No"}
                {mode === "NAME" && "Name"}
                {mode === "PHONE" && "Mobile"}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                searchMode === "ALL"
                  ? "Search by connection code, name, or phone..."
                  : searchMode === "CODE"
                  ? "Search by consumer connection code..."
                  : searchMode === "NAME"
                  ? "Search by name..."
                  : "Search by 10-digit mobile..."
              }
              className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition"
            />
          </div>
        </div>

        {/* Customer Scrolling List */}
        <div className="overflow-y-auto max-h-[calc(100vh-310px)] min-h-[400px] divide-y divide-slate-100 dark:divide-slate-800">
          {filteredCustomers.map((c) => {
            const balance = customerBalances[c.id] ?? 0;
            const isCommercial = c.type === "COMMERCIAL";
            const isSelected = selectedCustomer?.id === c.id;

            return (
              <button
                type="button"
                key={c.id}
                onClick={() => {
                  setSelectedCustomer(c);
                  setTxFilter("ALL");
                  setDateFrom("");
                  setDateTo("");
                }}
                className={`w-full px-4 py-3 flex items-center justify-between transition-colors text-left border-l-2 cursor-pointer ${
                  isSelected
                    ? "bg-blue-50/60 dark:bg-blue-500/10 border-l-blue-600"
                    : "border-l-transparent hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-md flex items-center justify-center font-semibold text-xs flex-shrink-0 ${
                      isCommercial
                        ? "bg-blue-600 text-white"
                        : "bg-emerald-600 text-white"
                    }`}
                  >
                    {c.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {c.name}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {c.customerCode && (
                        <span className="bg-slate-100 dark:bg-slate-800 px-1.5 py-0.2 rounded text-[10px] text-slate-600 dark:text-slate-300">
                          #{c.customerCode}
                        </span>
                      )}
                      <span className="truncate">{c.phone}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right flex-shrink-0 pl-2">
                  <p
                    className={`text-xs sm:text-sm font-mono font-semibold tabular-nums ${
                      balance > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : balance < 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-400"
                    }`}
                  >
                    {formatCurrency(Math.abs(balance))}
                  </p>
                  <div className="mt-1">
                    <ErpStatusChip
                      status={balance > 0 ? "REJECTED" : balance < 0 ? "CONFIRMED" : "UNPUNCHED"}
                      label={balance > 0 ? "Due" : balance < 0 ? "Advance" : "Settled"}
                    />
                  </div>
                </div>
              </button>
            );
          })}

          {filteredCustomers.length === 0 && (
            <div className="px-4 py-16 text-center text-slate-400">
              <div className="w-12 h-12 mx-auto bg-slate-50 dark:bg-slate-800 rounded-md flex items-center justify-center mb-3 border border-slate-200 dark:border-slate-700">
                <User className="w-6 h-6 text-slate-400" />
              </div>
              <p className="font-semibold text-slate-700 dark:text-slate-200 text-xs">
                No Customers Matched
              </p>
              <p className="text-[11px] text-slate-400 mt-1 max-w-[200px] mx-auto">
                Try tweaking your search keywords or filter tab.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Right 2 Columns: Detailed view / Ledger statement */}
      <div className="lg:col-span-2 bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden min-h-[500px]">
        {!selectedCustomer ? (
          <div className="flex flex-col items-center justify-center flex-1 py-28 px-6 text-center">
            <div className="w-14 h-14 bg-slate-50 dark:bg-slate-800/80 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 mb-4">
              <CreditCard className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            </div>
            <h3 className="font-semibold text-slate-900 dark:text-white text-base">
              Select Customer Profile
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm leading-relaxed">
              Choose a customer from the directory to view outstanding invoices, cylinder logs, record ledger credits, and export statements.
            </p>
          </div>
        ) : (
          <div className="flex flex-col flex-1">
            {/* Customer Header Panel */}
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-md flex items-center justify-center font-bold text-base bg-blue-600 text-white shrink-0">
                  {selectedCustomer.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-slate-900 dark:text-white text-base">
                      {selectedCustomer.name}
                    </h3>
                    <ErpStatusChip status="LOADED" label={selectedCustomer.type} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                    <span className="flex items-center gap-1">
                      <Hash className="w-3 h-3" />
                      {selectedCustomer.customerCode ?? "No Code"}
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {selectedCustomer.phone}
                    </span>
                    {selectedCustomer.address && (
                      <>
                        <span>·</span>
                        <span className="flex items-center gap-1 truncate max-w-[220px] font-sans">
                          <MapPin className="w-3 h-3 shrink-0" />
                          {selectedCustomer.address}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <ExportActions
                  onExportPDF={handleExportPDF}
                  onExportExcel={handleExportCreditExcel}
                  pdfLabel="Statement PDF"
                  excelLabel="Statement Excel"
                />
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        customerId: selectedCustomer.id,
                        type: "CREDIT",
                        amount: "",
                        description: "",
                        date: new Date().toISOString().split("T")[0],
                      });
                      setError("");
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 h-9 bg-blue-600 hover:bg-blue-700 text-white px-3.5 rounded-md text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Log Transaction
                  </button>
                )}
              </div>
            </div>

            {/* Credit & Cylinder KPI Rows */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/40 dark:bg-slate-900/30">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div
                  className="bg-white dark:bg-[#0F172A] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col"
                  style={{ borderTopWidth: "2px", borderTopColor: "#E11D48" }}
                >
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Credit Given
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-rose-500 flex-shrink-0" />
                    {formatCurrency(customerStats.totalCredit)}
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    Outstanding dues invoiced
                  </span>
                </div>
                <div
                  className="bg-white dark:bg-[#0F172A] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col"
                  style={{ borderTopWidth: "2px", borderTopColor: "#10B981" }}
                >
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Payments Recd
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
                    <TrendingDown className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                    {formatCurrency(customerStats.totalPayment)}
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    Total revenue collected
                  </span>
                </div>
                <div
                  className="bg-white dark:bg-[#0F172A] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col"
                  style={{
                    borderTopWidth: "2px",
                    borderTopColor: customerStats.netBalance > 0 ? "#E11D48" : "#10B981",
                  }}
                >
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Current Balance
                  </span>
                  <span
                    className={`text-lg font-bold font-mono tabular-nums mt-1 flex items-center gap-1.5 ${
                      customerStats.netBalance > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {customerStats.netBalance > 0 ? (
                      <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                    ) : (
                      <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                    )}
                    {formatCurrency(Math.abs(customerStats.netBalance))}
                  </span>
                  <span
                    className={`text-[11px] font-medium mt-0.5 ${
                      customerStats.netBalance > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {customerStats.netBalance > 0
                      ? "Due amount to collect"
                      : "Advance deposit balance"}
                  </span>
                </div>
              </div>

              {/* Cylinder Statistics Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                      Total Refills
                    </span>
                    <span className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {cylinderStats.totalDelivered} pcs
                    </span>
                  </div>
                  <ArrowUpCircle className="w-4 h-4 text-blue-500 shrink-0" />
                </div>
                <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                      Empty Returned
                    </span>
                    <span className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {cylinderStats.totalReturned} pcs
                    </span>
                  </div>
                  <ArrowDownCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>
                <div className="bg-white dark:bg-[#0F172A] p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                      Empty Pending
                    </span>
                    <span
                      className={`text-base font-bold font-mono tabular-nums ${
                        cylinderStats.totalPending > 0
                          ? "text-violet-600 dark:text-violet-400"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {cylinderStats.totalPending} pcs
                    </span>
                  </div>
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 ${
                      cylinderStats.totalPending > 0 ? "text-violet-500" : "text-slate-400"
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Filter controls */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Type:</span>
                <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                  {(["ALL", "CREDIT", "PAYMENT"] as TxFilter[]).map((f) => (
                    <button
                      type="button"
                      key={f}
                      onClick={() => setTxFilter(f)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        txFilter === f
                          ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {f === "ALL" ? "All" : f === "CREDIT" ? "Credit" : "Payments"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Date Filters */}
              <div className="flex items-center gap-2 flex-wrap">
                <DateRangePicker
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  onChange={(from, to) => {
                    setDateFrom(from);
                    setDateTo(to);
                  }}
                />
                {(dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                    }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium ml-1 cursor-pointer"
                  >
                    Reset Date
                  </button>
                )}
              </div>
            </div>

            {/* Timeline Transactions Area */}
            <div className="overflow-y-auto max-h-[calc(100vh-390px)] min-h-[300px] p-4 sm:p-5 bg-slate-50/40 dark:bg-slate-900/20">
              {filteredCustomerEntries.length === 0 ? (
                <div className="text-center py-16 text-slate-400">
                  <div className="w-12 h-12 bg-slate-50 dark:bg-slate-800 rounded-md flex items-center justify-center mx-auto mb-3 border border-slate-200 dark:border-slate-700">
                    <FileText className="w-5 h-5 text-slate-400" />
                  </div>
                  <p className="font-semibold text-slate-700 dark:text-slate-200 text-xs">
                    No Transaction Records Found
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 max-w-[260px] mx-auto">
                    Try adjusting the transaction filters or calendar dates.
                  </p>
                </div>
              ) : (
                <div className="relative border-l-2 border-slate-200 dark:border-slate-800 ml-3 pl-5 space-y-3">
                  {filteredCustomerEntries.map((entry) => {
                    const isCredit = entry.type === "CREDIT";

                    return (
                      <div key={entry.id} className="relative">
                        <span
                          className={`absolute -left-[27px] top-2 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                            isCredit ? "bg-rose-500" : "bg-emerald-500"
                          }`}
                        />

                        {/* Transaction Card */}
                        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div
                              className={`w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0 ${
                                isCredit
                                  ? "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                  : "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              }`}
                            >
                              {isCredit ? (
                                <ArrowUpCircle className="w-4 h-4" />
                              ) : (
                                <ArrowDownCircle className="w-4 h-4" />
                              )}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <ErpStatusChip
                                  status={isCredit ? "REJECTED" : "CONFIRMED"}
                                  label={isCredit ? "Credit Given" : "Payment Recd"}
                                />
                                <span className="text-[11px] font-mono text-slate-400">
                                  {formatDate(entry.date)}
                                </span>
                              </div>
                              <p className="text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-medium mt-1.5">
                                {entry.description || (isCredit ? "Credit given" : "Payment received")}
                              </p>
                              <div className="flex items-center gap-2.5 mt-1.5 flex-wrap">
                                <span className="inline-flex text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                  Recorded by {entry.addedBy.name}
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingEntry(entry);
                                      setForm({
                                        customerId: entry.customerId,
                                        type: entry.type,
                                        amount: String(entry.amount),
                                        description: entry.description || "",
                                        date: new Date(entry.date).toISOString().split("T")[0],
                                      });
                                      setError("");
                                      setModalOpen(true);
                                    }}
                                    className="text-[11px] text-blue-600 dark:text-blue-400 font-medium inline-flex items-center gap-1 cursor-pointer hover:underline"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Edit
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right border-t md:border-t-0 border-slate-100 dark:border-slate-800 pt-2 md:pt-0 flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-1">
                            <div>
                              <p className="text-[10px] font-medium text-slate-400 md:hidden">Amount</p>
                              <p
                                className={`text-sm font-mono font-bold tabular-nums ${
                                  isCredit
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-emerald-600 dark:text-emerald-400"
                                }`}
                              >
                                {isCredit ? "+" : "-"}
                                {formatCurrency(entry.amount)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-medium text-slate-400 md:hidden">Running Bal</p>
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                Bal: {formatCurrency((entry as any).runningBalance)}
                              </p>
                            </div>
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

      {/* Log Credit/Payment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingEntry(null);
        }}
        title={editingEntry ? "Edit Transaction Record" : "New Transaction Entry"}
        size="sm"
      >
        <form onSubmit={handleEntry} className="space-y-4">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
              {error}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Entry Category
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  type: "CREDIT",
                  label: "Credit Extended",
                  color:
                    "border-rose-500 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300",
                },
                {
                  type: "PAYMENT",
                  label: "Payment Received",
                  color:
                    "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                },
              ].map((t) => (
                <button
                  key={t.type}
                  type="button"
                  onClick={() => setForm({ ...form, type: t.type })}
                  className={`py-2.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                    form.type === t.type
                      ? t.color
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Amount (₹)
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="0.00"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-semibold"
              required
            />

            <div className="flex flex-wrap gap-1.5 mt-2">
              {quickAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setForm({ ...form, amount: String(amt) })}
                  className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded text-xs font-mono font-semibold transition-colors cursor-pointer"
                >
                  +₹{amt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Date
            </label>
            <CalendarPicker
              value={form.date}
              onChange={(d) => setForm({ ...form, date: d })}
              clearable={false}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                Description
              </label>
              <span className="text-[10px] font-mono text-slate-400">
                {form.description.length}/100
              </span>
            </div>
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value.slice(0, 100) })}
              placeholder="e.g., Bank transfer, monthly settlement"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingEntry(null);
              }}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isPending ? "Saving..." : "Save Entry"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Customer Modal */}
      <Modal
        open={addCustomerModal}
        onClose={() => setAddCustomerModal(false)}
        title="Enroll Commercial Profile"
        size="md"
      >
        <form onSubmit={handleAddCustomer} className="space-y-4">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
              {error}
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Business Name *
              </label>
              <input
                value={customerForm.name}
                onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                placeholder="e.g., Sharma Restaurant"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Consumer Code / No
              </label>
              <input
                value={customerForm.customerCode}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, customerCode: e.target.value })
                }
                placeholder="e.g., INDANE-2384"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Phone Number *
            </label>
            <input
              type="tel"
              value={customerForm.phone}
              onChange={(e) =>
                setCustomerForm({
                  ...customerForm,
                  phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                })
              }
              placeholder="9876543210"
              maxLength={10}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Address
            </label>
            <input
              value={customerForm.address}
              onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
              placeholder="e.g., Shop No. 12, Market Square"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAddCustomerModal(false)}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isPending ? "Adding..." : "Add Profile"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
