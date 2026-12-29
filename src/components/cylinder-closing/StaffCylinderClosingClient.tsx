"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { ExportActions } from "@/components/ui/ExportActions";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { formatDate } from "@/lib/utils";
import {
  CheckCircle2,
  ClipboardCheck,
  Edit2,
  Eye,
  PackageCheck,
  ShieldCheck,
  Truck,
  AlertCircle,
  Clock,
  RefreshCw,
} from "lucide-react";
import {
  computeClosingAggregates,
  type AwaitingDeliveryBoyDTO,
  type CylinderClosingDTO,
  type CylinderClosingItemDTO,
  type ReturnHandoffPayload,
} from "@/lib/cylinder-closing-helpers";
import { createStaffCylinderClosing } from "@/app/actions/cylinder-closing";
import {
  exportCylinderClosingsRegisterExcel,
  exportCylinderClosingsRegisterPDF,
} from "@/lib/exports/cylinder-closing-export";
import { CylinderClosingStatusBadge } from "./CylinderClosingStatusBadge";
import { CylinderClosingReviewModal } from "./CylinderClosingReviewModal";
import { CylinderClosingItemsTable } from "./CylinderClosingItemsTable";

interface ProductOption {
  id: string;
  name: string;
  isCylinder?: boolean;
}

interface StaffCylinderClosingClientProps {
  role: "GODOWN_KEEPER" | "MANAGER" | "ADMIN";
  selectedDate: string;
  initialClosings: CylinderClosingDTO[];
  initialAwaiting: AwaitingDeliveryBoyDTO[];
  products: ProductOption[];
}

export function StaffCylinderClosingClient({
  role,
  selectedDate,
  initialClosings,
  initialAwaiting,
  products,
}: StaffCylinderClosingClientProps) {
  const router = useRouter();
  const [closings, setClosings] = useState<CylinderClosingDTO[]>(initialClosings);
  const [awaiting, setAwaiting] = useState<AwaitingDeliveryBoyDTO[]>(initialAwaiting);
  const [syncedClosingsProp, setSyncedClosingsProp] = useState(initialClosings);
  const [syncedAwaitingProp, setSyncedAwaitingProp] = useState(initialAwaiting);

  if (syncedClosingsProp !== initialClosings) {
    setSyncedClosingsProp(initialClosings);
    setClosings(initialClosings);
  }
  if (syncedAwaitingProp !== initialAwaiting) {
    setSyncedAwaitingProp(initialAwaiting);
    setAwaiting(initialAwaiting);
  }

  const roleBase =
    role === "ADMIN" ? "/admin" : role === "MANAGER" ? "/manager" : "/godown-keeper";
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [activeClosing, setActiveClosing] = useState<{
    closing: CylinderClosingDTO;
    editMode: boolean;
  } | null>(null);

  // For logging a return directly for an awaiting boy
  const [awaitingModal, setAwaitingModal] = useState<{
    boy: AwaitingDeliveryBoyDTO;
    items: CylinderClosingItemDTO[];
    notes: string;
  } | null>(null);
  const [awaitingError, setAwaitingError] = useState("");
  const [isPending, startTransition] = useTransition();

  const filteredClosings = useMemo(() => {
    if (statusFilter === "ALL") return closings;
    return closings.filter((c) => c.status === statusFilter);
  }, [closings, statusFilter]);

  const counts = useMemo(() => {
    let submitted = 0;
    let verified = 0;
    let confirmed = 0;
    for (const c of closings) {
      if (c.status === "SUBMITTED_TO_GODOWN") submitted++;
      else if (c.status === "VERIFIED_BY_GODOWN") verified++;
      else if (c.status === "CONFIRMED") confirmed++;
    }
    return { submitted, verified, confirmed };
  }, [closings]);

  const handleClosingUpdated = (updated: CylinderClosingDTO) => {
    setClosings((prev) => {
      const idx = prev.findIndex((c) => c.id === updated.id);
      if (idx >= 0) {
        return prev.map((c) => (c.id === updated.id ? updated : c));
      }
      return [updated, ...prev];
    });
    setActiveClosing(null);
    router.refresh();
  };

  const handleOpenAwaitingModal = (boy: AwaitingDeliveryBoyDTO) => {
    setAwaitingError("");
    setAwaitingModal({
      boy,
      items: boy.items.map((it) => ({ ...it, isVerifiedByGodown: true })),
      notes: "",
    });
  };

  const handleSaveAwaiting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!awaitingModal) return;
    setAwaitingError("");
    startTransition(async () => {
      const res = await createStaffCylinderClosing({
        deliveryBoyId: awaitingModal.boy.deliveryBoyId,
        date: selectedDate,
        tripNumber: awaitingModal.boy.tripNumber || 1,
        tripLogId: awaitingModal.boy.tripLogId ?? null,
        vehicleId: awaitingModal.boy.vehicleId,
        tripLogIds: awaitingModal.boy.tripLogIds,
        notes: awaitingModal.notes,
        items: awaitingModal.items,
      });
      if (res.error) {
        setAwaitingError(res.error);
      } else if (res.closing) {
        const createdClosing = res.closing;
        setClosings((prev) => [createdClosing, ...prev]);
        setAwaiting((prev) =>
          prev.filter(
            (b) =>
              !(
                b.deliveryBoyId === awaitingModal.boy.deliveryBoyId &&
                (b.tripNumber || 1) === (awaitingModal.boy.tripNumber || 1)
              )
          )
        );
        setAwaitingModal(null);

        const handoff: ReturnHandoffPayload = {
          closingId: createdClosing.id,
          dateKey: createdClosing.dateKey,
          deliveryBoyId: createdClosing.deliveryBoyId,
          deliveryBoyName: createdClosing.deliveryBoy.name,
          vehicleId: createdClosing.vehicleId,
          tripNumber: createdClosing.tripNumber || 1,
          tripLogId: createdClosing.tripLogId ?? null,
          tripLogIds: createdClosing.tripLogIds || [],
          godownNotes: createdClosing.godownNotes,
          items: createdClosing.items.map((it) => ({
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
          // Ignore storage restrictions; URL returnClosingId resolves from DB
        }
        router.push(
          `${roleBase}/godown?tab=fleet&date=${encodeURIComponent(
            createdClosing.dateKey
          )}&returnClosingId=${encodeURIComponent(createdClosing.id)}`
        );
      }
    });
  };

  const getPrimaryActionLabel = (c: CylinderClosingDTO) => {
    if (role === "GODOWN_KEEPER") {
      return c.status === "SUBMITTED_TO_GODOWN" ? "Verify Products" : "View";
    }
    return c.status === "VERIFIED_BY_GODOWN" || c.status === "SUBMITTED_TO_GODOWN"
      ? "Review & Confirm"
      : "View";
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Top Toolbar */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Date Picker */}
          <DateNavigationHeader
            selectedDate={selectedDate}
            onChange={(nextDate) => {
              window.location.href = `?date=${nextDate}`;
            }}
          />

          {/* Status Filter Tabs */}
          <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            {[
              { id: "ALL", label: `All (${closings.length})` },
              { id: "SUBMITTED_TO_GODOWN", label: `Pending Godown (${counts.submitted})` },
              { id: "VERIFIED_BY_GODOWN", label: `Awaiting Confirm (${counts.verified})` },
              { id: "CONFIRMED", label: `Confirmed (${counts.confirmed})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
            title="Sync latest database records"
          >
            <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Sync records
          </button>
          <ExportActions
            onExportPDF={() => exportCylinderClosingsRegisterPDF(filteredClosings)}
            onExportExcel={() => exportCylinderClosingsRegisterExcel(filteredClosings)}
            disabled={filteredClosings.length === 0}
            size="sm"
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <ErpMiniStatTile
          label="Awaiting Godown Verify"
          value={counts.submitted}
          subtext="Submitted by delivery boys"
          icon={<PackageCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Awaiting Confirm"
          value={counts.verified}
          subtext="Verified by godown keeper"
          icon={<ClipboardCheck className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
          accentColor="#7C3AED"
        />
        <ErpMiniStatTile
          label="Confirmed Closings"
          value={counts.confirmed}
          subtext="Synced to vehicle & stock logs"
          icon={<ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label={`Not Submitted (${formatDate(selectedDate)})`}
          value={awaiting.length}
          subtext="Active loads & deliveries"
          icon={<Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor="#D97706"
        />
      </div>

      {/* Awaiting Submission Delivery Boys */}
      {awaiting.length > 0 && (
        <div
          className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3"
          style={{ borderTopColor: "#D97706", borderTopWidth: "2px" }}
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                Delivery personnel awaiting return submission ({awaiting.length})
              </h3>
            </div>
            <span className="text-xs text-amber-800 dark:text-amber-300/90">
              {formatDate(selectedDate)} · Staff can log godown return verification directly
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {awaiting.map((boy) => (
              <div
                key={`${boy.deliveryBoyId}-${boy.tripNumber || 1}`}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {boy.deliveryBoyName}
                    </p>
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-mono font-semibold tabular-nums">
                      Trip #{boy.tripNumber || 1}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                    {boy.vehicleLabel || "No vehicle assigned"}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 font-mono tabular-nums">
                    Loaded: <b>{boy.totalLoaded}</b> · Delivered:{" "}
                    <b className="text-blue-600 dark:text-blue-400">{boy.totalDelivered}</b> · Pending:{" "}
                    <b className="text-amber-600 dark:text-amber-400">{boy.totalPending}</b>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenAwaitingModal(boy)}
                  className="shrink-0 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Log Return
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Closings Table / Cards */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cylinder Closing Records
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {role === "GODOWN_KEEPER"
                ? "Verify returned filled, empty & damaged cylinders product-by-product before forwarding."
                : "Review Godown Keeper verifications, resolve discrepancies, and confirm final closings."}
            </p>
          </div>
          <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredClosings.length} records
          </span>
        </div>

        {/* Mobile Cards */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filteredClosings.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No cylinder closing records match this filter.
            </div>
          ) : (
            filteredClosings.map((c) => (
              <div key={`mob-cc-row-${c.id}`} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {c.deliveryBoy.name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {formatDate(c.date)}
                      {c.vehicle ? ` · ${c.vehicle.vehicleNo}` : ""}
                    </p>
                  </div>
                  <CylinderClosingStatusBadge status={c.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-slate-900/70 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-mono tabular-nums">
                  <div>
                    <span className="font-sans text-slate-500 dark:text-slate-400 block">Loaded</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{c.totalLoaded}</span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 dark:text-slate-400 block">Delivered</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">{c.totalDelivered}</span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 dark:text-slate-400 block">Pending</span>
                    <span className="font-semibold text-amber-600 dark:text-amber-400">{c.totalPending}</span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 dark:text-slate-400 block">Filled Ret</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">{c.totalFilledReturned}</span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 dark:text-slate-400 block">Empty Ret</span>
                    <span className="font-semibold text-violet-600 dark:text-violet-400">{c.totalEmptyReturned}</span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 dark:text-slate-400 block">Variance</span>
                    <span
                      className={
                        c.filledVariance === 0
                          ? "font-semibold text-emerald-600 dark:text-emerald-400"
                          : "font-semibold text-rose-600 dark:text-rose-400"
                      }
                    >
                      F:{c.filledVariance}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  {((role === "GODOWN_KEEPER" && c.status !== "CONFIRMED") ||
                    role === "ADMIN" ||
                    role === "MANAGER") && (
                    <button
                      type="button"
                      onClick={() => setActiveClosing({ closing: c, editMode: true })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-medium text-xs cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" /> Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveClosing({ closing: c, editMode: false })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> {getPrimaryActionLabel(c)}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                <th className="px-4 py-2.5">Date & Vehicle</th>
                <th className="px-4 py-2.5">Delivery Boy</th>
                <th className="px-3 py-2.5 text-center">Loaded</th>
                <th className="px-3 py-2.5 text-center">Delivered</th>
                <th className="px-3 py-2.5 text-center">Pending</th>
                <th className="px-3 py-2.5 text-center">Filled Ret</th>
                <th className="px-3 py-2.5 text-center">Empty Ret</th>
                <th className="px-3 py-2.5 text-center">Variance</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredClosings.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                    No cylinder closing records match this filter.
                  </td>
                </tr>
              ) : (
                filteredClosings.map((c) => {
                  const canEditRow =
                    (role === "GODOWN_KEEPER" && c.status !== "CONFIRMED") ||
                    role === "ADMIN" ||
                    role === "MANAGER";

                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                            {formatDate(c.date)}
                          </p>
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-mono font-semibold tabular-nums">
                            Trip #{c.tripNumber || 1}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {c.vehicle ? `${c.vehicle.vehicleNo} · ${c.vehicle.vehicleName}` : "No vehicle"}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {c.deliveryBoy.name}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {c.totalLoaded}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                        {c.totalDelivered}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        {c.totalPending}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {c.totalFilledReturned}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                        {c.totalEmptyReturned}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-mono tabular-nums text-[11px] font-semibold border ${
                            c.filledVariance === 0
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                              : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                          }`}
                        >
                          F: {c.filledVariance > 0 ? `+${c.filledVariance}` : c.filledVariance}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <CylinderClosingStatusBadge status={c.status} />
                          {c.syncedToTripLogs ? (
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              ✓ Trip Return Synced
                            </span>
                          ) : c.status === "VERIFIED_BY_GODOWN" ? (
                            <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                              ⏳ Return Form Pending
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => setActiveClosing({ closing: c, editMode: true })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-medium text-xs transition cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" /> Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveClosing({ closing: c, editMode: false })}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-semibold text-xs transition cursor-pointer ${
                              (role === "GODOWN_KEEPER" && c.status === "SUBMITTED_TO_GODOWN") ||
                              (role !== "GODOWN_KEEPER" && c.status !== "CONFIRMED")
                                ? "bg-blue-600 hover:bg-blue-700 text-white"
                                : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {getPrimaryActionLabel(c)}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review / Verify / Edit / Confirm Modal */}
      {activeClosing && (
        <CylinderClosingReviewModal
          closing={activeClosing.closing}
          role={role}
          products={products}
          initialEditMode={activeClosing.editMode}
          onClose={() => setActiveClosing(null)}
          onUpdated={handleClosingUpdated}
        />
      )}

      {/* Modal to Log Closing directly for Awaiting Delivery Boy */}
      {awaitingModal && (
        <Modal
          open={true}
          onClose={() => !isPending && setAwaitingModal(null)}
          title={`Log Cylinder Closing — ${awaitingModal.boy.deliveryBoyName}`}
          subtitle={`${formatDate(selectedDate)}${awaitingModal.boy.vehicleLabel ? ` · ${awaitingModal.boy.vehicleLabel}` : ""}`}
          size="xl"
        >
          <form onSubmit={handleSaveAwaiting} className="space-y-4 text-xs">
            <CylinderClosingItemsTable
              items={awaitingModal.items}
              status="VERIFIED_BY_GODOWN"
              mode="GODOWN_VERIFY"
              products={products}
              onChange={(items) => setAwaitingModal({ ...awaitingModal, items })}
            />

            <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {(() => {
                const agg = computeClosingAggregates(awaitingModal.items, "VERIFIED_BY_GODOWN");
                return (
                  <>
                    <span>
                      Loaded: <b>{agg.totalLoaded}</b> · Delivered: <b>{agg.totalDelivered}</b> · Pending:{" "}
                      <b>{agg.totalPending}</b>
                    </span>
                    <span>
                      Filled Ret:{" "}
                      <b className="text-emerald-600 dark:text-emerald-400">{agg.totalFilledReturned}</b> · Empty Ret:{" "}
                      <b className="text-violet-600 dark:text-violet-400">{agg.totalEmptyReturned}</b>
                    </span>
                  </>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Godown Verification Notes
              </label>
              <textarea
                rows={2}
                value={awaitingModal.notes}
                onChange={(e) => setAwaitingModal({ ...awaitingModal, notes: e.target.value })}
                placeholder="Notes on returned cylinders, missing/damaged items..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {awaitingError && (
              <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {awaitingError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setAwaitingModal(null)}
                className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isPending ? "Saving..." : "Verify & Go to Vehicle Return Form"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

