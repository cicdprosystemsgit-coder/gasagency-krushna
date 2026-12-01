"use client";

import { useState, useTransition, useCallback, useMemo, Fragment } from "react";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StatsCard } from "@/components/ui/StatsCard";
import { CustomSelect } from "@/components/ui/CustomSelect";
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
      <div className="flex items-center justify-between border-b pb-2">
        <label className="text-[12px] font-bold tracking-wider uppercase text-slate-500 flex items-center gap-1.5">
          {label && (
            <>
              <span>{label}</span>
              <span title="Add all products that need to be tracked on this vehicle log">
                <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </>
          )}
        </label>
        <button
          type="button"
          disabled={items.length >= products.length}
          onClick={() => onChange([...items, newRow(products, items)])}
          className="flex items-center gap-1 text-[11px] font-bold px-3 py-1.5 rounded-lg transition-all border shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ background: "#EFF6FF", color: "#2563EB", borderColor: "#BFDBFE" }}
          title={items.length >= products.length ? "All available cylinder types are already added" : undefined}
        >
          <Plus className="w-3.5 h-3.5" /> Add Cylinder Type
        </button>
      </div>

      {items.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed text-center"
          style={{ borderColor: "#E2E8F0", background: "#F8FAFC" }}
        >
          <AlertCircle className="w-6 h-6 mb-2 text-slate-400 animate-pulse" />
          <p className="text-[13px] font-medium text-slate-500">No cylinder types added yet</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Click the "Add Cylinder Type" button to register cylinders to this vehicle.</p>
        </div>
      ) : (
        <div className="border border-slate-200 rounded-xl overflow-visible shadow-xs bg-white">
          <div className="overflow-visible">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b" style={{ borderColor: "#E2E8F0" }}>
                  <th className="py-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Cylinder Product Type</th>
                  <th className="py-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 text-center w-36">Quantity</th>
                  <th className="py-2.5 px-3 w-12 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((row) => {
                  const otherSelectedIds = new Set(
                    items.filter((r) => r.id !== row.id && r.productId).map((r) => r.productId)
                  );
                  const availableProductsForRow = products.filter(
                    (p) => p.id === row.productId || !otherSelectedIds.has(p.id)
                  );

                  return (
                  <tr key={row.id} className="hover:bg-slate-50/50 transition-colors">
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
                        <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden h-7 bg-white">
                          <button
                            type="button"
                            onClick={() => updateRow(row.id, "qty", Math.max(0, row.qty - 1))}
                            className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 transition-colors"
                          >
                            <Minus className="w-3 h-3 text-slate-500" />
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={row.qty}
                            onChange={(e) => updateRow(row.id, "qty", e.target.value)}
                            className="w-10 h-7 text-center font-semibold text-slate-800 text-[12px] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none border-x border-slate-200"
                          />
                          <button
                            type="button"
                            onClick={() => updateRow(row.id, "qty", row.qty + 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 transition-colors"
                          >
                            <Plus className="w-3 h-3 text-slate-500" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => onChange(items.filter((r) => r.id !== row.id))}
                        className="btn-action btn-action-danger w-8 h-8 rounded-lg flex items-center justify-center mx-auto"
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
        <div
          className="flex items-center justify-between px-4 py-3 rounded-xl border shadow-xs"
          style={{ background: "#F8FAFC", borderColor: "#E2E8F0" }}
        >
          <span className="text-[12px] font-bold text-slate-500 uppercase tracking-wider">Total Cylinders</span>
          <span className="text-[18px] font-extrabold text-slate-800 px-3 py-0.5 rounded-lg bg-white border border-slate-200 shadow-2xs">
            {total} <span className="text-[11px] font-medium text-slate-400 lowercase">units</span>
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
          <div
            className="text-[13px] px-3.5 py-2.5 rounded-xl border flex items-center gap-2"
            style={{ background: "#FEF2F2", color: "#B91C1C", borderColor: "#FCA5A5" }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{err}</span>
          </div>
        )}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cylinder Product Details</p>
          </div>
          <div className="p-4">
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Type Name *</label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 19kg Commercial, 14.2kg Domestic"
              className="input text-[13px] focus:ring-2 focus:ring-blue-100"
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
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard title="Total Filled Received" value={totalFilled} subtitle="All time approved" icon={<Package className="w-5 h-5 text-blue-600" />} color="blue" />
        <StatsCard title="Total Empty Returned" value={totalEmpty} subtitle="All time approved" icon={<ArrowUpDown className="w-5 h-5 text-amber-600" />} color="orange" />
        <StatsCard title="Today's Arrivals" value={todayCount} subtitle="Supply vehicles today" icon={<Truck className="w-5 h-5 text-green-600" />} color="green" />
        <StatsCard title="Awaiting Review" value={pendingCount} subtitle="Pending approvals" icon={<CheckCircle2 className="w-5 h-5 text-rose-600" />} color={pendingCount > 0 ? "orange" : "green"} />
      </div>

      {/* Live Godown Cylinder Stock in Hand (Filled & Empty per Product) */}
      {liveGodownStocks.length > 0 && (
        <div className="p-4 rounded-xl border bg-white shadow-xs" style={{ borderColor: "var(--color-border)" }}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Live Godown Stock in Hand (Filled &amp; Empty Cylinders)
              </p>
              <p className="text-[11px] text-slate-400">
                Includes starting stock, approved plant arrivals/exits, deliveries, and vehicle loads
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
                Total Filled: {liveGodownStocks.reduce((s, x) => s + x.godownFilled, 0)}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                Total Empty: {liveGodownStocks.reduce((s, x) => s + x.godownEmpty, 0)}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {liveGodownStocks.map((st) => (
              <div key={st.productId} className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
                <p className="text-xs font-bold text-slate-800 truncate mb-2" title={st.productName}>
                  {st.productName}
                </p>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-blue-700 font-semibold">
                    Filled: <strong>{st.godownFilled}</strong>
                  </span>
                  <span className="text-amber-700 font-semibold">
                    Empty: <strong>{st.godownEmpty}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Control Panel */}
      <div className="p-4 rounded-xl border flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center shadow-sm bg-white" style={{ borderColor: "var(--color-border)" }}>
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-xs">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400"><Search className="w-4 h-4" /></span>
            <input type="text" placeholder="Search vehicle number..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="input pl-9 text-[13px]" />
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border self-start" style={{ background: "var(--color-bg)", borderColor: "var(--color-border)" }}>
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
                  onClick={() => setStatusFilter(tab)}
                  className="px-3 py-1 rounded-md text-[12px] font-semibold transition-all whitespace-nowrap flex items-center gap-1.5"
                  style={
                    active
                      ? {
                          background: tab === "DELETED" ? "#FEF2F2" : "#FFFFFF",
                          color: tab === "DELETED" ? "#DC2626" : "var(--color-text-primary)",
                          boxShadow: "var(--shadow-sm)",
                        }
                      : { color: tab === "DELETED" && deletedRecords.length > 0 ? "#DC2626" : "var(--color-text-secondary)" }
                  }
                >
                  <span>{label}</span>
                  {count !== undefined && count > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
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
          <button onClick={() => { setError(""); setModifyRecordId(null); setEntryVehicleNo(""); setEntryDate(new Date().toISOString().slice(0, 16)); setEntryNotes(""); setEntryErvNo(""); setEntryErvDate(""); if (products.length > 0) setEntryItems([newRow(products)]); entryGps.resetGps(); setEntryOpen(true); }} className="btn btn-primary py-2 px-4 shadow-sm">
            <LogIn className="w-4 h-4" /> Record Entry
          </button>
          <button onClick={() => { setError(""); if (products.length > 0) setExitItems([newRow(products)]); exitGps.resetGps(); setExitOpen(true); }} className="btn py-2 px-4 shadow-sm hover:opacity-95 font-semibold text-[13px]" style={{ background: "#F59E0B", color: "#FFFFFF" }}>
            <LogOut className="w-4 h-4" /> Record Exit
          </button>
        </div>
      </div>

      {/* Records Section */}
      <div className="rounded-xl border shadow-sm overflow-hidden bg-white" style={{ borderColor: "var(--color-border)" }}>
        {/* MOBILE STACKED CARDS (<768px) */}
        <div className="block md:hidden divide-y divide-slate-100">
          {filteredRecords.length === 0 ? (
            <div className="py-12 text-center">
              <Truck className="w-10 h-10 mx-auto mb-2 text-slate-300" />
              <p className="font-semibold text-slate-700 text-xs">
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
                    <span className="font-mono text-xs font-bold text-slate-800 px-2.5 py-1 rounded bg-slate-100 border">
                      {r.vehicleNo}
                    </span>
                    {isDeletedView ? (
                      <span className="badge badge-rose text-[11px] font-bold">Deleted</span>
                    ) : (
                      <StatusBadge status={r.status} />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Filled Received</span>
                      <span className="font-bold text-blue-600 text-sm">{r.filledCylindersReceived}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Empty Returned</span>
                      <span className="font-bold text-amber-600 text-sm">{r.emptyCylindersReturned}</span>
                    </div>
                    <div className="col-span-2 text-[11px] text-slate-500">
                      <span className="font-bold">Entry:</span> {formatDateTime(r.entryDate)}
                    </div>
                    {exitDt && (
                      <div className="col-span-2 text-[11px] text-emerald-600 font-semibold">
                        <span className="font-bold">Exit:</span> {formatDateTime(exitDt)}
                      </div>
                    )}
                    {isDeletedView && r.deletedAt && (
                      <div className="col-span-2 text-[11px] text-rose-600 font-semibold">
                        <span className="font-bold">Deleted On:</span> {formatDateTime(r.deletedAt)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500 font-medium">By: {r.submittedBy.name}</span>
                    <div className="flex items-center gap-1.5">
                      {isDeletedView ? (
                        <>
                          <button
                            onClick={() => handleRestore(r)}
                            disabled={isPending}
                            className="btn text-[11px] py-1 px-2 border border-blue-300 bg-blue-50 text-blue-700 font-bold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" /> Restore
                          </button>
                          {canPermanentDelete && (
                            <button
                              onClick={() => handlePermanentDelete(r)}
                              disabled={isPending}
                              className="btn text-[11px] py-1 px-2 border border-rose-300 bg-rose-50 text-rose-700 font-bold inline-flex items-center gap-1"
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
                                onClick={() => handleApprove(r.id)}
                                disabled={isPending}
                                className="btn text-[11px] py-1 px-2 border border-emerald-300 bg-emerald-50 text-emerald-700 font-bold"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => openModifyEntry(r)}
                                disabled={isPending}
                                className="btn text-[11px] py-1 px-2 border border-blue-300 bg-blue-50 text-blue-700 font-bold"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleReject(r.id)}
                                disabled={isPending}
                                className="btn text-[11px] py-1 px-2 border border-rose-300 bg-rose-50 text-rose-700 font-bold"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {r.status === "APPROVED" && !exited && (
                            <button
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
                              className="btn text-[11px] py-1 px-2.5 bg-amber-500 text-white font-bold rounded-lg"
                            >
                              Record Exit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => handleSoftDelete(r)}
                              disabled={isPending}
                              className="btn text-[11px] py-1 px-2 border border-rose-300 bg-rose-50 text-rose-700 font-bold inline-flex items-center gap-0.5"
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
          <table className="table">
            <thead>
              <tr className="bg-slate-50 border-b">
                <th className="w-8 text-center"></th>
                <th>Vehicle No.</th>
                <th>Entry Date &amp; Time</th>
                <th>Exit Date &amp; Time</th>
                <th className="text-center">Filled In</th>
                <th className="text-center">Empty Out</th>
                <th>Submitted By</th>
                <th>{statusFilter === "DELETED" ? "Deleted On" : "Status"}</th>
                <th className="text-center">GPS</th>
                <th className="text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-16 text-center">
                    <Truck className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                    <p className="font-semibold text-slate-700 text-[14px]">
                      {statusFilter === "DELETED" ? "No deleted records found" : "No records found"}
                    </p>
                    <p className="text-[12px] text-slate-400 mt-1">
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
                      <tr className="hover:bg-slate-50/50 transition-colors cursor-pointer" onClick={() => toggleRow(r.id)}>
                        <td className="text-center py-4">
                          <button type="button" className="p-1 rounded hover:bg-slate-100 transition-colors text-slate-500">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </td>
                        <td className="py-4">
                          <span className="font-mono text-[13px] font-bold text-slate-800 px-2.5 py-1 rounded bg-slate-100 border">{r.vehicleNo}</span>
                        </td>
                        <td className="text-[12px] text-slate-600 font-medium">{formatDateTime(r.entryDate)}</td>
                        <td className="text-[12px]">
                          {exitDt ? (
                            <span className="font-semibold text-emerald-600">{formatDateTime(exitDt)}</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold animate-pulse" style={{ background: "#FEF9C3", color: "#854D0E" }}>In Godown</span>
                          )}
                        </td>
                        <td className="text-center font-bold text-[14px] text-blue-600">{r.filledCylindersReceived}</td>
                        <td className="text-center font-bold text-[14px] text-amber-600">{r.emptyCylindersReturned}</td>
                        <td className="text-slate-600 font-medium text-[13px]">{r.submittedBy.name}</td>
                        <td className="py-4">
                          {isDeletedView ? (
                            <span className="text-[12px] font-medium text-rose-600">
                              {r.deletedAt ? formatDateTime(r.deletedAt) : "Deleted"}
                            </span>
                          ) : (
                            <StatusBadge status={r.status} />
                          )}
                        </td>
                        <td className="text-center py-4" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-col gap-1 items-center justify-center">
                            {r.entryLat && r.entryLng ? (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${r.entryLat},${r.entryLng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 hover:bg-blue-100 transition-all inline-flex items-center gap-0.5 whitespace-nowrap"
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
                                className="text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 hover:bg-amber-100 transition-all inline-flex items-center gap-0.5 whitespace-nowrap"
                                title="Exit Geolocation"
                              >
                                Exit <Navigation className="w-2.5 h-2.5" />
                              </a>
                            ) : null}
                            {!r.entryLat && !r.exitLat && <span className="text-[11px] text-slate-400 italic">—</span>}
                          </div>
                        </td>
                        <td className="text-center py-4" onClick={(e) => e.stopPropagation()}>
                          {isDeletedView ? (
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5">
                              <button
                                onClick={() => handleRestore(r)}
                                disabled={isPending}
                                className="btn text-[11px] py-1 px-2.5 border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                title="Restore to active records"
                              >
                                <RotateCcw className="w-3 h-3" /> Restore
                              </button>
                              {canPermanentDelete && (
                                <button
                                  onClick={() => handlePermanentDelete(r)}
                                  disabled={isPending}
                                  className="btn text-[11px] py-1 px-2.5 border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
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
                                    onClick={() => handleApprove(r.id)}
                                    disabled={isPending}
                                    className="btn text-[11px] py-1 px-2 border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap"
                                    title="Approve Entry"
                                  >
                                    <Check className="w-3 h-3" /> Approve
                                  </button>
                                  <button
                                    onClick={() => openModifyEntry(r)}
                                    disabled={isPending}
                                    className="btn text-[11px] py-1 px-2 border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap"
                                    title="Modify Entry"
                                  >
                                    <Edit className="w-3 h-3" /> Modify
                                  </button>
                                  <button
                                    onClick={() => handleReject(r.id)}
                                    disabled={isPending}
                                    className="btn text-[11px] py-1 px-2 border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap"
                                    title="Reject Entry"
                                  >
                                    <X className="w-3 h-3" /> Reject
                                  </button>
                                </>
                              )}
                              {r.status === "APPROVED" && !exited && (
                                <button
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
                                  className="btn text-[12px] py-1 px-3 font-bold text-white shadow-xs hover:opacity-95 transition-all"
                                  style={{ background: "#F59E0B" }}
                                >
                                  Record Exit
                                </button>
                              )}
                              {r.status === "APPROVED" && exited && (
                                <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                                  <span className="text-[12px] font-semibold text-slate-400 flex items-center gap-1">
                                    <Check className="w-3.5 h-3.5 text-emerald-500" /> Completed
                                  </span>
                                  <div className="flex flex-col sm:flex-row gap-1">
                                    <button
                                      onClick={() => openModifyEntry(r)}
                                      disabled={isPending}
                                      className="btn text-[11px] py-1 px-2 border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap"
                                      title="Modify Entry details"
                                    >
                                      <Edit className="w-3 h-3" /> Edit Entry
                                    </button>
                                    <button
                                      onClick={() => openModifyExit(r)}
                                      disabled={isPending}
                                      className="btn text-[11px] py-1 px-2 border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap"
                                      title="Modify Exit details"
                                    >
                                      <Edit className="w-3 h-3" /> Edit Exit
                                    </button>
                                  </div>
                                </div>
                              )}
                              {canDelete && (
                                <button
                                  onClick={() => handleSoftDelete(r)}
                                  disabled={isPending}
                                  className="btn text-[11px] py-1 px-2 border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 font-bold inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap"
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
                        <tr className="bg-slate-50/30">
                          <td colSpan={10} className="p-4 border-t">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
                              {/* Entry details */}
                              <div className="bg-white p-4 rounded-xl border">
                                <div className="flex items-center gap-2 pb-2 mb-3 border-b">
                                  <LogIn className="w-4 h-4 text-blue-600" />
                                  <h4 className="text-[12px] font-bold text-slate-800 uppercase tracking-wider">Entry Summary (Filled In)</h4>
                                </div>
                                {entryCylinders.length === 0 ? (
                                  <p className="text-[12px] text-slate-400 italic">No entry details available.</p>
                                ) : (
                                  <div className="space-y-2">
                                    {entryCylinders.map((item, idx) => (
                                      <div key={idx} className="flex justify-between items-center text-[13px] py-1 border-b border-dashed last:border-b-0">
                                        <span className="text-slate-600 font-medium">{item.productName}</span>
                                        <span className="font-bold text-slate-800">{item.qty} units</span>
                                      </div>
                                    ))}
                                    <div className="flex justify-between items-center text-[13px] font-bold pt-2 border-t text-slate-800">
                                      <span>Total Received</span>
                                      <span>{r.filledCylindersReceived} units</span>
                                    </div>
                                    {r.ervNo && (
                                      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col gap-1 text-[12px] text-slate-600">
                                        <div>
                                          <span className="font-semibold text-slate-700">Invoice No:</span> <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded border">{r.ervNo}</span>
                                        </div>
                                        {r.ervDate && (
                                          <div>
                                            <span className="font-semibold text-slate-700">Invoice Issue Date:</span> <span>{new Date(r.ervDate).toLocaleDateString()}</span>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                                {r.notes && (
                                  <div className="mt-4 p-3 rounded bg-slate-50 border text-[12px] text-slate-600">
                                    <span className="font-semibold block mb-0.5 text-slate-700">Entry Notes:</span>
                                    {r.notes}
                                  </div>
                                )}
                              </div>

                              {/* Exit details */}
                              <div className="bg-white p-4 rounded-xl border">
                                <div className="flex items-center gap-2 pb-2 mb-3 border-b">
                                  <LogOut className="w-4 h-4 text-emerald-600" />
                                  <h4 className="text-[12px] font-bold text-slate-800 uppercase tracking-wider">Exit Summary (Empty Out)</h4>
                                </div>
                                {!exited ? (
                                  <div className="flex flex-col items-center justify-center py-6">
                                    <p className="text-[12px] text-slate-400 italic">Vehicle has not exited yet.</p>
                                    <button onClick={(e) => { e.stopPropagation(); setError(""); setExitRecordId(r.id); if (products.length > 0) setExitItems([newRow(products)]); setExitOpen(true); }} className="btn btn-secondary mt-3 text-[11px] py-1.5 px-3 flex items-center gap-1.5">
                                      <LogOut className="w-3.5 h-3.5" /> Record Exit Now
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    {exitCylinders.length === 0 ? (
                                      <p className="text-[12px] text-slate-400 italic">No exit details available.</p>
                                    ) : (
                                      exitCylinders.map((item, idx) => (
                                        <div key={idx} className="flex justify-between items-center text-[13px] py-1 border-b border-dashed last:border-b-0">
                                          <span className="text-slate-600 font-medium">{item.productName}</span>
                                          <span className="font-bold text-slate-800">{item.qty} units</span>
                                        </div>
                                      ))
                                    )}
                                    <div className="flex justify-between items-center text-[13px] font-bold pt-2 border-t text-slate-800">
                                      <span>Total Returned</span>
                                      <span>{r.emptyCylindersReturned} units</span>
                                    </div>
                                    {getExitNotes(r) && (
                                      <div className="mt-4 p-3 rounded bg-slate-50 border text-[12px] text-slate-600">
                                        <span className="font-semibold block mb-0.5 text-slate-700">Exit Notes:</span>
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
          <div className="flex items-center justify-between px-6 py-4 bg-slate-50/50 border-t border-slate-100">
            <div className="flex-1 flex justify-between sm:hidden">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                disabled={currentPage === 1}
                className="relative inline-flex items-center px-4 py-2 border border-slate-300 text-xs font-semibold rounded-lg text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="ml-3 relative inline-flex items-center px-4 py-2 border border-slate-300 text-xs font-semibold rounded-lg text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                Next
              </button>
            </div>
            <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-slate-500 font-medium">
                  Showing <span className="font-semibold text-slate-800">{Math.min((currentPage - 1) * itemsPerPage + 1, filteredRecords.length)}</span> to{" "}
                  <span className="font-semibold text-slate-800">{Math.min(currentPage * itemsPerPage, filteredRecords.length)}</span> of{" "}
                  <span className="font-semibold text-slate-800">{filteredRecords.length}</span> entries
                </p>
              </div>
              <div>
                <nav className="relative z-0 inline-flex rounded-lg shadow-2xs gap-1" aria-label="Pagination">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                    disabled={currentPage === 1}
                    className="relative inline-flex items-center px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-500 hover:bg-slate-50 disabled:opacity-40 transition-colors"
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
                        className={`relative inline-flex items-center px-3 py-1.5 rounded-lg border text-xs font-bold transition-all duration-150 ${
                          currentPage === pageNum
                            ? "z-10 bg-blue-600 border-blue-600 text-white shadow-xs"
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300"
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
                    className="relative inline-flex items-center px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-500 hover:bg-slate-50 disabled:opacity-40 transition-colors"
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
            <button form="entry-form" type="submit" disabled={isPending} className="btn btn-primary shadow-sm px-5">
              {isPending ? "Submitting..." : modifyRecordId ? "Update Entry" : "Record Entry"}
            </button>
          </>
        }
      >
        <form id="entry-form" onSubmit={handleEntrySubmit} className="space-y-4">
          {error && (
            <div className="text-[13px] px-3.5 py-2.5 rounded-xl border flex items-center gap-2" style={{ background: "#FEF2F2", borderColor: "#FCA5A5", color: "#B91C1C" }}>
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
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Vehicle &amp; Schedule</p>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Vehicle Number *</label>
                <div className="relative">
                  <input value={entryVehicleNo} onChange={(e) => setEntryVehicleNo(e.target.value.toUpperCase())} placeholder="MH12AB1234" className="input font-mono text-[13px] font-bold tracking-widest" style={{ textTransform: "uppercase" }} />
                  {entryVehicleNo && (
                    <span className="absolute inset-y-0 right-2 flex items-center">
                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">✓ OK</span>
                    </span>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Entry Date &amp; Time *</label>
                <input type="datetime-local" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="input text-[13px]" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Invoice No</label>
                <input value={entryErvNo} onChange={(e) => setEntryErvNo(e.target.value)} placeholder="e.g. INV-12345" className="input text-[13px]" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Invoice Issue Date</label>
                <input type="date" value={entryErvDate} onChange={(e) => setEntryErvDate(e.target.value)} className="input text-[13px]" />
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 overflow-visible">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-xl">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cylinders Received</p>
            </div>
            <div className="p-4">
              <CylinderRows items={entryItems} products={products} onChange={setEntryItems} onAddType={openAddType} label="" />
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Remarks (Optional)</p>
            </div>
            <div className="p-4">
              <textarea value={entryNotes} onChange={(e) => setEntryNotes(e.target.value)} rows={2} placeholder="Driver details, invoice / challan numbers, supply company remarks..." className="input text-[13px] resize-none" />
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
            <button form="exit-form" type="submit" disabled={isPending || !exitRecordId} className="btn font-semibold text-[13px] px-5 shadow-sm" style={{ background: "#F59E0B", color: "#FFFFFF" }}>
              {isPending ? "Saving..." : isEditingExit ? "Update Exit" : "Record Exit"}
            </button>
          </>
        }
      >
        <form id="exit-form" onSubmit={handleExitSubmit} className="space-y-4">
          {error && (
            <div className="text-[13px] px-3.5 py-2.5 rounded-xl border flex items-center gap-2" style={{ background: "#FEF2F2", borderColor: "#FCA5A5", color: "#B91C1C" }}>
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
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Vehicle Under Review</p>
              </div>
              <div className="p-4 bg-slate-50/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                    <Truck className="w-4 h-4 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-[13px] font-bold font-mono text-blue-800">{selectedRecord?.vehicleNo}</p>
                    <p className="text-[11px] text-blue-600">Entered: {selectedRecord ? formatDateTime(selectedRecord.entryDate) : ""}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 overflow-visible">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-xl">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Select Active Vehicle</p>
              </div>
              <div className="p-4">
                {pendingExitRecords.length === 0 ? (
                  <div className="p-4 rounded-xl border flex flex-col items-center text-center" style={{ background: "#FFFBEB", borderColor: "#FDE68A" }}>
                    <Truck className="w-7 h-7 text-amber-500 mb-2" />
                    <p className="text-[13px] font-bold text-amber-800">No vehicles currently in Godown</p>
                    <p className="text-[11px] text-amber-600 mt-0.5">Record a vehicle entry first, then approve it to log an exit.</p>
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
            <div className="px-4 py-3 rounded-xl border flex items-center justify-between" style={{ background: "#F0FDF4", borderColor: "#BBF7D0" }}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <div>
                  <p className="text-[13px] font-bold font-mono text-emerald-800">{selectedRecord.vehicleNo}</p>
                  <p className="text-[11px] text-emerald-600">Entered: {formatDateTime(selectedRecord.entryDate)}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Filled In</p>
                <p className="text-[16px] font-extrabold text-emerald-800">{selectedRecord.filledCylindersReceived} <span className="text-[11px] font-normal">pcs</span></p>
              </div>
            </div>
          )}
          {selectedRecord && (
            <>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Exit Details &amp; Invoice Info</p>
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Exit Date &amp; Time *</label>
                    <input type="datetime-local" value={exitDate} onChange={(e) => setExitDate(e.target.value)} className="input text-[13px]" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Invoice No</label>
                    <input value={exitErvNo} onChange={(e) => setExitErvNo(e.target.value)} placeholder="e.g. INV-12345" className="input text-[13px]" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1.5">Invoice Issue Date</label>
                    <input type="date" value={exitErvDate} onChange={(e) => setExitErvDate(e.target.value)} className="input text-[13px]" />
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 overflow-visible">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-xl">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cylinders Returned (Empty Out)</p>
                </div>
                <div className="p-4">
                  <CylinderRows items={exitItems} products={products} onChange={setExitItems} onAddType={openAddType} label="" />
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Exit Notes (Optional)</p>
                </div>
                <div className="p-4">
                  <textarea value={exitNotes} onChange={(e) => setExitNotes(e.target.value)} rows={2} placeholder="Driver status, cylinder condition notes..." className="input text-[13px] resize-none" />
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


