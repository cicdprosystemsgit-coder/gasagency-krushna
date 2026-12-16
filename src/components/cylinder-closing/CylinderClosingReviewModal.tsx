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
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Loaded</span>
            <span className="text-base font-mono font-bold text-slate-900 dark:text-white tabular-nums">{totals.totalLoaded}</span>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Delivered</span>
            <span className="text-base font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">{totals.totalDelivered}</span>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Pending</span>
            <span className="text-base font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">{totals.totalPending}</span>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Filled Ret</span>
            <span className="text-base font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{totals.totalFilledReturned}</span>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Empty Ret</span>
            <span className="text-base font-mono font-bold text-violet-600 dark:text-violet-400 tabular-nums">{totals.totalEmptyReturned}</span>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Status</span>
            <div className="mt-0.5">
              <CylinderClosingStatusBadge status={closing.status} />
            </div>
          </div>
        </div>

        {(totals.filledVariance !== 0 || totals.emptyVariance !== 0 || totals.totalDamaged > 0) && (
          <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-semibold">Reconciliation Variance / Special Flow Detected</p>
              <p className="text-[11px] font-mono text-amber-800 dark:text-amber-300/90 tabular-nums">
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
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="font-semibold text-slate-900 dark:text-white text-xs">
              Product-by-Product Cylinder Return Breakdown
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {closing.syncedToTripLogs ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <CheckCircle2 className="w-3 h-3" /> Synced with Vehicle Return Form
              </span>
            ) : closing.status === "VERIFIED_BY_GODOWN" ? (
              <button
                type="button"
                onClick={() => redirectToReturnEntryForm(closing)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition cursor-pointer"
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
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer ${
                  editMode
                    ? "bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700"
                    : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60"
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
            <div className="p-3 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg md:col-span-2">
              <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 mb-0.5">
                Delivery Boy Remarks
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-200">{closing.deliveryBoyNotes}</p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Godown Keeper Verification Remarks
            </label>
            <textarea
              rows={2}
              disabled={!canGodownVerify && !(editMode && isGodownKeeper)}
              value={godownNotes}
              onChange={(e) => setGodownNotes(e.target.value)}
              placeholder="Physical inspection notes, seal check, swapped cylinders..."
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Admin / Manager Confirmation Notes
            </label>
            <textarea
              rows={2}
              disabled={!isAdminOrManager || (!canConfirm && !editMode)}
              value={adminManagerNotes}
              onChange={(e) => setAdminManagerNotes(e.target.value)}
              placeholder="Shortage approval, stock adjustment notes..."
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-500"
            />
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            {needsReturnEntry && (
              <button
                type="button"
                onClick={() => redirectToReturnEntryForm(closing)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                Open Vehicle Return Entry Form
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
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
              className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Close
            </button>

            {editMode && !canGodownVerify && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveEdits}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 cursor-pointer"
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

