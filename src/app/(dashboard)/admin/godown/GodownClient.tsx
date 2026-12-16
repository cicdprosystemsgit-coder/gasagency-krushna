"use client";

import { useState, useTransition, useCallback, useMemo, Fragment } from "react";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { formatDateTime } from "@/lib/utils";
import {
  Plus,
  Minus,
  Truck,
  Package,
  ArrowUpDown,
  CheckCircle2,
  LogIn,
  LogOut,
  X,
  Trash2,
  RotateCcw,
  Search,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Clock,
  FileText,
  AlertCircle,
  HelpCircle,
  Check,
  Navigation,
  MapPin,
  Edit,
} from "lucide-react";
import {
  createGodownEntry,
  recordGodownExit,
  approveGodownRecord,
  addCylinderType,
  rejectGodownRecord,
  updateGodownEntry,
  softDeleteGodownRecord,
  restoreGodownRecord,
  permanentDeleteGodownRecord,
} from "@/app/actions/godown";
import { useEffect } from "react";
import { toast } from "sonner";
import { useGodownGps } from "@/hooks/useGodownGps";
import { GpsStatusBox, LocationStatusCard } from "@/components/ui/GpsStatusBox";
import { ExportActions } from "@/components/ui/ExportActions";
import { buildPdfReport, pdfInt } from "@/lib/pdf-builder";
import { exportSheetsToExcel, getClientAgencyHeader } from "@/lib/download-client";

/* ── Types ──────────────────────────────────────────────────────────────────── */

interface CylinderItem {
  id: string;
  productId: string;
  productName: string;
  qty: number;
}
interface Product {
  id: string;
  name: string;
}

interface GodownRecord {
  id: string;
  vehicleNo: string;
  entryDate: Date | string;
  filledCylindersReceived: number;
  emptyCylindersReturned: number;
  items: unknown;
  notes: string | null;
  ervNo?: string | null;
  ervDate?: Date | string | null;
  status: string;
  submittedBy: { name: string };
  entryLat?: number | null;
  entryLng?: number | null;
  entryAccuracy?: number | null;
  exitLat?: number | null;
  exitLng?: number | null;
  exitAccuracy?: number | null;
  isDeleted?: boolean;
  deletedAt?: Date | string | null;
}

interface GodownClientProps {
  initialRecords: GodownRecord[];
  initialDeletedRecords?: GodownRecord[];
  totalFilled: number;
  totalEmpty: number;
  isAdmin: boolean;
  userId: string;
  userRole?: string;
  cylinderTypes: Product[];
  selectedDate?: string;
  liveGodownStocks?: Array<{
    productId: string;
    productName: string;
    godownFilled: number;
    godownEmpty: number;
  }>;
}

/* â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function hasExited(r: GodownRecord): boolean {
  const it = r.items as any;
  // Only consider exited if there is an explicit exitDate stored in the JSON
  // (emptyCylindersReturned alone is unreliable for legacy records)
  if (it && !Array.isArray(it) && it.exitDate) return true;
  return false;
}

function getExitDate(r: GodownRecord): string | null {
  const it = r.items as any;
  if (it && !Array.isArray(it) && it.exitDate) return it.exitDate;
  return null;
}

function getExitNotes(r: GodownRecord): string | null {
  const it = r.items as any;
  if (it && !Array.isArray(it) && it.exitNotes) return it.exitNotes;
  return null;
}

function getEntryItems(r: GodownRecord): CylinderItem[] {
  const it = r.items as any;
  if (it && !Array.isArray(it) && Array.isArray(it.entryItems)) return it.entryItems;
  return [];
}

function getExitItems(r: GodownRecord): CylinderItem[] {
  const it = r.items as any;
  if (it && !Array.isArray(it) && Array.isArray(it.exitItems)) return it.exitItems;
  return [];
}

function makeId() {
  return Math.random().toString(36).slice(2);
}

function getLocalDateTimeString(d: Date = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function newRow(products: Product[], existingItems: CylinderItem[] = []): CylinderItem {
  const selectedIds = new Set(existingItems.map((i) => i.productId).filter(Boolean));
  const p = products.find((prod) => !selectedIds.has(prod.id)) || products[0];
  return { id: makeId(), productId: p?.id ?? "", productName: p?.name ?? "", qty: 10 };
}

/* â”€â”€ Cylinders Mini-Table Editor (Professional Grid) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function CylinderRows({
  items,
  products,
  onChange,
  onAddType,
  label,
}: {
  items: CylinderItem[];
  products: Product[];
  onChange: (rows: CylinderItem[]) => void;
  onAddType: (cb: (p: Product) => void) => void;
  label: string;
}) {
  function updateRow(id: string, field: keyof CylinderItem, value: string | number) {
    onChange(
      items.map((r) => {
        if (r.id !== id) return r;
        if (field === "productId") {
          const p = products.find((x) => x.id === value);
          return { ...r, productId: p?.id ?? "", productName: p?.name ?? "" };
        }
        return { ...r, [field]: field === "qty" ? Math.max(0, Number(value)) : value };
      })
    );
  }

  const total = items.reduce((s, r) => s + r.qty, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
        <label className="text-[11px] font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          {label && (
            <>
              <span>{label}</span>
              <span title="Add all products that need to be tracked on this vehicle log">
                <HelpCircle className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              </span>
            </>
          )}
        </label>
        <button
          type="button"
          disabled={items.length >= products.length}
          onClick={() => onChange([...items, newRow(products, items)])}
          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          title={items.length >= products.length ? "All available cylinder types are already added" : undefined}
        >
          <Plus className="w-3.5 h-3.5" /> Add Cylinder Type
        </button>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 text-center">
          <AlertCircle className="w-5 h-5 mb-2 text-slate-400 dark:text-slate-500" />
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No cylinder types added yet</p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Click the &quot;Add Cylinder Type&quot; button to register cylinders to this vehicle.</p>
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-visible bg-white dark:bg-[#0F172A]">
          <div className="overflow-visible">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Cylinder Product Type</th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center w-36">Quantity</th>
                  <th className="py-2 px-3 w-12 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((row) => {
                  const otherSelectedIds = new Set(
                    items.filter((r) => r.id !== row.id && r.productId).map((r) => r.productId)
                  );
                  const availableProductsForRow = products.filter(
                    (p) => p.id === row.productId || !otherSelectedIds.has(p.id)
                  );

                  return (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="p-2">
                      <CustomSelect
                        value={row.productId}
                        onChange={(val) => {
                          updateRow(row.id, "productId", val);
                        }}
                        options={availableProductsForRow.map((p) => ({ value: p.id, label: p.name }))}
                        placeholder="Select Type..."
                        onAddClick={() => {
                          onAddType((p) => {
                            onChange(
                              items.map((r) =>
                                r.id === row.id ? { ...r, productId: p.id, productName: p.name } : r
                              )
                            );
                          });
                        }}
                        addLabel="+ Add New Type..."
                        size="sm"
                      />
                    </td>
                    <td className="p-2">
                      <div className="flex items-center justify-center">
                        <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden h-7 bg-white dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => updateRow(row.id, "qty", Math.max(0, row.qty - 1))}
                            className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Minus className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={row.qty}
                            onChange={(e) => updateRow(row.id, "qty", e.target.value)}
                            className="w-12 h-7 text-center font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 bg-transparent text-xs focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none border-x border-slate-200 dark:border-slate-700"
                          />
                          <button
                            type="button"
                            onClick={() => updateRow(row.id, "qty", row.qty + 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => onChange(items.filter((r) => r.id !== row.id))}
                        className="btn-action btn-action-danger w-7 h-7 rounded-md flex items-center justify-center mx-auto cursor-pointer"
                        title="Remove Row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Cylinders</span>
          <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white px-2.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            {total} <span className="text-[11px] font-sans font-medium text-slate-400 lowercase">units</span>
          </span>
        </div>
      )}
    </div>
  );
}

/* â”€â”€ Add New Type Modal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function AddTypeModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (p: Product) => void;
}) {
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [pending, startT] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Cylinder type name is required");
      return;
    }
    startT(async () => {
      const res = await addCylinderType(name.trim());
      if (res.error) {
        setErr(res.error);
        return;
      }
      if (res.product) {
        onAdded(res.product);
        setName("");
        setErr("");
        onClose();
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Cylinder Type"
      size="sm"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button form="add-type-form" type="submit" disabled={pending} className="btn btn-primary shadow-sm px-5">
            {pending ? "Saving..." : "Add Cylinder"}
          </button>
        </>
      }
    >
      <form id="add-type-form" onSubmit={handleSubmit} className="space-y-4">
        {err && (
          <div className="text-xs px-3.5 py-2.5 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{err}</span>
          </div>
        )}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Cylinder Product Details</p>
          </div>
          <div className="p-4">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Type Name *</label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 19kg Commercial, 14.2kg Domestic"
              className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}

const EMPTY_GODOWN_RECORDS: GodownRecord[] = [];
const EMPTY_LIVE_STOCKS: Array<{
  productId: string;
  productName: string;
  godownFilled: number;
  godownEmpty: number;
}> = [];

export function GodownClient({
  initialRecords,
  initialDeletedRecords = EMPTY_GODOWN_RECORDS,
  totalFilled,
  totalEmpty,
  isAdmin,
  userId,
  userRole = "ADMIN",
  cylinderTypes,
  selectedDate,
  liveGodownStocks = EMPTY_LIVE_STOCKS,
}: GodownClientProps) {
  const [records, setRecords] = useState(initialRecords);
  const [deletedRecords, setDeletedRecords] = useState<GodownRecord[]>(initialDeletedRecords);
  const [products, setProducts] = useState<Product[]>(cylinderTypes);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const confirm = useConfirm();

  const canDelete = isAdmin || userRole === "MANAGER";
  const canPermanentDelete = isAdmin;

  useEffect(() => {
    setRecords(initialRecords);
  }, [initialRecords]);

  useEffect(() => {
    setDeletedRecords(initialDeletedRecords);
  }, [initialDeletedRecords]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "PENDING_EXIT" | "DELETED">("ALL");
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Reset page when filtering or searching
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  // Modals state
  const [entryOpen, setEntryOpen] = useState(false);
  const [modifyRecordId, setModifyRecordId] = useState<string | null>(null);
  const [entryVehicleNo, setEntryVehicleNo] = useState("");
  const [entryDate, setEntryDate] = useState("");
  const [entryItems, setEntryItems] = useState<CylinderItem[]>([]);
  const [entryNotes, setEntryNotes] = useState("");
  const [entryErvNo, setEntryErvNo] = useState("");
  const [entryErvDate, setEntryErvDate] = useState("");

  const [exitOpen, setExitOpen] = useState(false);
  const [exitRecordId, setExitRecordId] = useState("");
  const [exitDate, setExitDate] = useState("");
  const [exitItems, setExitItems] = useState<CylinderItem[]>([]);
  const [exitNotes, setExitNotes] = useState("");
  const [exitErvNo, setExitErvNo] = useState("");
  const [exitErvDate, setExitErvDate] = useState("");

  const [addTypeOpen, setAddTypeOpen] = useState(false);
  const [addTypeCallback, setAddTypeCallback] = useState<((p: Product) => void) | null>(null);

  const entryGps = useGodownGps();
  const exitGps = useGodownGps();

  // Location is NOT auto-captured — user must tap the "Get My Location" button.
  // entryGps resets when modal opens so each fresh modal shows the idle CTA.

  const isEditingExit = useMemo(() => {
    if (!exitRecordId) return false;
    const rec = records.find((r) => r.id === exitRecordId);
    return rec ? hasExited(rec) : false;
  }, [records, exitRecordId]);

  // exitGps resets when modal opens so each fresh modal shows the idle CTA.

  // Toggle row expansion
  const toggleRow = (id: string) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const pendingExitRecords = useMemo(() => {
    return records.filter((r) => !hasExited(r));
  }, [records]);

  const selectedRecord = useMemo(() => {
    return records.find((r) => r.id === exitRecordId);
  }, [records, exitRecordId]);

  // ── Entry submit ──
  function handleEntrySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!entryVehicleNo.trim()) {
      setError("Vehicle number is required");
      return;
    }
    if (entryItems.length === 0) {
      setError("Please add at least one cylinder type");
      return;
    }

    const fd = new FormData();
    fd.append("vehicleNo", entryVehicleNo);
    fd.append("entryDate", entryDate);
    fd.append(
      "entryItems",
      JSON.stringify(
        entryItems.map(({ productId, productName, qty }) => ({
          productId,
          productName,
          qty,
        }))
      )
    );
    fd.append("notes", entryNotes);
    fd.append("submittedById", userId);
    fd.append("ervNo", entryErvNo);
    fd.append("ervDate", entryErvDate);

    if (entryGps.gps.lat !== null) fd.append("entryLat", String(entryGps.gps.lat));
    if (entryGps.gps.lng !== null) fd.append("entryLng", String(entryGps.gps.lng));
    if (entryGps.gps.accuracy !== null) fd.append("entryAccuracy", String(entryGps.gps.accuracy));

    startTransition(async () => {
      const res = modifyRecordId
        ? await updateGodownEntry(modifyRecordId, fd)
        : await createGodownEntry(fd);
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.record) {
        setRecords((prev) =>
          modifyRecordId
            ? prev.map((r) => (r.id === modifyRecordId ? res.record! : r))
            : [res.record!, ...prev]
        );
        setEntryOpen(false);
        setModifyRecordId(null);
        setEntryVehicleNo("");
        setEntryDate(getLocalDateTimeString());
        setEntryItems([]);
        setEntryNotes("");
        setEntryErvNo("");
        setEntryErvDate("");
      }
    });
  }

  // ── Reject ──
  async function handleReject(id: string) {
    const ok = await confirm({
      title: "Reject Godown Record",
      message: "Are you sure you want to reject this entry record?",
      confirmText: "Reject Record",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await rejectGodownRecord(id);
      if (res.success) {
        setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, status: "REJECTED" } : r)));
      } else {
        alert(res.error || "Failed to reject record");
      }
    });
  }

  // ── Soft Delete ──
  async function handleSoftDelete(r: GodownRecord) {
    const ok = await confirm({
      title: "Delete Supply Vehicle Record",
      message: `Are you sure you want to move supply vehicle entry "${r.vehicleNo}" to deleted records? You can restore it later from the Deleted Records tab.`,
      confirmText: "Delete Record",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await softDeleteGodownRecord(r.id);
      if (res.success) {
        setRecords((prev) => prev.filter((item) => item.id !== r.id));
        setDeletedRecords((prev) => [{ ...r, isDeleted: true, deletedAt: new Date().toISOString() }, ...prev]);
        toast.success(`Vehicle entry ${r.vehicleNo} moved to deleted records.`);
      } else {
        toast.error(res.error || "Failed to delete record");
      }
    });
  }

  // ── Restore ──
  async function handleRestore(r: GodownRecord) {
    const ok = await confirm({
      title: "Restore Supply Vehicle Record",
      message: `Are you sure you want to restore supply vehicle entry "${r.vehicleNo}" back to active records?`,
      confirmText: "Restore Record",
      variant: "primary",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await restoreGodownRecord(r.id);
      if (res.success) {
        setDeletedRecords((prev) => prev.filter((item) => item.id !== r.id));
        const restored = res.record || { ...r, isDeleted: false, deletedAt: null };
        setRecords((prev) => [restored, ...prev]);
        toast.success(`Vehicle entry ${r.vehicleNo} restored successfully.`);
      } else {
        toast.error(res.error || "Failed to restore record");
      }
    });
  }

  // ── Permanent Delete ──
  async function handlePermanentDelete(r: GodownRecord) {
    const ok = await confirm({
      title: "Permanently Delete Supply Vehicle Record",
      message: `WARNING: This action is permanent and cannot be undone! Supply vehicle record "${r.vehicleNo}" will be completely removed from the database. Are you absolutely sure?`,
      confirmText: "Permanently Delete",
      variant: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await permanentDeleteGodownRecord(r.id);
      if (res.success) {
        setDeletedRecords((prev) => prev.filter((item) => item.id !== r.id));
        toast.success(`Vehicle entry ${r.vehicleNo} permanently deleted.`);
      } else {
        toast.error(res.error || "Failed to permanently delete record");
      }
    });
  }

  // ── Open Modify Modal ──
  function openModifyEntry(r: GodownRecord) {
    setError("");
    setModifyRecordId(r.id);
    setEntryVehicleNo(r.vehicleNo);
    
    // Parse Date correctly (datetime-local format: YYYY-MM-DDTHH:mm)
    const localDt = new Date(r.entryDate);
    const year = localDt.getFullYear();
    const month = String(localDt.getMonth() + 1).padStart(2, "0");
    const day = String(localDt.getDate()).padStart(2, "0");
    const hours = String(localDt.getHours()).padStart(2, "0");
    const minutes = String(localDt.getMinutes()).padStart(2, "0");
    setEntryDate(`${year}-${month}-${day}T${hours}:${minutes}`);

    // Load items
    const items = getEntryItems(r);
    setEntryItems(items.map((it) => ({ id: makeId(), productId: it.productId, productName: it.productName, qty: it.qty })));
    setEntryNotes(r.notes || "");
    setEntryErvNo(r.ervNo || "");
    setEntryErvDate(r.ervDate ? new Date(r.ervDate).toISOString().slice(0, 10) : "");
    setEntryOpen(true);
  }

  // ── Open Modify Exit Modal ──
  function openModifyExit(r: GodownRecord) {
    setError("");
    setExitRecordId(r.id);
    
    // Parse exitDate correctly (datetime-local format: YYYY-MM-DDTHH:mm)
    const exitDtStr = getExitDate(r);
    if (exitDtStr) {
      const localDt = new Date(exitDtStr);
      const year = localDt.getFullYear();
      const month = String(localDt.getMonth() + 1).padStart(2, "0");
      const day = String(localDt.getDate()).padStart(2, "0");
      const hours = String(localDt.getHours()).padStart(2, "0");
      const minutes = String(localDt.getMinutes()).padStart(2, "0");
      setExitDate(`${year}-${month}-${day}T${hours}:${minutes}`);
    } else {
      setExitDate(getLocalDateTimeString());
    }

    // Load exit items
    const items = getExitItems(r);
    setExitItems(items.map((it) => ({ id: makeId(), productId: it.productId, productName: it.productName, qty: it.qty })));
    setExitNotes(getExitNotes(r) || "");
    setExitErvNo(r.ervNo || "");
    setExitErvDate(r.ervDate ? new Date(r.ervDate).toISOString().slice(0, 10) : "");
    setExitOpen(true);
  }

  // â”€â”€ Exit submit â”€â”€
  function handleExitSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!exitRecordId) {
      setError("Please select a vehicle entry to record its exit");
      return;
    }
    if (exitItems.length === 0) {
      setError("Please add at least one cylinder type");
      return;
    }

    const fd = new FormData();
    fd.append("recordId", exitRecordId);
    fd.append("exitDate", exitDate);
    fd.append(
      "exitItems",
      JSON.stringify(
        exitItems.map(({ productId, productName, qty }) => ({
          productId,
          productName,
          qty,
        }))
      )
    );
    fd.append("exitNotes", exitNotes);
    fd.append("ervNo", exitErvNo);
    fd.append("ervDate", exitErvDate);

    if (exitGps.gps.lat !== null) fd.append("exitLat", String(exitGps.gps.lat));
    if (exitGps.gps.lng !== null) fd.append("exitLng", String(exitGps.gps.lng));
    if (exitGps.gps.accuracy !== null) fd.append("exitAccuracy", String(exitGps.gps.accuracy));

    startTransition(async () => {
      const res = await recordGodownExit(fd);
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.record) {
        setRecords((prev) => prev.map((r) => (r.id === res.record!.id ? res.record! : r)));
        setExitOpen(false);
        setExitRecordId("");
        setExitDate(new Date().toISOString().slice(0, 16));
        setExitItems([]);
        setExitNotes("");
        setExitErvNo("");
        setExitErvDate("");
      }
    });
  }

  // â”€â”€ Approve â”€â”€
  function handleApprove(id: string) {
    startTransition(async () => {
      const res = await approveGodownRecord(id);
      if (res.success) {
        setRecords((prev) => {
          const updated = prev.map((r) => (r.id === id ? { ...r, status: "APPROVED" } : r));
          const r = updated.find((x) => x.id === id);
          if (r) {
            setError("");
            setExitRecordId(r.id);
            const eItems = getEntryItems(r);
            if (eItems.length > 0) {
              setExitItems(eItems.map((it) => ({ id: makeId(), productId: it.productId, productName: it.productName, qty: it.qty })));
            } else if (products.length > 0) {
              setExitItems([newRow(products)]);
            }
            setExitOpen(true);
          }
          return updated;
        });
      }
    });
  }

  // â”€â”€ Add type â”€â”€
  const openAddType = useCallback((cb: (p: Product) => void) => {
    setAddTypeCallback(() => cb);
    setAddTypeOpen(true);
  }, []);

  function handleTypeAdded(p: Product) {
    setProducts((prev) => [...prev, p]);
    addTypeCallback?.(p);
    setAddTypeCallback(null);
  }

  // Filtered records
  const filteredRecords = useMemo(() => {
    if (statusFilter === "DELETED") {
      return deletedRecords.filter((r) =>
        r.vehicleNo.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    return records.filter((r) => {
      const matchesSearch = r.vehicleNo.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;

      if (statusFilter === "PENDING") return r.status === "PENDING";
      if (statusFilter === "APPROVED") return r.status === "APPROVED";
      if (statusFilter === "PENDING_EXIT") return !hasExited(r);
      return true;
    });
  }, [records, deletedRecords, searchQuery, statusFilter]);

  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredRecords.slice(start, start + itemsPerPage);
  }, [filteredRecords, currentPage]);

  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage);

  const todayCount = records.filter(
    (r) => new Date(r.entryDate).toDateString() === new Date().toDateString()
  ).length;
  const pendingCount = records.filter((r) => r.status === "PENDING").length;

  async function handleExportGodownPDF() {
    const agency = await getClientAgencyHeader();
    await buildPdfReport({
      agencyName: agency.name,
      agencySubtitle: agency.subtitle,
      title: "Godown Plant Supply Trips & Live Stock Report",
      subtitle: `Filter: ${statusFilter} (${filteredRecords.length} trips)`,
      filename: `Godown_Supply_${new Date().toISOString().slice(0, 10)}.pdf`,
      orientation: "landscape",
      kpis: [
        { label: "Total Filled Received", value: pdfInt(totalFilled), tone: "info" },
        { label: "Total Empty Returned", value: pdfInt(totalEmpty), tone: "warning" },
        { label: "Today's Arrivals", value: pdfInt(todayCount), tone: "positive" },
        { label: "Awaiting Review", value: pdfInt(pendingCount), tone: pendingCount > 0 ? "warning" : "neutral" },
      ],
      sections: [
        ...(liveGodownStocks.length > 0
          ? [
              {
                kind: "table" as const,
                heading: "1. Live Godown Stock in Hand",
                head: [["Product", "Filled Cylinders", "Empty Cylinders", "Total Cylinders"]],
                body: liveGodownStocks.map((st) => [
                  st.productName,
                  pdfInt(st.godownFilled),
                  pdfInt(st.godownEmpty),
                  pdfInt(st.godownFilled + st.godownEmpty),
                ]),
                foot: [[
                  "TOTAL",
                  pdfInt(liveGodownStocks.reduce((s, x) => s + x.godownFilled, 0)),
                  pdfInt(liveGodownStocks.reduce((s, x) => s + x.godownEmpty, 0)),
                  pdfInt(liveGodownStocks.reduce((s, x) => s + x.godownFilled + x.godownEmpty, 0)),
                ]],
                columnStyles: { 1: { halign: "right" as const }, 2: { halign: "right" as const }, 3: { halign: "right" as const, fontStyle: "bold" as const } },
              },
            ]
          : []),
        {
          kind: "table",
          heading: "2. Supply Vehicle Arrivals & Returns Log",
          head: [["Vehicle No", "Entry Date", "Exit Date", "ERV No", "Filled Recd", "Empty Ret.", "Items Breakdown", "Status", "Submitted By"]],
          body: filteredRecords.map((r) => {
            const exitDt = getExitDate(r);
            const entrySummary = getEntryItems(r).map((it) => `${it.productName}:${it.qty}`).join(", ");
            const exitSummary = getExitItems(r).map((it) => `${it.productName}:${it.qty}`).join(", ");
            const breakdown = [entrySummary ? `In[${entrySummary}]` : "", exitSummary ? `Out[${exitSummary}]` : ""].filter(Boolean).join(" ") || "-";
            return [
              r.vehicleNo,
              formatDateTime(r.entryDate),
              exitDt ? formatDateTime(exitDt) : "In Godown",
              r.ervNo || "-",
              pdfInt(r.filledCylindersReceived),
              pdfInt(r.emptyCylindersReturned),
              breakdown,
              r.status,
              r.submittedBy.name,
            ];
          }),
          foot: [[
            "TOTAL",
            "",
            "",
            "",
            pdfInt(filteredRecords.reduce((s, r) => s + r.filledCylindersReceived, 0)),
            pdfInt(filteredRecords.reduce((s, r) => s + r.emptyCylindersReturned, 0)),
            "",
            "",
            "",
          ]],
          columnStyles: { 4: { halign: "right" }, 5: { halign: "right" } },
        },
      ],
      signatures: ["Godown Keeper", "Manager Verification"],
    });
  }

  async function handleExportGodownExcel() {
    await exportSheetsToExcel(`Godown_Supply_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: "Supply Trips",
        title: "Godown Supply Vehicle Log",
        subtitle: `Filter: ${statusFilter}`,
        orientation: "landscape",
        columns: [
          { header: "Vehicle No", key: "vehicleNo", type: "text" },
          { header: "Entry Date", key: "entryDate", type: "text" },
          { header: "Exit Date", key: "exitDate", type: "text" },
          { header: "ERV No", key: "ervNo", type: "text" },
          { header: "Filled Received", key: "filled", type: "int", sumTotal: true },
          { header: "Empty Returned", key: "empty", type: "int", sumTotal: true },
          { header: "Entry Items", key: "entryItems", type: "text", wrap: true, width: 28 },
          { header: "Exit Items", key: "exitItems", type: "text", wrap: true, width: 28 },
          { header: "Status", key: "status", type: "text" },
          { header: "Submitted By", key: "submittedBy", type: "text" },
        ],
        rows: filteredRecords.map((r) => {
          const exitDt = getExitDate(r);
          return {
            vehicleNo: r.vehicleNo,
            entryDate: formatDateTime(r.entryDate),
            exitDate: exitDt ? formatDateTime(exitDt) : "In Godown",
            ervNo: r.ervNo ?? "",
            filled: r.filledCylindersReceived,
            empty: r.emptyCylindersReturned,
            entryItems: getEntryItems(r).map((it) => `${it.productName}: ${it.qty}`).join(", "),
            exitItems: getExitItems(r).map((it) => `${it.productName}: ${it.qty}`).join(", "),
            status: r.status,
            submittedBy: r.submittedBy.name,
          };
        }),
      },
      ...(liveGodownStocks.length > 0
        ? [
            {
              name: "Live Godown Stock",
              title: "Live Godown Cylinder Stock in Hand",
              orientation: "portrait" as const,
              columns: [
                { header: "Product", key: "productName", type: "text" as const, width: 26 },
                { header: "Filled Cylinders", key: "godownFilled", type: "int" as const, sumTotal: true },
                { header: "Empty Cylinders", key: "godownEmpty", type: "int" as const, sumTotal: true },
                { header: "Total", key: "total", type: "int" as const, sumTotal: true },
              ],
              rows: liveGodownStocks.map((st) => ({
                ...st,
                total: st.godownFilled + st.godownEmpty,
              })),
            },
          ]
        : []),
    ]);
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <ErpMiniStatTile
          label="Total Filled Received"
          value={totalFilled}
          unit="units"
          subtext="All time approved"
          icon={<Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Total Empty Returned"
          value={totalEmpty}
          unit="units"
          subtext="All time approved"
          icon={<ArrowUpDown className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor="#D97706"
        />
        <ErpMiniStatTile
          label="Today's Arrivals"
          value={todayCount}
          unit="trips"
          subtext="Supply vehicles today"
          icon={<Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Awaiting Review"
          value={pendingCount}
          unit="pending"
          subtext="Pending approvals"
          icon={<CheckCircle2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
          accentColor={pendingCount > 0 ? "#E11D48" : "#10B981"}
        />
      </div>

      {/* Live Godown Cylinder Stock in Hand (Filled & Empty per Product) */}
      {liveGodownStocks.length > 0 && (
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Godown Stock in Hand
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Includes starting stock, approved plant arrivals/exits, deliveries, and vehicle loads
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold font-mono tabular-nums">
              <span className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                Filled: {liveGodownStocks.reduce((s, x) => s + x.godownFilled, 0)}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                Empty: {liveGodownStocks.reduce((s, x) => s + x.godownEmpty, 0)}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {liveGodownStocks.map((st) => (
              <div key={st.productId} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate mb-2" title={st.productName}>
                  {st.productName}
                </p>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-blue-600 dark:text-blue-400 font-semibold">
                    Filled: <strong>{st.godownFilled}</strong>
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    Empty: <strong>{st.godownEmpty}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Control Panel */}
      <div className="p-3.5 sm:p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row gap-3 justify-between items-stretch xl:items-center bg-white dark:bg-[#0F172A]">
        <div className="flex flex-col sm:flex-row gap-3 flex-1 min-w-0">
          <div className="relative flex-1 max-w-xs">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500"><Search className="w-4 h-4" /></span>
            <input type="text" placeholder="Search vehicle number..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-9 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
          </div>
          <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 self-start">
            {(["ALL", "PENDING", "APPROVED", "PENDING_EXIT", "DELETED"] as const).map((tab) => {
              const label =
                tab === "ALL"
                  ? "All"
                  : tab === "PENDING"
                  ? "Pending"
                  : tab === "APPROVED"
                  ? "Approved"
                  : tab === "PENDING_EXIT"
                  ? "In Godown"
                  : "Deleted Records";
              const active = statusFilter === tab;
              const count = tab === "DELETED" ? deletedRecords.length : undefined;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? tab === "DELETED"
                        ? "bg-rose-600 text-white"
                        : "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : tab === "DELETED" && deletedRecords.length > 0
                      ? "text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <span>{label}</span>
                  {count !== undefined && count > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <ExportActions onExportPDF={handleExportGodownPDF} onExportExcel={handleExportGodownExcel} />
          <button type="button" onClick={() => { setError(""); setModifyRecordId(null); setEntryVehicleNo(""); setEntryDate(new Date().toISOString().slice(0, 16)); setEntryNotes(""); setEntryErvNo(""); setEntryErvDate(""); if (products.length > 0) setEntryItems([newRow(products)]); entryGps.resetGps(); setEntryOpen(true); }} className="inline-flex items-center gap-1.5 py-2 px-3.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer">
            <LogIn className="w-3.5 h-3.5" /> Record Entry
          </button>
          <button type="button" onClick={() => { setError(""); if (products.length > 0) setExitItems([newRow(products)]); exitGps.resetGps(); setExitOpen(true); }} className="inline-flex items-center gap-1.5 py-2 px-3.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors cursor-pointer">
            <LogOut className="w-3.5 h-3.5" /> Record Exit
          </button>
        </div>
      </div>

      {/* Records Section */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
        {/* MOBILE STACKED CARDS (<768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filteredRecords.length === 0 ? (
            <div className="py-12 text-center">
              <Truck className="w-10 h-10 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="font-semibold text-slate-700 dark:text-slate-300 text-xs">
                {statusFilter === "DELETED" ? "No deleted supply records found" : "No records found"}
              </p>
            </div>
          ) : (
            paginatedRecords.map((r) => {
              const exited = hasExited(r);
              const exitDt = getExitDate(r);
              const isDeletedView = statusFilter === "DELETED";
              return (
                <div key={`mob-gdn-${r.id}`} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      {r.vehicleNo}
                    </span>
                    {isDeletedView ? (
                      <span className="badge badge-rose text-[11px] font-bold">Deleted</span>
                    ) : (
                      <StatusBadge status={r.status} />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-900/70 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-semibold block">Filled Received</span>
                      <span className="font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 text-sm">{r.filledCylindersReceived}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-semibold block">Empty Returned</span>
                      <span className="font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 text-sm">{r.emptyCylindersReturned}</span>
                    </div>
                    <div className="col-span-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      <span className="font-sans font-semibold text-slate-500 dark:text-slate-400">Entry:</span> {formatDateTime(r.entryDate)}
                    </div>
                    {exitDt && (
                      <div className="col-span-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold font-mono tabular-nums">
                        <span className="font-sans font-bold">Exit:</span> {formatDateTime(exitDt)}
                      </div>
                    )}
                    {isDeletedView && r.deletedAt && (
                      <div className="col-span-2 text-[11px] text-rose-600 dark:text-rose-400 font-semibold font-mono tabular-nums">
                        <span className="font-sans font-bold">Deleted On:</span> {formatDateTime(r.deletedAt)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">By: {r.submittedBy.name}</span>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {isDeletedView ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRestore(r)}
                            disabled={isPending}
                            className="rounded-md text-[11px] py-1 px-2 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> Restore
                          </button>
                          {canPermanentDelete && (
                            <button
                              type="button"
                              onClick={() => handlePermanentDelete(r)}
                              disabled={isPending}
                              className="rounded-md text-[11px] py-1 px-2 border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          {r.status === "PENDING" && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApprove(r.id)}
                                disabled={isPending}
                                className="rounded-md text-[11px] py-1 px-2 border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => openModifyEntry(r)}
                                disabled={isPending}
                                className="rounded-md text-[11px] py-1 px-2 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReject(r.id)}
                                disabled={isPending}
                                className="rounded-md text-[11px] py-1 px-2 border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {r.status === "APPROVED" && !exited && (
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                setExitRecordId(r.id);
                                const eItems = getEntryItems(r);
                                if (eItems.length > 0) {
                                  setExitItems(eItems.map((it) => ({ id: makeId(), productId: it.productId, productName: it.productName, qty: it.qty })));
                                } else if (products.length > 0) {
                                  setExitItems([newRow(products)]);
                                }
                                setExitOpen(true);
                              }}
                              className="text-[11px] py-1 px-2.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-md cursor-pointer"
                            >
                              Record Exit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleSoftDelete(r)}
                              disabled={isPending}
                              className="rounded-md text-[11px] py-1 px-2 border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                              title="Delete Record"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* DESKTOP TABLE (>=768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2.5 px-3 w-8 text-center"></th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Vehicle No.</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Entry Date &amp; Time</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Exit Date &amp; Time</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">Filled In</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">Empty Out</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Submitted By</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{statusFilter === "DELETED" ? "Deleted On" : "Status"}</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">GPS</th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-16 text-center">
                    <Truck className="w-10 h-10 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
                    <p className="font-semibold text-slate-700 dark:text-slate-300 text-sm">
                      {statusFilter === "DELETED" ? "No deleted records found" : "No records found"}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      {statusFilter === "DELETED" ? "Any supply vehicle records you delete will appear here." : "Try adjusting your filters or search terms."}
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((r) => {
                  const exited = hasExited(r);
                  const exitDt = getExitDate(r);
                  const isExpanded = !!expandedRows[r.id];
                  const entryCylinders = getEntryItems(r);
                  const exitCylinders = getExitItems(r);
                  const isDeletedView = statusFilter === "DELETED";
                  return (
                    <Fragment key={r.id}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer" onClick={() => toggleRow(r.id)}>
                        <td className="text-center py-3 px-3">
                          <button type="button" className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500 dark:text-slate-400">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">{r.vehicleNo}</span>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">{formatDateTime(r.entryDate)}</td>
                        <td className="py-3 px-3 text-xs">
                          {exitDt ? (
                            <span className="font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatDateTime(exitDt)}</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">In Godown</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-bold font-mono tabular-nums text-sm text-blue-600 dark:text-blue-400">{r.filledCylindersReceived}</td>
                        <td className="py-3 px-3 text-center font-bold font-mono tabular-nums text-sm text-amber-600 dark:text-amber-400">{r.emptyCylindersReturned}</td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300 font-medium text-xs">{r.submittedBy.name}</td>
                        <td className="py-3 px-3">
                          {isDeletedView ? (
                            <span className="text-xs font-mono tabular-nums font-medium text-rose-600 dark:text-rose-400">
                              {r.deletedAt ? formatDateTime(r.deletedAt) : "Deleted"}
                            </span>
                          ) : (
                            <StatusBadge status={r.status} />
                          )}
                        </td>
                        <td className="text-center py-3 px-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-col gap-1 items-center justify-center">
                            {r.entryLat && r.entryLng ? (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${r.entryLat},${r.entryLng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 rounded px-1.5 py-0.5 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors inline-flex items-center gap-0.5 whitespace-nowrap"
                                title="Entry Geolocation"
                              >
                                Entry <Navigation className="w-2.5 h-2.5" />
                              </a>
                            ) : null}
                            {r.exitLat && r.exitLng ? (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${r.exitLat},${r.exitLng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded px-1.5 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors inline-flex items-center gap-0.5 whitespace-nowrap"
                                title="Exit Geolocation"
                              >
                                Exit <Navigation className="w-2.5 h-2.5" />
                              </a>
                            ) : null}
                            {!r.entryLat && !r.exitLat && <span className="text-[11px] text-slate-400 dark:text-slate-500">—</span>}
                          </div>
                        </td>
                        <td className="text-center py-3 px-3" onClick={(e) => e.stopPropagation()}>
                          {isDeletedView ? (
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleRestore(r)}
                                disabled={isPending}
                                className="rounded-md text-[11px] py-1 px-2 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                title="Restore to active records"
                              >
                                <RotateCcw className="w-3 h-3" /> Restore
                              </button>
                              {canPermanentDelete && (
                                <button
                                  type="button"
                                  onClick={() => handlePermanentDelete(r)}
                                  disabled={isPending}
                                  className="rounded-md text-[11px] py-1 px-2 border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  title="Permanently remove from database"
                                >
                                  <Trash2 className="w-3 h-3" /> Delete Permanently
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-1">
                              {r.status === "PENDING" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleApprove(r.id)}
                                    disabled={isPending}
                                    className="rounded-md text-[11px] py-1 px-2 border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                                    title="Approve Entry"
                                  >
                                    <Check className="w-3 h-3" /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openModifyEntry(r)}
                                    disabled={isPending}
                                    className="rounded-md text-[11px] py-1 px-2 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                                    title="Modify Entry"
                                  >
                                    <Edit className="w-3 h-3" /> Modify
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleReject(r.id)}
                                    disabled={isPending}
                                    className="rounded-md text-[11px] py-1 px-2 border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                                    title="Reject Entry"
                                  >
                                    <X className="w-3 h-3" /> Reject
                                  </button>
                                </>
                              )}
                              {r.status === "APPROVED" && !exited && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError("");
                                    setExitRecordId(r.id);
                                    const eItems = getEntryItems(r);
                                    if (eItems.length > 0) {
                                      setExitItems(eItems.map((it) => ({ id: makeId(), productId: it.productId, productName: it.productName, qty: it.qty })));
                                    } else if (products.length > 0) {
                                      setExitItems([newRow(products)]);
                                    }
                                    setExitErvNo(r.ervNo || "");
                                    setExitErvDate(r.ervDate ? new Date(r.ervDate).toISOString().slice(0, 10) : "");
                                    setExitOpen(true);
                                  }}
                                  className="rounded-md text-xs py-1 px-2.5 font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
                                >
                                  Record Exit
                                </button>
                              )}
                              {r.status === "APPROVED" && exited && (
                                <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5">
                                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                    <Check className="w-3.5 h-3.5 text-emerald-500" /> Done
                                  </span>
                                  <div className="flex flex-col sm:flex-row gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openModifyEntry(r)}
                                      disabled={isPending}
                                      className="rounded-md text-[11px] py-1 px-2 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                                      title="Modify Entry details"
                                    >
                                      <Edit className="w-3 h-3" /> Edit Entry
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openModifyExit(r)}
                                      disabled={isPending}
                                      className="rounded-md text-[11px] py-1 px-2 border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                                      title="Modify Exit details"
                                    >
                                      <Edit className="w-3 h-3" /> Edit Exit
                                    </button>
                                  </div>
                                </div>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleSoftDelete(r)}
                                  disabled={isPending}
                                  className="rounded-md text-[11px] py-1 px-2 border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                                  title="Delete record"
                                >
                                  <Trash2 className="w-3 h-3" /> Delete
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>

                      {/* Expandable row */}
                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-slate-900/50">
                          <td colSpan={10} className="p-4 border-t border-slate-200 dark:border-slate-800">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {/* Entry details */}
                              <div className="bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                                <div className="flex items-center gap-2 pb-2 mb-3 border-b border-slate-200 dark:border-slate-800">
                                  <LogIn className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">Entry Summary (Filled In)</h4>
                                </div>
                                {entryCylinders.length === 0 ? (
                                  <p className="text-xs text-slate-400 dark:text-slate-500 italic">No entry details available.</p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {entryCylinders.map((item, idx) => (
                                      <div key={idx} className="flex justify-between items-center text-xs py-1 border-b border-dashed border-slate-200 dark:border-slate-800 last:border-b-0">
                                        <span className="text-slate-600 dark:text-slate-300 font-medium">{item.productName}</span>
                                        <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{item.qty} units</span>
                                      </div>
                                    ))}
                                    <div className="flex justify-between items-center text-xs font-bold pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                                      <span>Total Received</span>
                                      <span className="font-mono tabular-nums">{r.filledCylindersReceived} units</span>
                                    </div>
                                    {r.ervNo && (
                                      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
                                        <div>
                                          <span className="font-semibold text-slate-700 dark:text-slate-300">Invoice No:</span>{" "}
                                          <span className="font-mono bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">{r.ervNo}</span>
                                        </div>
                                        {r.ervDate && (
                                          <div>
                                            <span className="font-semibold text-slate-700 dark:text-slate-300">Invoice Issue Date:</span>{" "}
                                            <span className="font-mono tabular-nums">{new Date(r.ervDate).toLocaleDateString()}</span>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                                {r.notes && (
                                  <div className="mt-3 p-3 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                                    <span className="font-semibold block mb-0.5 text-slate-700 dark:text-slate-200">Entry Notes:</span>
                                    {r.notes}
                                  </div>
                                )}
                              </div>

                              {/* Exit details */}
                              <div className="bg-white dark:bg-[#0F172A] p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                                <div className="flex items-center gap-2 pb-2 mb-3 border-b border-slate-200 dark:border-slate-800">
                                  <LogOut className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">Exit Summary (Empty Out)</h4>
                                </div>
                                {!exited ? (
                                  <div className="flex flex-col items-center justify-center py-6">
                                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">Vehicle has not exited yet.</p>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); setError(""); setExitRecordId(r.id); if (products.length > 0) setExitItems([newRow(products)]); setExitOpen(true); }} className="btn btn-secondary mt-3 text-xs py-1.5 px-3 flex items-center gap-1.5 cursor-pointer">
                                      <LogOut className="w-3.5 h-3.5" /> Record Exit Now
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {exitCylinders.length === 0 ? (
                                      <p className="text-xs text-slate-400 dark:text-slate-500 italic">No exit details available.</p>
                                    ) : (
                                      exitCylinders.map((item, idx) => (
                                        <div key={idx} className="flex justify-between items-center text-xs py-1 border-b border-dashed border-slate-200 dark:border-slate-800 last:border-b-0">
                                          <span className="text-slate-600 dark:text-slate-300 font-medium">{item.productName}</span>
                                          <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{item.qty} units</span>
                                        </div>
                                      ))
                                    )}
                                    <div className="flex justify-between items-center text-xs font-bold pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                                      <span>Total Returned</span>
                                      <span className="font-mono tabular-nums">{r.emptyCylindersReturned} units</span>
                                    </div>
                                    {getExitNotes(r) && (
                                      <div className="mt-3 p-3 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                                        <span className="font-semibold block mb-0.5 text-slate-700 dark:text-slate-200">Exit Notes:</span>
                                        {getExitNotes(r)}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Panel */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-slate-50/70 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800">
            <div className="flex-1 flex justify-between sm:hidden">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                disabled={currentPage === 1}
                className="relative inline-flex items-center px-3.5 py-1.5 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-md text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="ml-3 relative inline-flex items-center px-3.5 py-1.5 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-md text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                Next
              </button>
            </div>
            <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium font-mono tabular-nums">
                  Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{Math.min((currentPage - 1) * itemsPerPage + 1, filteredRecords.length)}</span> to{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{Math.min(currentPage * itemsPerPage, filteredRecords.length)}</span> of{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{filteredRecords.length}</span> entries
                </p>
              </div>
              <div>
                <nav className="relative z-0 inline-flex rounded-md gap-1" aria-label="Pagination">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                    disabled={currentPage === 1}
                    className="relative inline-flex items-center px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const pageNum = idx + 1;
                    return (
                      <button
                        type="button"
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`relative inline-flex items-center px-3 py-1.5 rounded-md border text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                          currentPage === pageNum
                            ? "z-10 bg-blue-600 border-blue-600 text-white"
                            : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="relative inline-flex items-center px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </nav>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Entry Modal ─────────────────────────────────────────────────────────── */}
      <Modal
        open={entryOpen}
        onClose={() => { setEntryOpen(false); setModifyRecordId(null); }}
        title={modifyRecordId ? "Modify Vehicle Entry" : "Record Vehicle Entry"}
        subtitle={modifyRecordId ? "Update details for this company supply vehicle arrival" : "Log a new company supply vehicle arrival"}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => { setEntryOpen(false); setModifyRecordId(null); }} className="btn btn-secondary">Cancel</button>
            <button form="entry-form" type="submit" disabled={isPending} className="btn btn-primary px-5">
              {isPending ? "Submitting..." : modifyRecordId ? "Update Entry" : "Record Entry"}
            </button>
          </>
        }
      >
        <form id="entry-form" onSubmit={handleEntrySubmit} className="space-y-4">
          {error && (
            <div className="text-xs px-3.5 py-2.5 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          <LocationStatusCard
            location={{
              lat: entryGps.gps.lat,
              lng: entryGps.gps.lng,
              accuracy: entryGps.gps.accuracy,
              status: entryGps.gps.loading ? "loading" : entryGps.gps.lat !== null ? "success" : entryGps.gps.error ? "denied" : "idle",
              error: entryGps.gps.error,
              hint: entryGps.gps.hint ?? null,
            }}
            onCapture={entryGps.captureGps}
            showWhenIdle
            label="Entry Location"
          />
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vehicle &amp; Schedule</p>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Vehicle Number *</label>
                <div className="relative">
                  <input value={entryVehicleNo} onChange={(e) => setEntryVehicleNo(e.target.value.toUpperCase())} placeholder="MH12AB1234" className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-bold tracking-widest focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" style={{ textTransform: "uppercase" }} />
                  {entryVehicleNo && (
                    <span className="absolute inset-y-0 right-2 flex items-center">
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 rounded px-1.5 py-0.5">✓ OK</span>
                    </span>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Entry Date &amp; Time *</label>
                <input type="datetime-local" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Invoice No</label>
                <input value={entryErvNo} onChange={(e) => setEntryErvNo(e.target.value)} placeholder="e.g. INV-12345" className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Invoice Issue Date</label>
                <CalendarPicker
                  value={entryErvDate}
                  onChange={setEntryErvDate}
                  className="w-full"
                />
              </div>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-visible bg-white dark:bg-[#0F172A]">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 rounded-t-lg">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Cylinders Received</p>
            </div>
            <div className="p-4">
              <CylinderRows items={entryItems} products={products} onChange={setEntryItems} onAddType={openAddType} label="" />
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Remarks (Optional)</p>
            </div>
            <div className="p-4">
              <textarea value={entryNotes} onChange={(e) => setEntryNotes(e.target.value)} rows={2} placeholder="Driver details, invoice / challan numbers, supply company remarks..." className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
            </div>
          </div>
        </form>
      </Modal>

      {/* ── Exit Modal ────────────────────────────────────────────────────────── */}
      <Modal
        open={exitOpen}
        onClose={() => { setExitOpen(false); setExitRecordId(""); }}
        title={isEditingExit ? "Modify Vehicle Exit" : "Record Vehicle Exit"}
        subtitle={isEditingExit ? "Update empty cylinder returns for this vehicle" : "Log empty cylinder returns for an in-godown vehicle"}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => { setExitOpen(false); setExitRecordId(""); }} className="btn btn-secondary">Cancel</button>
            <button form="exit-form" type="submit" disabled={isPending || !exitRecordId} className="inline-flex items-center justify-center rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-semibold text-xs px-5 py-2 transition-colors cursor-pointer">
              {isPending ? "Saving..." : isEditingExit ? "Update Exit" : "Record Exit"}
            </button>
          </>
        }
      >
        <form id="exit-form" onSubmit={handleExitSubmit} className="space-y-4">
          {error && (
            <div className="text-xs px-3.5 py-2.5 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          <LocationStatusCard
            location={{
              lat: exitGps.gps.lat,
              lng: exitGps.gps.lng,
              accuracy: exitGps.gps.accuracy,
              status: exitGps.gps.loading ? "loading" : exitGps.gps.lat !== null ? "success" : exitGps.gps.error ? "denied" : "idle",
              error: exitGps.gps.error,
              hint: exitGps.gps.hint ?? null,
            }}
            onCapture={exitGps.captureGps}
            showWhenIdle
            label="Exit Location"
          />
          
          {isEditingExit ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vehicle Under Review</p>
              </div>
              <div className="p-4 bg-slate-50/50 dark:bg-slate-900/40">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md bg-blue-100 dark:bg-blue-950/60 flex items-center justify-center">
                    <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <p className="text-xs font-bold font-mono text-blue-800 dark:text-blue-300">{selectedRecord?.vehicleNo}</p>
                    <p className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400">Entered: {selectedRecord ? formatDateTime(selectedRecord.entryDate) : ""}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-visible bg-white dark:bg-[#0F172A]">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 rounded-t-lg">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Select Active Vehicle</p>
              </div>
              <div className="p-4">
                {pendingExitRecords.length === 0 ? (
                  <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 flex flex-col items-center text-center">
                    <Truck className="w-7 h-7 text-amber-500 mb-2" />
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-300">No vehicles currently in Godown</p>
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">Record a vehicle entry first, then approve it to log an exit.</p>
                  </div>
                ) : (
                  <CustomSelect
                    value={exitRecordId}
                    onChange={(val) => {
                      setExitRecordId(val);
                      const rec = records.find((r) => r.id === val);
                      if (rec) {
                        const eItems = getEntryItems(rec);
                        if (eItems.length > 0) {
                          setExitItems(eItems.map((it) => ({ id: makeId(), productId: it.productId, productName: it.productName, qty: it.qty })));
                        }
                        setExitErvNo(rec.ervNo || "");
                        setExitErvDate(rec.ervDate ? new Date(rec.ervDate).toISOString().slice(0, 10) : "");
                      }
                    }}
                    options={pendingExitRecords.map((r) => ({
                      value: r.id,
                      label: `${r.vehicleNo} - Entered ${formatDateTime(r.entryDate)}`
                    }))}
                    placeholder="- Choose a vehicle -"
                  />
                )}
              </div>
            </div>
          )}
          {selectedRecord && (
            <div className="px-4 py-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-xs font-bold font-mono text-emerald-800 dark:text-emerald-300">{selectedRecord.vehicleNo}</p>
                  <p className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">Entered: {formatDateTime(selectedRecord.entryDate)}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Filled In</p>
                <p className="text-base font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-200">{selectedRecord.filledCylindersReceived} <span className="text-[11px] font-sans font-normal">pcs</span></p>
              </div>
            </div>
          )}
          {selectedRecord && (
            <>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Exit Details &amp; Invoice Info</p>
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Exit Date &amp; Time *</label>
                    <input type="datetime-local" value={exitDate} onChange={(e) => setExitDate(e.target.value)} className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Invoice No</label>
                    <input value={exitErvNo} onChange={(e) => setExitErvNo(e.target.value)} placeholder="e.g. INV-12345" className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">Invoice Issue Date</label>
                    <CalendarPicker
                      value={exitErvDate}
                      onChange={setExitErvDate}
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-visible bg-white dark:bg-[#0F172A]">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 rounded-t-lg">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Cylinders Returned (Empty Out)</p>
                </div>
                <div className="p-4">
                  <CylinderRows items={exitItems} products={products} onChange={setExitItems} onAddType={openAddType} label="" />
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Exit Notes (Optional)</p>
                </div>
                <div className="p-4">
                  <textarea value={exitNotes} onChange={(e) => setExitNotes(e.target.value)} rows={2} placeholder="Driver status, cylinder condition notes..." className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20" />
                </div>
              </div>
            </>
          )}
        </form>
      </Modal>

      <AddTypeModal open={addTypeOpen} onClose={() => setAddTypeOpen(false)} onAdded={handleTypeAdded} />
    </div>
  );
}


