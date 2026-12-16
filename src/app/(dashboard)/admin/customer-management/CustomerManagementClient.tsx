"use client";

import { useState, useTransition, useEffect, useCallback } from "react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";
import {
  createCustomer,
  updateCustomer,
  toggleCustomerStatus,
  deleteCustomer,
  deleteSelectedCustomers,
  deleteAllCustomers,
  recoverCustomer,
  recoverSelectedCustomers,
  permanentDeleteCustomer,
  permanentDeleteSelectedCustomers,
  getCustomerLinkedHistory,
  unlinkCustomerRecord,
  unlinkAllCustomerRecords,
  getCustomersPaginated,
  regenerateCustomerPortalToken,
} from "@/app/actions/customers";
import { Modal } from "@/components/ui/Modal";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { BulkImportModal } from "@/components/customers/BulkImportModal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";
import { toast } from "sonner";
import { CustomerSchema, customerRuleError } from "@/lib/validation/customers";
import { firstError, formDataToObject } from "@/lib/validation/common";
import {
  Plus, Search, Edit2, Trash2, Users, Phone, MapPin,
  Building2, User, FileText, CheckCircle, XCircle, Hash,
  Mail, CreditCard, RefreshCw, FileSpreadsheet, RotateCcw,
  ChevronLeft, ChevronRight, Loader2, AlertTriangle, CheckSquare, Square,
  Unlink, Link2, ExternalLink, ShieldAlert, Clock, AlertCircle,
} from "lucide-react";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  areaRoute?: string | null;
  type: "DOMESTIC" | "COMMERCIAL";
  customerCode: string | null;
  portalToken?: string | null;
  email: string | null;
  gstNumber: string | null;
  contactPerson: string | null;
  businessType: string | null;
  isActive: boolean;
  isDeleted?: boolean;
  deletedAt?: string | null;
  createdAt: string;
}

interface Props {
  initialCustomers: Customer[];
  canDelete: boolean;
  initialCounts?: {
    domestic: number;
    commercial: number;
    active: number;
    inactive: number;
    deleted?: number;
  };
}

const BUSINESS_TYPES = [
  "Hotel", "Restaurant", "Dhaba", "School", "College", "Hospital",
  "Bakery", "Canteen", "Factory", "Caterer", "Other",
];

const inputClass =
  "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20";
const labelClass = "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1";
const labelStyle = undefined;

function EmptyState({ tab }: { tab: "DOMESTIC" | "COMMERCIAL" | "DELETED" }) {
  if (tab === "DELETED") {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="w-12 h-12 rounded-lg flex items-center justify-center mb-3 bg-slate-100 dark:bg-slate-800">
          <Trash2 className="w-6 h-6 text-slate-400 dark:text-slate-500" />
        </div>
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Trash is empty</p>
        <p className="text-xs mt-1 text-slate-500 dark:text-slate-400 max-w-md px-4">
          No soft-deleted customers found. Deleted customers will appear here for recovery or unlinking.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-16 text-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      <div className="w-12 h-12 rounded-lg flex items-center justify-center mb-3 bg-slate-100 dark:bg-slate-800">
        {tab === "DOMESTIC" ? (
          <User className="w-6 h-6 text-slate-400 dark:text-slate-500" />
        ) : (
          <Building2 className="w-6 h-6 text-slate-400 dark:text-slate-500" />
        )}
      </div>
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
        No {tab === "DOMESTIC" ? "regular" : "commercial"} customers yet
      </p>
      <p className="text-xs mt-1 text-slate-500 dark:text-slate-400">
        Add your first {tab === "DOMESTIC" ? "domestic connection holder" : "commercial establishment"}
      </p>
    </div>
  );
}

export function CustomerManagementClient({ initialCustomers, canDelete, initialCounts }: Props) {
  const confirm = useConfirm();
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const [activeTab, setActiveTab] = useState<"DOMESTIC" | "COMMERCIAL" | "DELETED">("DOMESTIC");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("customers");
  const CUST_TABS = ["DOMESTIC", "COMMERCIAL", "DELETED"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, CUST_TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState<number>(
    initialCounts
      ? (activeTab === "DOMESTIC"
          ? initialCounts.domestic
          : activeTab === "COMMERCIAL"
          ? initialCounts.commercial
          : initialCounts.deleted || 0)
      : initialCustomers.length
  );
  const [totalPages, setTotalPages] = useState<number>(
    Math.ceil(
      (initialCounts
        ? (activeTab === "DOMESTIC"
            ? initialCounts.domestic
            : activeTab === "COMMERCIAL"
            ? initialCounts.commercial
            : initialCounts.deleted || 0)
        : initialCustomers.length) / 50
    ) || 1
  );
  const [isFetching, setIsFetching] = useState(false);
  const [counts, setCounts] = useState({
    domestic: initialCounts?.domestic ?? initialCustomers.filter(c => c.type === "DOMESTIC" && !c.isDeleted).length,
    commercial: initialCounts?.commercial ?? initialCustomers.filter(c => c.type === "COMMERCIAL" && !c.isDeleted).length,
    active: initialCounts?.active ?? initialCustomers.filter(c => c.isActive && !c.isDeleted).length,
    inactive: initialCounts?.inactive ?? initialCustomers.filter(c => !c.isActive && !c.isDeleted).length,
    deleted: initialCounts?.deleted ?? initialCustomers.filter(c => c.isDeleted).length,
  });

  // Modal states
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null);
  const [viewCustomer, setViewCustomer] = useState<Customer | null>(null);
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);
  const [, startTransition] = useTransition();

  // Clear selection on tab or page change
  useEffect(() => {
    setSelectedIds([]);
  }, [activeTab, page]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAllVisible() {
    const visibleIds = customers.map((c) => c.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function deselectAll() {
    setSelectedIds([]);
  }

  // ── Fetch paginated customers ─────────────────────────────────────────────
  const loadCustomers = useCallback(async () => {
    setIsFetching(true);
    try {
      const isDeletedTab = activeTab === "DELETED";
      const res = await getCustomersPaginated({
        page,
        limit: 50,
        search: debouncedSearch,
        type: isDeletedTab ? "ALL" : activeTab,
        status: statusFilter,
        isDeleted: isDeletedTab,
      });

      if (res && "customers" in res && res.customers) {
        setCustomers(res.customers as unknown as Customer[]);
        setTotalCount(res.total || 0);
        setTotalPages(res.totalPages || 1);
        if (res.counts) {
          setCounts(prev => ({
            ...prev,
            domestic: res.counts?.domestic ?? prev.domestic,
            commercial: res.counts?.commercial ?? prev.commercial,
            deleted: res.counts?.deleted ?? prev.deleted,
          }));
        }
      }
    } catch (err) {
      console.error("Failed to load customers:", err);
    } finally {
      setIsFetching(false);
    }
  }, [page, debouncedSearch, activeTab, statusFilter]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  // Reset to page 1 on tab or filter change
  useEffect(() => {
    setPage(1);
  }, [activeTab, statusFilter]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  function copyPortalLink(c: Customer) {
    if (!c.portalToken) {
      toast.error("Portal link is not available for this customer yet.");
      return;
    }
    const url = `${window.location.origin}/customer/${c.portalToken}`;
    navigator.clipboard.writeText(url).then(
      () => toast.success(`Copied portal link for ${c.name}`),
      () => toast.error("Failed to copy link to clipboard")
    );
  }

  async function handleRegeneratePortalLink(customerId: string) {
    const res = await regenerateCustomerPortalToken(customerId);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    if (res.portalToken) {
      setCustomers((prev) => prev.map((c) => (c.id === customerId ? { ...c, portalToken: res.portalToken! } : c)));
      setViewCustomer((prev) => (prev && prev.id === customerId ? { ...prev, portalToken: res.portalToken! } : prev));
      toast.success("Customer portal link rotated. Old links are now invalid.");
    }
  }

  // ── Soft Deletion (1st step delete -> moves to Trash) ─────────────────────
  async function handleDelete(c: Customer) {
    const ok = await confirm({
      title: "Delete Customer (Move to Trash)",
      message: `Are you sure you want to delete customer "${c.name}"? This customer will be deactivated and moved to the "Deleted Customers / Trash" tab. All past delivery records, invoices, and payment histories remain preserved.`,
      confirmText: "Move to Trash",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await deleteCustomer(c.id);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Customer "${c.name}" moved to Trash.`);
      loadCustomers();
    });
  }

  async function handleDeleteSelected() {
    if (selectedIds.length === 0) return;

    const ok = await confirm({
      title: "Move Selected to Trash?",
      message: `Are you sure you want to move the ${selectedIds.length} selected customer(s) to Trash? They can be restored or permanently unlinked later.`,
      confirmText: `Move ${selectedIds.length} to Trash`,
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await deleteSelectedCustomers(selectedIds);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Successfully moved ${res.count ?? selectedIds.length} customer(s) to Trash.`);
      setSelectedIds([]);
      loadCustomers();
    });
  }

  async function handleDeleteAll() {
    const label = activeTab === "DOMESTIC" ? "Regular (Domestic)" : "Commercial";
    const ok = await confirm({
      title: `Move ALL ${label} Customers to Trash?`,
      message: `You are about to move all ${totalCount.toLocaleString()} ${label} customers to the Trash tab. Historical invoices and deliveries will stay intact.`,
      confirmText: `Move All (${totalCount.toLocaleString()}) to Trash`,
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await deleteAllCustomers(activeTab as "DOMESTIC" | "COMMERCIAL");
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Successfully moved ${res.count ?? totalCount} ${label} customer(s) to Trash.`);
      setSelectedIds([]);
      loadCustomers();
    });
  }

  // ── Restore / Recover Customers ───────────────────────────────────────────
  async function handleRecover(c: Customer) {
    const ok = await confirm({
      title: "Restore Customer",
      message: `Restore customer "${c.name.replace(/\s*\(Deleted\)$/i, "")}" back to the active customer list?`,
      confirmText: "Restore Customer",
      cancelText: "Cancel",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await recoverCustomer(c.id);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Customer restored successfully.`);
      loadCustomers();
    });
  }

  async function handleRecoverSelected() {
    if (selectedIds.length === 0) return;

    const ok = await confirm({
      title: "Restore Selected Customers?",
      message: `Restore ${selectedIds.length} selected customer(s) back to active status?`,
      confirmText: `Restore (${selectedIds.length})`,
      cancelText: "Cancel",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await recoverSelectedCustomers(selectedIds);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Restored ${res.count ?? selectedIds.length} customer(s).`);
      setSelectedIds([]);
      loadCustomers();
    });
  }

  // ── Permanent Deletion & Unlinking ────────────────────────────────────────
  async function handlePermanentDelete(c: Customer) {
    const ok = await confirm({
      title: "Permanently Delete Customer",
      message: `PERMANENT ACTION: Are you sure you want to permanently delete "${c.name}" from the database? If this customer has linked invoices or delivery history, you will need to unlink those records first to preserve financial audits.`,
      confirmText: "Permanently Delete",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await permanentDeleteCustomer(c.id);
      if (!res.success && res.error) {
        toast.error(res.error);
        // Open the linked records history modal automatically so user can review and unlink easily
        setHistoryCustomer(c);
        return;
      }
      toast.success(`Customer "${c.name}" permanently deleted.`);
      loadCustomers();
    });
  }

  async function handlePermanentDeleteSelected() {
    if (selectedIds.length === 0) return;

    const ok = await confirm({
      title: "Permanently Delete Selected Customers?",
      message: `PERMANENT ACTION: Attempting to permanently delete ${selectedIds.length} customer records. Any customers with active linked records will be skipped until unlinked.`,
      confirmText: `Permanently Delete (${selectedIds.length})`,
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await permanentDeleteSelectedCustomers(selectedIds);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Permanently deleted ${res.count ?? 0} customer(s).`);
      setSelectedIds([]);
      loadCustomers();
    });
  }

  // ── Add customer form submit ──────────────────────────────────────────────
  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const fd = new FormData(e.currentTarget);
    fd.set("type", activeTab === "COMMERCIAL" ? "COMMERCIAL" : "DOMESTIC");
    const parsed = CustomerSchema.safeParse(formDataToObject(fd));
    if (!parsed.success) {
      setFormError(firstError(parsed.error));
      return;
    }
    const ruleErr = customerRuleError(parsed.data.type, parsed.data);
    if (ruleErr) {
      setFormError(ruleErr);
      return;
    }
    setFormLoading(true);

    startTransition(async () => {
      const res = await createCustomer(fd);
      setFormLoading(false);
      if ("error" in res && res.error) {
        setFormError(res.error);
        return;
      }
      setAddOpen(false);
      toast.success("Customer added successfully.");
      loadCustomers();
    });
  }

  // ── Edit customer form submit ─────────────────────────────────────────────
  async function handleEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editCustomer) return;
    setFormError("");
    const fd = new FormData(e.currentTarget);
    const parsed = CustomerSchema.omit({ type: true }).safeParse(formDataToObject(fd));
    if (!parsed.success) {
      setFormError(firstError(parsed.error));
      return;
    }
    const ruleErr = customerRuleError(editCustomer.type, { ...parsed.data, type: editCustomer.type });
    if (ruleErr) {
      setFormError(ruleErr);
      return;
    }
    setFormLoading(true);

    startTransition(async () => {
      const res = await updateCustomer(editCustomer.id, fd);
      setFormLoading(false);
      if ("error" in res && res.error) {
        setFormError(res.error);
        return;
      }
      setEditCustomer(null);
      toast.success("Customer updated successfully.");
      loadCustomers();
    });
  }

  // ── Toggle customer status ────────────────────────────────────────────────
  async function handleToggle(id: string) {
    startTransition(async () => {
      const res = await toggleCustomerStatus(id);
      if ("error" in res) return;
      setCustomers((prev) =>
        prev.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c))
      );
    });
  }

  const addTypeLabel = activeTab === "COMMERCIAL" ? "Commercial Customer" : "Regular Customer";

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Stats strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpMiniStatTile
          label="Regular Customers"
          value={counts.domestic.toLocaleString()}
          subtext="Domestic connections"
          icon={<User className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Commercial Customers"
          value={counts.commercial.toLocaleString()}
          subtext="B2B & institutional"
          icon={<Building2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
          accentColor="#7C3AED"
        />
        <ErpMiniStatTile
          label="Active Status"
          value={counts.active.toLocaleString()}
          subtext="Eligible for dispatch"
          icon={<CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Trash / Deleted"
          value={counts.deleted.toLocaleString()}
          subtext="Recoverable archive"
          icon={<Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
          accentColor="#E11D48"
        />
      </div>

      {/* Tabs + Toolbar Container */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 sm:p-4 space-y-3">
        {/* Tabs */}
        {noTabsPermitted ? (
          <NoTabsPermittedBanner pageName="Customer Management" />
        ) : (
        <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
          {isTabAllowed("DOMESTIC") && (
            <button
              type="button"
              onClick={() => setActiveTab("DOMESTIC")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                effectiveTab === "DOMESTIC"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Regular Customers
              <span
                className={`ml-0.5 px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-semibold ${
                  effectiveTab === "DOMESTIC"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {counts.domestic.toLocaleString()}
              </span>
            </button>
          )}

          {isTabAllowed("COMMERCIAL") && (
            <button
              type="button"
              onClick={() => setActiveTab("COMMERCIAL")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                effectiveTab === "COMMERCIAL"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Commercial Customers
              <span
                className={`ml-0.5 px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-semibold ${
                  effectiveTab === "COMMERCIAL"
                    ? "bg-violet-600 text-white"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {counts.commercial.toLocaleString()}
              </span>
            </button>
          )}

          {canDelete && isTabAllowed("DELETED") && (
            <button
              type="button"
              onClick={() => setActiveTab("DELETED")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                effectiveTab === "DELETED"
                  ? "bg-rose-600 text-white"
                  : "text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Deleted / Trash
              <span
                className={`ml-0.5 px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-semibold ${
                  effectiveTab === "DELETED"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {counts.deleted.toLocaleString()}
              </span>
            </button>
          )}
        </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            {isFetching ? (
              <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            ) : (
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            )}
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === "DELETED"
                  ? "Search deleted customers by name, phone, code..."
                  : activeTab === "DOMESTIC"
                  ? "Search by name, phone, connection no..."
                  : "Search by name, phone, GST, reg no..."
              }
              className="w-full pl-8 pr-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {activeTab !== "DELETED" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-2 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none cursor-pointer focus:border-blue-600"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          )}

          {activeTab !== "DELETED" && (
            <ExportActions
              onExportPDF={async () => {
                const agency = await getClientAgencyHeader();
                await buildPdfReport({
                  agencyName: agency.name,
                  agencySubtitle: agency.subtitle,
                  title: `Customer Directory (${activeTab})`,
                  subtitle: `Loaded Page ${page} of ${totalPages} (${customers.length} records shown)`,
                  filename: `Customers_${activeTab}_Page${page}_${new Date().toISOString().slice(0, 10)}.pdf`,
                  orientation: "landscape",
                  kpis: [
                    { label: "Shown Records", value: pdfInt(customers.length), tone: "info" },
                    { label: "Total Domestic", value: pdfInt(counts.domestic), tone: "neutral" },
                    { label: "Total Commercial", value: pdfInt(counts.commercial), tone: "positive" },
                  ],
                  sections: [
                    {
                      kind: "table",
                      head: [["Code", "Customer Name", "Phone", "Type", "Area / Route", "Address", "GST No", "Status"]],
                      body: customers.map((c) => [
                        c.customerCode || "-",
                        c.name,
                        c.phone,
                        c.type,
                        c.areaRoute || "-",
                        c.address || "-",
                        c.gstNumber || "-",
                        c.isActive ? "Active" : "Inactive",
                      ]),
                    },
                  ],
                });
              }}
              onExportExcel={async () => {
                await exportSheetsToExcel(`Customers_${activeTab}_Page${page}_${new Date().toISOString().slice(0, 10)}.xlsx`, [
                  {
                    name: `${activeTab} Customers`,
                    title: `Customer Directory (${activeTab})`,
                    subtitle: `Page ${page} of ${totalPages} | Filter: ${statusFilter}`,
                    orientation: "landscape",
                    columns: [
                      { header: "Code", key: "code", type: "text" },
                      { header: "Name", key: "name", type: "text", width: 24 },
                      { header: "Phone", key: "phone", type: "text" },
                      { header: "Type", key: "type", type: "text" },
                      { header: "Area / Route", key: "areaRoute", type: "text" },
                      { header: "Address", key: "address", type: "text", wrap: true, width: 32 },
                      { header: "Email", key: "email", type: "text" },
                      { header: "GST Number", key: "gstNumber", type: "text" },
                      { header: "Status", key: "status", type: "text" },
                    ],
                    rows: customers.map((c) => ({
                      code: c.customerCode ?? "",
                      name: c.name,
                      phone: c.phone,
                      type: c.type,
                      areaRoute: c.areaRoute ?? "",
                      address: c.address ?? "",
                      email: c.email ?? "",
                      gstNumber: c.gstNumber ?? "",
                      status: c.isActive ? "Active" : "Inactive",
                    })),
                  },
                ]);
              }}
              disabled={customers.length === 0}
            />
          )}

          {activeTab !== "DELETED" && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Import Excel
            </button>
          )}

          {canDelete && activeTab !== "DELETED" && totalCount > 0 && (
            <button
              type="button"
              onClick={handleDeleteAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              Move All {activeTab === "DOMESTIC" ? "Regular" : "Commercial"} to Trash
            </button>
          )}

          {activeTab !== "DELETED" && (
            <button
              type="button"
              onClick={() => { setFormError(""); setAddOpen(true); }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add {addTypeLabel}
            </button>
          )}
        </div>
      </div>

      {/* Selected Action Banner */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-100">
          <div className="flex items-center gap-2 text-xs font-medium">
            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              <strong className="font-mono tabular-nums">{selectedIds.length}</strong> customer{selectedIds.length > 1 ? "s" : ""} selected
            </span>
            <button
              type="button"
              onClick={deselectAll}
              className="text-xs text-blue-600 dark:text-blue-400 underline hover:text-blue-800 dark:hover:text-blue-200 ml-2 cursor-pointer"
            >
              Clear Selection
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeTab === "DELETED" ? (
              <>
                <button
                  type="button"
                  onClick={handleRecoverSelected}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore Selected ({selectedIds.length})
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={handlePermanentDeleteSelected}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Permanently Delete ({selectedIds.length})
                  </button>
                )}
              </>
            ) : (
              canDelete && (
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Move Selected ({selectedIds.length}) to Trash
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Table / List View */}
      {customers.length === 0 ? (
        <EmptyState tab={activeTab} />
      ) : activeTab === "DOMESTIC" ? (
        <DomesticTable
          customers={customers}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAllVisible}
          onEdit={(c) => { setFormError(""); setEditCustomer(c); }}
          onToggle={handleToggle}
          onDelete={canDelete ? handleDelete : undefined}
          onView={setViewCustomer}
          onCopyPortalLink={copyPortalLink}
        />
      ) : activeTab === "COMMERCIAL" ? (
        <CommercialTable
          customers={customers}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAllVisible}
          onEdit={(c) => { setFormError(""); setEditCustomer(c); }}
          onToggle={handleToggle}
          onDelete={canDelete ? handleDelete : undefined}
          onView={setViewCustomer}
          onCopyPortalLink={copyPortalLink}
        />
      ) : (
        <DeletedCustomersTable
          customers={customers}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAllVisible}
          onRecover={handleRecover}
          onManageLinks={(c) => setHistoryCustomer(c)}
          onPermanentDelete={canDelete ? handlePermanentDelete : undefined}
          onView={setViewCustomer}
        />
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <div>
            Showing <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{((page - 1) * 50) + 1}</span> to{" "}
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{Math.min(page * 50, totalCount)}</span> of{" "}
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{totalCount.toLocaleString()}</span> customers
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
              className="flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <span className="px-2.5 py-1.5 font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isFetching}
              className="flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Add Modal ──────────────────────────────────────────────────────── */}
      <Modal
        open={addOpen}
        onClose={() => { setAddOpen(false); setFormError(""); }}
        title={`Add ${addTypeLabel}`}
        size="lg"
      >
        <form onSubmit={handleAdd} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 rounded-md text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              {formError}
            </div>
          )}
          {activeTab === "DOMESTIC" ? (
            <DomesticForm />
          ) : (
            <CommercialForm />
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="flex-1 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={formLoading}
              className="flex-1 py-2 rounded-md text-xs font-semibold text-white transition-colors disabled:opacity-60 bg-blue-600 hover:bg-blue-700 cursor-pointer"
            >
              {formLoading ? "Saving..." : `Add ${addTypeLabel}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* ── Edit Modal ─────────────────────────────────────────────────────── */}
      <Modal
        open={!!editCustomer}
        onClose={() => { setEditCustomer(null); setFormError(""); }}
        title={`Edit ${editCustomer?.type === "DOMESTIC" ? "Regular" : "Commercial"} Customer`}
        size="lg"
      >
        {editCustomer && (
          <form onSubmit={handleEdit} className="space-y-4">
            {formError && (
              <div className="px-3 py-2 rounded-md text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                {formError}
              </div>
            )}
            {editCustomer.type === "DOMESTIC" ? (
              <DomesticForm defaults={editCustomer} />
            ) : (
              <CommercialForm defaults={editCustomer} />
            )}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditCustomer(null)}
                className="flex-1 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={formLoading}
                className="flex-1 py-2 rounded-md text-xs font-semibold text-white transition-colors disabled:opacity-60 bg-blue-600 hover:bg-blue-700 cursor-pointer"
              >
                {formLoading ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── View Modal ─────────────────────────────────────────────────────── */}
      <Modal
        open={!!viewCustomer}
        onClose={() => setViewCustomer(null)}
        title="Customer Details"
        size="md"
      >
        {viewCustomer && (
          <CustomerDetailView
            customer={viewCustomer}
            onCopyPortalLink={copyPortalLink}
            onRegeneratePortalLink={handleRegeneratePortalLink}
          />
        )}
      </Modal>

      {/* ── Manage Linked History / Records Modal ──────────────────────────── */}
      {historyCustomer && (
        <LinkedHistoryModal
          customer={historyCustomer}
          onClose={() => setHistoryCustomer(null)}
          onReloadCustomerList={loadCustomers}
        />
      )}

      {/* ── Bulk Import Modal ────────────────────────────────────────────── */}
      <BulkImportModal
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          loadCustomers();
        }}
      />
    </div>
  );
}

// ── Deleted Customers Table ──────────────────────────────────────────────────
function DeletedCustomersTable({
  customers,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onRecover,
  onManageLinks,
  onPermanentDelete,
  onView,
}: {
  customers: Customer[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onRecover: (c: Customer) => void;
  onManageLinks: (c: Customer) => void;
  onPermanentDelete?: (c: Customer) => void;
  onView: (c: Customer) => void;
}) {
  const allSelected = customers.length > 0 && customers.every((c) => selectedIds.includes(c.id));

  return (
    <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
            <th className="w-10 px-4 py-2.5 text-center">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={onToggleSelectAll}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
            </th>
            {["Customer Name & Phone", "Address", "Type", "Deleted Date", "Actions"].map((h) => (
              <th key={h} className="px-4 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {customers.map((c) => {
            const isChecked = selectedIds.includes(c.id);
            const displayName = c.name.replace(/\s*\(Deleted\)$/i, "").trim();
            const deletedDateStr = c.deletedAt ? new Date(c.deletedAt).toLocaleDateString("en-IN", {
              day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
            }) : "Recently";

            return (
              <tr
                key={c.id}
                className={`transition-colors ${isChecked ? "bg-blue-50/60 dark:bg-blue-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-900/50"}`}
              >
                <td className="w-10 px-4 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleSelect(c.id)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onView(c)}
                      className="text-left hover:underline font-semibold text-slate-900 dark:text-white cursor-pointer"
                    >
                      {displayName}
                    </button>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                      Deleted
                    </span>
                  </div>
                  <div className="flex items-center gap-1 mt-0.5 text-slate-500 dark:text-slate-400">
                    <Phone className="w-3 h-3 text-slate-400" />
                    <span className="font-mono tabular-nums text-xs">{c.phone}</span>
                  </div>
                </td>
                <td className="px-4 py-2.5">
                  {c.areaRoute && (
                    <div className="mb-1">
                      <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        Route: {c.areaRoute}
                      </span>
                    </div>
                  )}
                  {c.address ? (
                    <div className="flex items-start gap-1 max-w-[200px]">
                      <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0 text-slate-400" />
                      <span className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{c.address}</span>
                    </div>
                  ) : <span className="text-slate-400">—</span>}
                </td>
                <td className="px-4 py-2.5">
                  <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${c.type === "DOMESTIC" ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300" : "bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300"}`}>
                    {c.type === "DOMESTIC" ? "Regular" : "Commercial"}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1 font-mono tabular-nums text-slate-500 dark:text-slate-400 text-xs">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>{deletedDateStr}</span>
                  </div>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRecover(c)}
                      title="Restore / Recover Customer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onManageLinks(c)}
                      title="Manage Linked Records & Unlink History"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      Linked Records
                    </button>
                    {onPermanentDelete && (
                      <button
                        type="button"
                        onClick={() => onPermanentDelete(c)}
                        title="Permanently Delete from Database"
                        className="p-1.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Linked History & Unlink Modal ───────────────────────────────────────────
function LinkedHistoryModal({
  customer,
  onClose,
  onReloadCustomerList,
}: {
  customer: Customer;
  onClose: () => void;
  onReloadCustomerList: () => void;
}) {
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [isUnlinkingAll, setIsUnlinkingAll] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    const res = await getCustomerLinkedHistory(customer.id);
    setLoading(false);
    if (res && res.records) {
      setRecords(res.records);
      setTotalCount(res.totalCount);
    }
  }, [customer.id]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  async function handleUnlinkSingle(recordType: any, recordId: string) {
    const ok = await confirm({
      title: "Unlink Record?",
      message: `Unlink this transaction from the customer entity? Its record reference will be archived as "${customer.name.replace(/\s*\(Deleted\)$/i, "").trim()} (Permanently Deleted)" so financial and delivery audits stay 100% accurate while freeing this customer.`,
      confirmText: "Unlink Record",
      cancelText: "Cancel",
    });
    if (!ok) return;

    setUnlinkingId(recordId);
    const res = await unlinkCustomerRecord(recordType, recordId);
    setUnlinkingId(null);

    if (res.success) {
      toast.success("Record unlinked and archived successfully.");
      fetchHistory();
      onReloadCustomerList();
    } else {
      toast.error(res.error || "Failed to unlink record.");
    }
  }

  async function handleUnlinkAll() {
    const cleanName = customer.name.replace(/\s*\(Deleted\)$/i, "").trim();
    const ok = await confirm({
      title: `Unlink All Records for "${cleanName}"?`,
      message: `Are you sure you want to unlink ALL ${totalCount} historical records? Each record will be archived as "${cleanName} (Permanently Deleted)" so all past transactions, invoices, and delivery logs stay preserved. Once unlinked, you can permanently delete this customer.`,
      confirmText: `Unlink All (${totalCount})`,
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    setIsUnlinkingAll(true);
    const res = await unlinkAllCustomerRecords(customer.id);
    setIsUnlinkingAll(false);

    if (res.success) {
      toast.success(`All ${res.unlinkedCount ?? "historical"} records unlinked successfully! You can now permanently delete this customer.`);
      fetchHistory();
      onReloadCustomerList();
    } else {
      toast.error(res.error || "Failed to unlink records.");
    }
  }

  const cleanCustomerName = customer.name.replace(/\s*\(Deleted\)$/i, "").trim();

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={`Linked Records & History: ${cleanCustomerName}`}
      size="xl"
    >
      <div className="space-y-4">
        {/* Info banner */}
        <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-100 text-xs flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">Decouple &amp; Archive System</p>
              <p className="mt-1 text-amber-800 dark:text-amber-300">
                This customer is linked to past transactions. Click <strong>&quot;Unlink&quot;</strong> to decouple each record and stamp its name as <em>&quot;{cleanCustomerName} (Permanently Deleted)&quot;</em>. This preserves all financial audits while allowing this customer to be permanently deleted.
              </p>
            </div>
          </div>

          {totalCount > 0 && (
            <button
              type="button"
              onClick={handleUnlinkAll}
              disabled={isUnlinkingAll || loading}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md disabled:opacity-50 transition flex-shrink-0 cursor-pointer"
            >
              {isUnlinkingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Unlinking All...
                </>
              ) : (
                <>
                  <Unlink className="w-3.5 h-3.5" />
                  Unlink All ({totalCount} Records)
                </>
              )}
            </button>
          )}
        </div>

        {/* Content table */}
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="text-xs">Loading linked records...</span>
          </div>
        ) : records.length === 0 ? (
          <div className="py-10 text-center rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
            <p className="font-semibold text-emerald-900 dark:text-emerald-200 text-sm">0 Linked Records Remaining</p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
              All history has been decoupled. This customer is completely clean and safe to permanently delete!
            </p>
          </div>
        ) : (
          <div className="max-h-[400px] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/90 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300">Type</th>
                  <th className="px-3 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300">Date</th>
                  <th className="px-3 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300">Details</th>
                  <th className="px-3 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300">Amount / Qty</th>
                  <th className="px-3 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.map((rec) => (
                  <tr key={`${rec.type}-${rec.id}`} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition">
                    <td className="px-3 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {rec.typeName}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(rec.date).toLocaleDateString("en-IN", {
                        day: "numeric", month: "short", year: "numeric"
                      })}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300 max-w-[280px] truncate" title={rec.details}>
                      {rec.details}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {rec.amountOrQty}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleUnlinkSingle(rec.type, rec.id)}
                        disabled={unlinkingId === rec.id}
                        className="flex items-center gap-1 ml-auto px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 rounded-md disabled:opacity-50 transition cursor-pointer"
                      >
                        {unlinkingId === rec.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Unlinking...
                          </>
                        ) : (
                          <>
                            <Unlink className="w-3 h-3" />
                            Unlink
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ── Domestic table ────────────────────────────────────────────────────────────
function DomesticTable({
  customers, selectedIds, onToggleSelect, onToggleSelectAll, onEdit, onToggle, onDelete, onView, onCopyPortalLink,
}: {
  customers: Customer[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onEdit: (c: Customer) => void;
  onToggle: (id: string) => void;
  onDelete?: (c: Customer) => void;
  onView: (c: Customer) => void;
  onCopyPortalLink: (c: Customer) => void;
}) {
  const allSelected = customers.length > 0 && customers.every((c) => selectedIds.includes(c.id));

  return (
    <div>
      {/* MOBILE STACKED CARDS (<768px) */}
      <div className="block md:hidden space-y-3">
        {customers.map((c) => {
          const isChecked = selectedIds.includes(c.id);
          return (
            <div
              key={`mob-dom-${c.id}`}
              className={`p-3.5 rounded-lg border transition-colors ${
                isChecked
                  ? "border-blue-400 dark:border-blue-700 bg-blue-50/40 dark:bg-blue-950/30"
                  : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]"
              } space-y-2.5`}
            >
              <div className="flex items-start gap-2.5 justify-between">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleSelect(c.id)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <div>
                    <button
                      type="button"
                      onClick={() => onView(c)}
                      className="font-semibold text-slate-900 dark:text-white text-sm text-left hover:underline cursor-pointer"
                    >
                      {c.name}
                    </button>
                    {c.customerCode && (
                      <span className="ml-2 font-mono tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-1.5 py-0.5 rounded">
                        #{c.customerCode}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold flex-shrink-0 ${
                    c.isActive
                      ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                      : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                  }`}
                >
                  {c.isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                  {c.isActive ? "Active" : "Inactive"}
                </span>
              </div>

              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pl-6.5">
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <a href={`tel:${c.phone}`} className="font-mono tabular-nums text-blue-600 dark:text-blue-400 hover:underline font-semibold">
                    {c.phone}
                  </a>
                </div>
                {c.areaRoute && (
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      Route: {c.areaRoute}
                    </span>
                  </div>
                )}
                {c.address && (
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 text-slate-400 flex-shrink-0" />
                    <span className="line-clamp-2">{c.address}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onEdit(c)}
                  title="Edit"
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 inline mr-1" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => onToggle(c.id)}
                  title={c.isActive ? "Deactivate" : "Activate"}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 inline mr-1" /> {c.isActive ? "Deactivate" : "Activate"}
                </button>
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(c)}
                    title="Delete"
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* DESKTOP TABLE (>=768px) */}
      <div className="hidden md:block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="w-10 px-4 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
              </th>
              {["Name & Phone", "Address & Area", "Connection No.", "Status", "Actions"].map((h) => (
                <th key={h} className="px-4 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {customers.map((c) => {
              const isChecked = selectedIds.includes(c.id);
              return (
                <tr
                  key={c.id}
                  className={`transition-colors ${
                    isChecked
                      ? "bg-blue-50/60 dark:bg-blue-950/30"
                      : "hover:bg-slate-50 dark:hover:bg-slate-900/50"
                  }`}
                >
                  <td className="w-10 px-4 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleSelect(c.id)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => onView(c)} className="text-left hover:underline font-semibold text-slate-900 dark:text-white cursor-pointer">
                      {c.name}
                    </button>
                    <div className="flex items-center gap-1 mt-0.5 text-slate-500 dark:text-slate-400">
                      <Phone className="w-3 h-3" />
                      <span className="font-mono tabular-nums text-xs">{c.phone}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    {c.areaRoute && (
                      <div className="mb-1">
                        <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          {c.areaRoute}
                        </span>
                      </div>
                    )}
                    {c.address ? (
                      <div className="flex items-start gap-1 max-w-[200px]">
                        <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0 text-slate-400" />
                        <span className="text-xs line-clamp-2 text-slate-600 dark:text-slate-300">{c.address}</span>
                      </div>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    {c.customerCode ? (
                      <div className="flex items-center gap-1">
                        <Hash className="w-3 h-3 text-slate-400" />
                        <span className="font-mono tabular-nums text-xs text-blue-600 dark:text-blue-400">{c.customerCode}</span>
                      </div>
                    ) : <span className="text-slate-400">Not assigned</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                        c.isActive
                          ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                      }`}
                    >
                      {c.isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {c.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {c.portalToken && (
                        <button
                          type="button"
                          onClick={() => onCopyPortalLink(c)}
                          title="Copy Customer Portal Link"
                          className="btn-action cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(c)}
                        title="Edit"
                        className="btn-action btn-action-primary cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggle(c.id)}
                        title={c.isActive ? "Deactivate" : "Activate"}
                        className="btn-action cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      {onDelete && (
                        <button
                          type="button"
                          onClick={() => onDelete(c)}
                          title="Delete"
                          className="btn-action btn-action-danger cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Commercial table ──────────────────────────────────────────────────────────
function CommercialTable({
  customers, selectedIds, onToggleSelect, onToggleSelectAll, onEdit, onToggle, onDelete, onView, onCopyPortalLink,
}: {
  customers: Customer[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onEdit: (c: Customer) => void;
  onToggle: (id: string) => void;
  onDelete?: (c: Customer) => void;
  onView: (c: Customer) => void;
  onCopyPortalLink: (c: Customer) => void;
}) {
  const allSelected = customers.length > 0 && customers.every((c) => selectedIds.includes(c.id));

  return (
    <div>
      {/* MOBILE STACKED CARDS (<768px) */}
      <div className="block md:hidden space-y-3">
        {customers.map((c) => {
          const isChecked = selectedIds.includes(c.id);
          return (
            <div
              key={`mob-com-${c.id}`}
              className={`p-3.5 rounded-lg border transition-colors ${
                isChecked
                  ? "border-blue-400 dark:border-blue-700 bg-blue-50/40 dark:bg-blue-950/30"
                  : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]"
              } space-y-2.5`}
            >
              <div className="flex items-start gap-2.5 justify-between">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleSelect(c.id)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <div>
                    <button
                      type="button"
                      onClick={() => onView(c)}
                      className="font-semibold text-slate-900 dark:text-white text-sm text-left hover:underline cursor-pointer"
                    >
                      {c.name}
                    </button>
                    {c.businessType && (
                      <span className="ml-2 px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300">
                        {c.businessType}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold flex-shrink-0 ${
                    c.isActive
                      ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                      : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                  }`}
                >
                  {c.isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                  {c.isActive ? "Active" : "Inactive"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 pl-6.5">
                {c.contactPerson && (
                  <div>
                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Contact</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{c.contactPerson}</span>
                  </div>
                )}
                <div>
                  <span className="text-[10px] text-slate-400 block font-semibold uppercase">Phone</span>
                  <a href={`tel:${c.phone}`} className="font-mono tabular-nums text-blue-600 dark:text-blue-400 hover:underline font-semibold">
                    {c.phone}
                  </a>
                </div>
              </div>

              {c.areaRoute && (
                <div className="pl-6.5">
                  <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    Route: {c.areaRoute}
                  </span>
                </div>
              )}

              {(c.gstNumber || c.customerCode) && (
                <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-900/70 p-2 rounded-md ml-6.5 border border-slate-100 dark:border-slate-800">
                  {c.gstNumber && (
                    <div>
                      <span className="text-[10px] text-purple-600 dark:text-purple-400 font-sans block">GSTIN</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{c.gstNumber}</span>
                    </div>
                  )}
                  {c.customerCode && (
                    <div>
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-sans block">Reg No</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{c.customerCode}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onEdit(c)}
                  title="Edit"
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 inline mr-1" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => onToggle(c.id)}
                  title={c.isActive ? "Deactivate" : "Activate"}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 inline mr-1" /> {c.isActive ? "Deactivate" : "Activate"}
                </button>
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(c)}
                    title="Delete"
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* DESKTOP TABLE (>=768px) */}
      <div className="hidden md:block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="w-10 px-4 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
              </th>
              {["Firm / Business", "Contact", "Area / Route", "GST Number", "Reg. Number", "Type", "Status", "Actions"].map((h) => (
                <th key={h} className="px-4 py-2.5 text-left font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {customers.map((c) => {
              const isChecked = selectedIds.includes(c.id);
              return (
                <tr
                  key={c.id}
                  className={`transition-colors ${
                    isChecked
                      ? "bg-blue-50/60 dark:bg-blue-950/30"
                      : "hover:bg-slate-50 dark:hover:bg-slate-900/50"
                  }`}
                >
                  <td className="w-10 px-4 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleSelect(c.id)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => onView(c)} className="text-left hover:underline font-semibold text-slate-900 dark:text-white cursor-pointer">
                      {c.name}
                    </button>
                    {c.address && (
                      <div className="flex items-center gap-1 mt-0.5 text-slate-500 dark:text-slate-400">
                        <MapPin className="w-3 h-3" />
                        <span className="text-xs truncate max-w-[160px]">{c.address}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div>
                      {c.contactPerson && (
                        <div className="flex items-center gap-1">
                          <User className="w-3 h-3 text-slate-400" />
                          <span className="text-slate-700 dark:text-slate-300">{c.contactPerson}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">{c.phone}</span>
                      </div>
                      {c.email && (
                        <div className="flex items-center gap-1 mt-0.5">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span className="text-xs text-slate-500 dark:text-slate-400">{c.email}</span>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    {c.areaRoute ? (
                      <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        {c.areaRoute}
                      </span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    {c.gstNumber ? (
                      <span className="font-mono text-xs text-purple-700 dark:text-purple-400">{c.gstNumber}</span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    {c.customerCode ? (
                      <div className="flex items-center gap-1">
                        <Hash className="w-3 h-3 text-slate-400" />
                        <span className="font-mono tabular-nums text-xs text-blue-600 dark:text-blue-400">{c.customerCode}</span>
                      </div>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    {c.businessType ? (
                      <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {c.businessType}
                      </span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                        c.isActive
                          ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                      }`}
                    >
                      {c.isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {c.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {c.portalToken && (
                        <button
                          type="button"
                          onClick={() => onCopyPortalLink(c)}
                          title="Copy Customer Portal Link"
                          className="btn-action cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(c)}
                        title="Edit"
                        className="btn-action btn-action-primary cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggle(c.id)}
                        title={c.isActive ? "Deactivate" : "Activate"}
                        className="btn-action cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      {onDelete && (
                        <button
                          type="button"
                          onClick={() => onDelete(c)}
                          title="Delete"
                          className="btn-action btn-action-danger cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Domestic Form ─────────────────────────────────────────────────────────────
function DomesticForm({ defaults }: { defaults?: Customer }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} style={labelStyle}>Full Name *</label>
          <input
            type="text"
            name="name"
            defaultValue={defaults?.name || ""}
            required
            placeholder="e.g. Ramesh Kumar"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} style={labelStyle}>Phone / Mobile Number *</label>
          <input
            type="tel"
            name="phone"
            defaultValue={defaults?.phone || ""}
            required
            placeholder="e.g. 9876543210"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} style={labelStyle}>Consumer Number *</label>
          <input
            type="text"
            name="customerCode"
            defaultValue={defaults?.customerCode || ""}
            required
            placeholder="e.g. 20111815"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} style={labelStyle}>Area / Route (optional)</label>
          <input
            type="text"
            name="areaRoute"
            defaultValue={defaults?.areaRoute || ""}
            placeholder="e.g. 41-Shirpur Harshal, 72-ABG 22"
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label className={labelClass} style={labelStyle}>Email (optional)</label>
        <input
          type="email"
          name="email"
          defaultValue={defaults?.email || ""}
          placeholder="e.g. ramesh@example.com"
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass} style={labelStyle}>Delivery Address *</label>
        <textarea
          name="address"
          defaultValue={defaults?.address || ""}
          required
          rows={2}
          placeholder="House no., Street, Area, Landmark..."
          className={`${inputClass} resize-none`}
        />
      </div>
    </div>
  );
}

// ── Commercial Form ───────────────────────────────────────────────────────────
function CommercialForm({ defaults }: { defaults?: Customer }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} style={labelStyle}>Business / Firm Name *</label>
          <input
            type="text"
            name="name"
            defaultValue={defaults?.name || ""}
            required
            placeholder="e.g. Hotel Grand Plaza"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} style={labelStyle}>Business Type *</label>
          <select
            name="businessType"
            defaultValue={defaults?.businessType || ""}
            required
            className={inputClass}
          >
            <option value="">Select type...</option>
            {BUSINESS_TYPES.map((bt) => (
              <option key={bt} value={bt}>{bt}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} style={labelStyle}>Contact Person</label>
          <input
            type="text"
            name="contactPerson"
            defaultValue={defaults?.contactPerson || ""}
            placeholder="e.g. Manager Name"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} style={labelStyle}>Phone / Mobile Number *</label>
          <input
            type="tel"
            name="phone"
            defaultValue={defaults?.phone || ""}
            required
            placeholder="e.g. 9876543210"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} style={labelStyle}>Commercial Registration Number *</label>
          <input
            type="text"
            name="customerCode"
            defaultValue={defaults?.customerCode || ""}
            required
            placeholder="e.g. 20111815 / COM-0012"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} style={labelStyle}>Area / Route (optional)</label>
          <input
            type="text"
            name="areaRoute"
            defaultValue={defaults?.areaRoute || ""}
            placeholder="e.g. 41-Shirpur Harshal, 72-ABG 22"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} style={labelStyle}>GST Number (optional)</label>
          <input
            type="text"
            name="gstNumber"
            defaultValue={defaults?.gstNumber || ""}
            placeholder="e.g. 27AAAAA0000A1Z5"
            className={`${inputClass} uppercase`}
          />
        </div>
        <div>
          <label className={labelClass} style={labelStyle}>Email (optional)</label>
          <input
            type="email"
            name="email"
            defaultValue={defaults?.email || ""}
            placeholder="e.g. firm@example.com"
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label className={labelClass} style={labelStyle}>Business Address *</label>
        <textarea
          name="address"
          defaultValue={defaults?.address || ""}
          required
          rows={2}
          placeholder="Shop / Plot no., Street, Area..."
          className={`${inputClass} resize-none`}
        />
      </div>
    </div>
  );
}

// ── Customer Detail View ──────────────────────────────────────────────────────
function CustomerDetailView({
  customer,
  onCopyPortalLink,
  onRegeneratePortalLink,
}: {
  customer: Customer;
  onCopyPortalLink: (c: Customer) => void;
  onRegeneratePortalLink: (customerId: string) => Promise<void>;
}) {
  const [rotating, setRotating] = useState(false);
  const isDomestic = customer.type === "DOMESTIC";
  const displayName = customer.name.replace(/\s*\(Deleted\)$/i, "").trim();

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-white text-sm flex-shrink-0"
          style={{ background: isDomestic ? "#2563EB" : "#7C3AED" }}
        >
          {displayName.charAt(0).toUpperCase()}
        </div>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white text-sm">{displayName}</p>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold ${isDomestic ? "bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300" : "bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300"}`}>
              {isDomestic ? "Regular Customer" : `Commercial (${customer.businessType || "Business"})`}
            </span>
            {customer.areaRoute && (
              <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                Route: {customer.areaRoute}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Mobile / Phone</p>
          <a href={`tel:${customer.phone}`} className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400 hover:underline">{customer.phone}</a>
        </div>
        <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{isDomestic ? "Consumer No." : "Reg. Number"}</p>
          <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">{customer.customerCode || "—"}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Area / Route</p>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{customer.areaRoute || "—"}</p>
        </div>
        {!isDomestic && customer.gstNumber ? (
          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">GSTIN</p>
            <p className="font-mono font-semibold text-purple-700 dark:text-purple-400">{customer.gstNumber}</p>
          </div>
        ) : (
          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Status</p>
            <p className="font-semibold text-slate-900 dark:text-slate-100">{customer.isActive ? "Active" : "Inactive"}</p>
          </div>
        )}
      </div>

      {customer.address && (
        <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Delivery Address</p>
          <p className="text-slate-800 dark:text-slate-200 mt-0.5">{customer.address}</p>
        </div>
      )}

      {!customer.isDeleted && (
        <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-[11px] text-blue-800 dark:text-blue-300 font-semibold flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              Customer Self-Service Portal Link
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onCopyPortalLink(customer)}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
              >
                Copy Portal Link
              </button>
              <button
                type="button"
                disabled={rotating}
                onClick={async () => {
                  setRotating(true);
                  await onRegeneratePortalLink(customer.id);
                  setRotating(false);
                }}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-50 cursor-pointer"
              >
                {rotating ? "Rotating..." : "Rotate Link"}
              </button>
            </div>
          </div>
          <p className="font-mono text-[11px] text-blue-900/80 dark:text-blue-300 break-all">
            {customer.portalToken ? `/customer/${customer.portalToken}` : "Not generated yet — click Rotate Link."}
          </p>
        </div>
      )}
    </div>
  );
}
