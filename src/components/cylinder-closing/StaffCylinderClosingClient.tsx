"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ExportActions } from "@/components/ui/ExportActions";
import { formatDate } from "@/lib/utils";
import {
  ChevronLeft,
  ChevronRight,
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

  useEffect(() => {
    setClosings(initialClosings);
  }, [initialClosings]);

  useEffect(() => {
    setAwaiting(initialAwaiting);
  }, [initialAwaiting]);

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

  const changeDateBy = (days: number) => {
    const cur = new Date(selectedDate);
    cur.setDate(cur.getDate() + days);
    window.location.href = `?date=${cur.toISOString().slice(0, 10)}`;
  };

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
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-zinc-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Date Picker */}
          <div className="flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 rounded-xl p-1">
            <button
              type="button"
              onClick={() => changeDateBy(-1)}
              className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200 rounded-lg transition cursor-pointer"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) window.location.href = `?date=${e.target.value}`;
              }}
              className="bg-transparent border-none text-xs font-bold text-zinc-800 px-2 py-0.5 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => changeDateBy(1)}
              className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200 rounded-lg transition cursor-pointer"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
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
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-700 transition cursor-pointer"
            title="Sync latest database records"
          >
            <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
            Refresh Live
          </button>
          <ExportActions
            onExportPDF={() => exportCylinderClosingsRegisterPDF(filteredClosings)}
            onExportExcel={() => exportCylinderClosingsRegisterExcel(filteredClosings)}
            disabled={filteredClosings.length === 0}
            size="sm"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-blue-700">Awaiting Godown Verify</span>
            <PackageCheck className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-zinc-900 mt-1">{counts.submitted}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Submitted by delivery boys</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-purple-700">Awaiting Confirm</span>
            <ClipboardCheck className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-zinc-900 mt-1">{counts.verified}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Verified by Godown Keeper</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-emerald-700">Confirmed Closings</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-zinc-900 mt-1">{counts.confirmed}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Synced to vehicle & stock logs</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-amber-700">Not Yet Submitted ({formatDate(selectedDate)})</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-zinc-900 mt-1">{awaiting.length}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Active loads/deliveries today</p>
        </div>
      </div>

      {/* Awaiting Submission Delivery Boys */}
      {awaiting.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-amber-700" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                Delivery Boys Not Yet Submitted for {formatDate(selectedDate)} ({awaiting.length})
              </h3>
            </div>
            <span className="text-[11px] text-amber-800">
              Delivery boys normally submit before returning, or staff can log verification directly.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {awaiting.map((boy) => (
              <div
                key={`${boy.deliveryBoyId}-${boy.tripNumber || 1}`}
                className="bg-white p-3.5 rounded-xl border border-amber-200/80 flex items-center justify-between gap-3 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-bold text-zinc-900 truncate">{boy.deliveryBoyName}</p>
                    <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                      Trip #{boy.tripNumber || 1}
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-500 font-mono truncate">
                    {boy.vehicleLabel || "No vehicle assigned"}
                  </p>
                  <p className="text-[11px] text-zinc-600 mt-1">
                    Loaded: <b>{boy.totalLoaded}</b> · Delivered: <b className="text-blue-700">{boy.totalDelivered}</b> · Pending: <b className="text-amber-700">{boy.totalPending}</b>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenAwaitingModal(boy)}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition cursor-pointer"
                >
                  Log Return
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Closings Table / Cards */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-zinc-100 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900">Cylinder Closing Records</h3>
            <p className="text-xs text-zinc-400">
              {role === "GODOWN_KEEPER"
                ? "Verify returned filled, empty & damaged cylinders product-by-product before forwarding to Admin/Manager."
                : "Review Godown Keeper verifications, edit discrepancies if needed, and confirm final cylinder closings."}
            </p>
          </div>
          <span className="text-xs font-semibold text-zinc-500">{filteredClosings.length} records</span>
        </div>

        {/* Mobile Cards */}
        <div className="block md:hidden divide-y divide-zinc-100">
          {filteredClosings.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              No cylinder closing records match this filter.
            </div>
          ) : (
            filteredClosings.map((c) => (
              <div key={`mob-cc-row-${c.id}`} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-zinc-900">{c.deliveryBoy.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      {formatDate(c.date)}
                      {c.vehicle ? ` · ${c.vehicle.vehicleNo}` : ""}
                    </p>
                  </div>
                  <CylinderClosingStatusBadge status={c.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 bg-zinc-50 p-2.5 rounded-xl border border-zinc-100 text-[11px]">
                  <div>
                    <span className="text-zinc-400 block">Loaded</span>
                    <span className="font-bold text-zinc-800">{c.totalLoaded}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">Delivered</span>
                    <span className="font-bold text-blue-700">{c.totalDelivered}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">Pending</span>
                    <span className="font-bold text-amber-700">{c.totalPending}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">Filled Ret</span>
                    <span className="font-bold text-emerald-700">{c.totalFilledReturned}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">Empty Ret</span>
                    <span className="font-bold text-purple-700">{c.totalEmptyReturned}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">Variance</span>
                    <span className={c.filledVariance === 0 ? "font-bold text-emerald-700" : "font-bold text-rose-700"}>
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
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-bold text-[11px] cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" /> Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveClosing({ closing: c, editMode: false })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold text-[11px] cursor-pointer"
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
              <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px]">
                <th className="px-4 py-3">Date & Vehicle</th>
                <th className="px-4 py-3">Delivery Boy</th>
                <th className="px-3 py-3 text-center">Loaded</th>
                <th className="px-3 py-3 text-center">Delivered</th>
                <th className="px-3 py-3 text-center">Pending</th>
                <th className="px-3 py-3 text-center">Filled Ret</th>
                <th className="px-3 py-3 text-center">Empty Ret</th>
                <th className="px-3 py-3 text-center">Variance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filteredClosings.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-zinc-400">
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
                    <tr key={c.id} className="hover:bg-zinc-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-bold text-zinc-900">{formatDate(c.date)}</p>
                          <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                            Trip #{c.tripNumber || 1}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 font-mono">
                          {c.vehicle ? `${c.vehicle.vehicleNo} · ${c.vehicle.vehicleName}` : "No vehicle"}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-zinc-800">
                        {c.deliveryBoy.name}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-zinc-800">
                        {c.totalLoaded}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-blue-700">
                        {c.totalDelivered}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-amber-700">
                        {c.totalPending}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-emerald-700">
                        {c.totalFilledReturned}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-purple-700">
                        {c.totalEmptyReturned}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            c.filledVariance === 0
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          F: {c.filledVariance > 0 ? `+${c.filledVariance}` : c.filledVariance}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <CylinderClosingStatusBadge status={c.status} />
                          {c.syncedToTripLogs ? (
                            <span className="text-[10px] font-semibold text-emerald-700">
                              ✓ Trip Return Synced
                            </span>
                          ) : c.status === "VERIFIED_BY_GODOWN" ? (
                            <span className="text-[10px] font-semibold text-blue-700">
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-bold text-[11px] transition cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" /> Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveClosing({ closing: c, editMode: false })}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
                              (role === "GODOWN_KEEPER" && c.status === "SUBMITTED_TO_GODOWN") ||
                              (role !== "GODOWN_KEEPER" && c.status !== "CONFIRMED")
                                ? "bg-blue-600 hover:bg-blue-700 text-white"
                                : "bg-blue-50 hover:bg-blue-100 text-blue-700"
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

            <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 flex flex-wrap items-center justify-between gap-2">
              {(() => {
                const agg = computeClosingAggregates(awaitingModal.items, "VERIFIED_BY_GODOWN");
                return (
                  <>
                    <span>Loaded: <b>{agg.totalLoaded}</b> · Delivered: <b>{agg.totalDelivered}</b> · Pending: <b>{agg.totalPending}</b></span>
                    <span>Filled Ret: <b className="text-emerald-700">{agg.totalFilledReturned}</b> · Empty Ret: <b className="text-purple-700">{agg.totalEmptyReturned}</b></span>
                  </>
                );
              })()}
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                Godown Verification Notes
              </label>
              <textarea
                rows={2}
                value={awaitingModal.notes}
                onChange={(e) => setAwaitingModal({ ...awaitingModal, notes: e.target.value })}
                placeholder="Notes on returned cylinders, missing/damaged items..."
                className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {awaitingError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {awaitingError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setAwaitingModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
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

