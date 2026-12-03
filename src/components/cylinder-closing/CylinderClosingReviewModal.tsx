"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ExportActions } from "@/components/ui/ExportActions";
import { formatDate } from "@/lib/utils";
import {
  CheckCircle2,
  Edit2,
  ShieldCheck,
  AlertCircle,
  Truck,
  Save,
  ArrowUpRight,
} from "lucide-react";
import {
  computeClosingAggregates,
  type CylinderClosingDTO,
  type CylinderClosingItemDTO,
  type ReturnHandoffPayload,
} from "@/lib/cylinder-closing-helpers";
import {
  godownVerifyCylinderClosing,
  confirmCylinderClosing,
  editCylinderClosing,
} from "@/app/actions/cylinder-closing";
import { exportSingleCylinderClosingPDF, exportSingleCylinderClosingExcel } from "@/lib/exports/cylinder-closing-export";
import { CylinderClosingStepper } from "./CylinderClosingStepper";
import { CylinderClosingItemsTable, type CylinderClosingTableMode } from "./CylinderClosingItemsTable";
import { CylinderClosingStatusBadge } from "./CylinderClosingStatusBadge";

interface ProductOption {
  id: string;
  name: string;
  isCylinder?: boolean;
}

interface CylinderClosingReviewModalProps {
  closing: CylinderClosingDTO;
  role: "GODOWN_KEEPER" | "MANAGER" | "ADMIN";
  products: ProductOption[];
  initialEditMode?: boolean;
  onClose: () => void;
  onUpdated: (updated: CylinderClosingDTO) => void;
}

export function CylinderClosingReviewModal({
  closing,
  role,
  products,
  initialEditMode = false,
  onClose,
  onUpdated,
}: CylinderClosingReviewModalProps) {
  const router = useRouter();
  const [items, setItems] = useState<CylinderClosingItemDTO[]>(
    closing.items.map((it) => ({ ...it }))
  );
  const [godownNotes, setGodownNotes] = useState(closing.godownNotes || "");
  const [adminManagerNotes, setAdminManagerNotes] = useState(
    closing.adminManagerNotes || ""
  );
  const [editMode, setEditMode] = useState(
    initialEditMode ||
      (role === "GODOWN_KEEPER" && closing.status === "SUBMITTED_TO_GODOWN")
  );
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [needsReturnEntry, setNeedsReturnEntry] = useState(false);

  const isGodownKeeper = role === "GODOWN_KEEPER";
  const isAdminOrManager = role === "ADMIN" || role === "MANAGER";

  const canGodownVerify =
    isGodownKeeper && closing.status === "SUBMITTED_TO_GODOWN";
  const canConfirm =
    isAdminOrManager && closing.status !== "CONFIRMED";
  const canEdit =
    (isGodownKeeper && closing.status !== "CONFIRMED") || isAdminOrManager;

  const tableMode: CylinderClosingTableMode = useMemo(() => {
    if (canGodownVerify) return "GODOWN_VERIFY";
    if (editMode) return "STAFF_EDIT";
    return "READONLY";
  }, [canGodownVerify, editMode]);

  const activeStage =
    closing.status === "CONFIRMED"
      ? "CONFIRMED"
      : canGodownVerify || editMode
      ? "VERIFIED_BY_GODOWN"
      : closing.status;

  const totals = useMemo(
    () => computeClosingAggregates(items, activeStage),
    [items, activeStage]
  );

  const allProductsVerified =
    items.length > 0 && items.every((it) => it.isVerifiedByGodown);

  const roleBase =
    role === "ADMIN" ? "/admin" : role === "MANAGER" ? "/manager" : "/godown-keeper";

  const redirectToReturnEntryForm = (sourceClosing: CylinderClosingDTO) => {
    const handoff: ReturnHandoffPayload = {
      closingId: sourceClosing.id,
      dateKey: sourceClosing.dateKey,
      deliveryBoyId: sourceClosing.deliveryBoyId,
      deliveryBoyName: sourceClosing.deliveryBoy.name,
      vehicleId: sourceClosing.vehicleId,
      tripNumber: sourceClosing.tripNumber || 1,
      tripLogId: sourceClosing.tripLogId ?? null,
      tripLogIds: sourceClosing.tripLogIds || [],
      godownNotes: sourceClosing.godownNotes,
      items: sourceClosing.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loadedQty,
        deliveredQty: it.deliveredQty,
        pendingQty: it.pendingQty,
        expectedEmptyQty: it.expectedEmptyQty,
        verifiedFilledQty: it.verifiedFilledQty,
        verifiedEmptyQty: it.verifiedEmptyQty,
        verifiedDamagedQty: it.verifiedDamagedQty,
        flowType: it.flowType,
        godownItemNotes: it.godownItemNotes || it.itemNotes || null,
      })),
    };
    try {
      sessionStorage.setItem("pending_return_handoff", JSON.stringify(handoff));
    } catch {
      // Ignore storage restriction; URL returnClosingId still resolves from DB
    }
    onClose();
    router.push(
      `${roleBase}/godown?tab=fleet&date=${encodeURIComponent(
        sourceClosing.dateKey
      )}&returnClosingId=${encodeURIComponent(sourceClosing.id)}`
    );
  };

  const handleGodownSubmit = () => {
    setError("");
    if (!allProductsVerified) {
      setError("Please tick Verify on every product row before submitting to Admin/Manager.");
      return;
    }
    startTransition(async () => {
      const res = await godownVerifyCylinderClosing({
        closingId: closing.id,
        godownNotes,
        items,
      });
      if (res.error) {
        setError(res.error);
      } else if (res.closing) {
        onUpdated(res.closing);
        redirectToReturnEntryForm(res.closing);
      }
    });
  };

  const handleSaveEdits = () => {
    setError("");
    startTransition(async () => {
      const res = await editCylinderClosing({
        closingId: closing.id,
        godownNotes: isGodownKeeper || editMode ? godownNotes : undefined,
        adminManagerNotes: isAdminOrManager ? adminManagerNotes : undefined,
        items,
      });
      if (res.error) {
        setError(res.error);
      } else if (res.closing) {
        onUpdated(res.closing);
      }
    });
  };

  const handleConfirm = () => {
    setError("");
    setNeedsReturnEntry(false);
    startTransition(async () => {
      const prepared = items.map((it) => ({
        ...it,
        finalFilledQty:
          closing.status === "CONFIRMED" ? it.finalFilledQty : it.verifiedFilledQty,
        finalEmptyQty:
          closing.status === "CONFIRMED" ? it.finalEmptyQty : it.verifiedEmptyQty,
        finalDamagedQty:
          closing.status === "CONFIRMED" ? it.finalDamagedQty : it.verifiedDamagedQty,
      }));
      const res = await confirmCylinderClosing({
        closingId: closing.id,
        adminManagerNotes,
        items: prepared,
      });
      if (res.error) {
        setError(res.error);
        if ("requiresReturnEntry" in res && res.requiresReturnEntry) {
          setNeedsReturnEntry(true);
        }
      } else if (res.closing) {
        onUpdated(res.closing);
      }
    });
  };

  return (
    <Modal
      open={true}
      onClose={() => !isPending && onClose()}
      title={`Cylinder Closing — ${closing.deliveryBoy.name}`}
      subtitle={`${formatDate(closing.date)}${
        closing.vehicle
          ? ` · ${closing.vehicle.vehicleNo} (${closing.vehicle.vehicleName})`
          : ""
      }`}
      size="xl"
    >
      <div className="space-y-5 text-xs max-h-[75vh] overflow-y-auto pr-1">
        {/* Status Stepper */}
        <CylinderClosingStepper
          status={closing.status}
          submittedAt={closing.submittedAt}
          godownVerifiedAt={closing.godownVerifiedAt}
          godownKeeperName={closing.godownKeeper?.name}
          confirmedAt={closing.confirmedAt}
          confirmedByName={closing.confirmedBy?.name}
          confirmedByRole={closing.confirmedByRole}
        />

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400 block">Loaded</span>
            <span className="text-base font-black text-zinc-900">{totals.totalLoaded}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400 block">Delivered</span>
            <span className="text-base font-black text-blue-700">{totals.totalDelivered}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400 block">Pending</span>
            <span className="text-base font-black text-amber-700">{totals.totalPending}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400 block">Filled Ret</span>
            <span className="text-base font-black text-emerald-700">{totals.totalFilledReturned}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400 block">Empty Ret</span>
            <span className="text-base font-black text-purple-700">{totals.totalEmptyReturned}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400 block">Status</span>
            <div className="mt-0.5">
              <CylinderClosingStatusBadge status={closing.status} />
            </div>
          </div>
        </div>

        {(totals.filledVariance !== 0 || totals.emptyVariance !== 0 || totals.totalDamaged > 0) && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-bold">Reconciliation Variance / Special Flow Detected</p>
              <p className="text-[11px] text-amber-800">
                Filled Variance: <b>{totals.filledVariance > 0 ? `+${totals.filledVariance}` : totals.filledVariance}</b>
                {" · "}
                Empty Delta vs Deliveries: <b>{totals.emptyVariance > 0 ? `+${totals.emptyVariance}` : totals.emptyVariance}</b>
                {totals.totalDamaged > 0 && ` · Damaged/Leak: ${totals.totalDamaged}`}
              </p>
            </div>
          </div>
        )}

        {/* Toolbar for Edit Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-zinc-600">
            <Truck className="w-4 h-4 text-blue-600" />
            <span className="font-bold text-zinc-800 uppercase tracking-wider text-[11px]">
              Product-by-Product Cylinder Return Breakdown
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {closing.syncedToTripLogs ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3" /> Synced with Vehicle Return Form
              </span>
            ) : closing.status === "VERIFIED_BY_GODOWN" ? (
              <button
                type="button"
                onClick={() => redirectToReturnEntryForm(closing)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition cursor-pointer"
              >
                <Truck className="w-3 h-3" />
                Open Vehicle Return Entry Form
                <ArrowUpRight className="w-3 h-3" />
              </button>
            ) : null}

            {canEdit && !canGodownVerify && (
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  editMode
                    ? "bg-amber-100 text-amber-900 border-amber-300"
                    : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                }`}
              >
                <Edit2 className="w-3.5 h-3.5" />
                {editMode ? "Editing Active" : "Edit Counts"}
              </button>
            )}
          </div>
        </div>

        {/* Product Table */}
        <CylinderClosingItemsTable
          items={items}
          status={closing.status}
          mode={tableMode}
          products={products}
          onChange={setItems}
        />

        {/* Notes Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {closing.deliveryBoyNotes && (
            <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-xl md:col-span-2">
              <p className="text-[10px] font-bold uppercase text-blue-700 mb-0.5">
                Delivery Boy Remarks
              </p>
              <p className="text-xs text-zinc-700">{closing.deliveryBoyNotes}</p>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Godown Keeper Verification Remarks
            </label>
            <textarea
              rows={2}
              disabled={!canGodownVerify && !(editMode && isGodownKeeper)}
              value={godownNotes}
              onChange={(e) => setGodownNotes(e.target.value)}
              placeholder="Physical inspection notes, seal check, swapped cylinders..."
              className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-zinc-50 disabled:text-zinc-500"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Admin / Manager Confirmation Notes
            </label>
            <textarea
              rows={2}
              disabled={!isAdminOrManager || (!canConfirm && !editMode)}
              value={adminManagerNotes}
              onChange={(e) => setAdminManagerNotes(e.target.value)}
              placeholder="Shortage approval, stock adjustment notes..."
              className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-zinc-50 disabled:text-zinc-500"
            />
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            {needsReturnEntry && (
              <button
                type="button"
                onClick={() => redirectToReturnEntryForm(closing)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                Open Vehicle Return Entry Form
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-200">
          <ExportActions
            onExportPDF={() => exportSingleCylinderClosingPDF(closing)}
            onExportExcel={() => exportSingleCylinderClosingExcel(closing)}
            pdfLabel="Closing PDF"
            excelLabel="Closing Excel"
            size="sm"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 transition cursor-pointer"
            >
              Close
            </button>

            {editMode && !canGodownVerify && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveEdits}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {isPending ? "Saving..." : "Save Edits"}
              </button>
            )}

            {canGodownVerify && (
              <button
                type="button"
                disabled={isPending || !allProductsVerified}
                onClick={handleGodownSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isPending ? "Submitting..." : "Verify Products & Go to Vehicle Return"}
              </button>
            )}

            {canConfirm && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {isPending ? "Confirming..." : "Confirm & Submit Closing"}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

