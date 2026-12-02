"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { formatDate } from "@/lib/utils";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Package,
  RefreshCw,
  Send,
  ShieldCheck,
  Truck,
} from "lucide-react";
import {
  computeClosingAggregates,
  type CylinderClosingDTO,
  type CylinderClosingItemDTO,
} from "@/lib/cylinder-closing-helpers";
import { submitDeliveryBoyCylinderClosing } from "@/app/actions/cylinder-closing";
import { CylinderClosingStepper } from "@/components/cylinder-closing/CylinderClosingStepper";
import { CylinderClosingItemsTable } from "@/components/cylinder-closing/CylinderClosingItemsTable";
import { CylinderClosingStatusBadge } from "@/components/cylinder-closing/CylinderClosingStatusBadge";

interface DeliverySummaryRow {
  id: string;
  customerName: string;
  customerCode: string | null;
  customerType: string;
  productId: string;
  productName: string;
  deliveredQty: number;
  pendingQty: number;
  returnedQty: number;
  paymentMode: string;
  status: string;
}

interface DeliveryBoyCylinderClosingClientProps {
  selectedDate: string;
  baseline: {
    vehicle: { id: string; vehicleNo: string; vehicleName: string } | null;
    tripLogs: Array<{
      id: string;
      tripStatus: string;
      cylindersLoaded: number;
      departureTime: string | null;
    }>;
    tripLogIds: string[];
    items: CylinderClosingItemDTO[];
    deliveriesSummary: DeliverySummaryRow[];
  };
  existingClosing: CylinderClosingDTO | null;
  pastClosings: CylinderClosingDTO[];
  products: Array<{ id: string; name: string; isCylinder?: boolean }>;
}

export function DeliveryBoyCylinderClosingClient({
  selectedDate,
  baseline,
  existingClosing,
  pastClosings,
  products,
}: DeliveryBoyCylinderClosingClientProps) {
  const router = useRouter();
  const initialItems = existingClosing?.items?.length
    ? existingClosing.items.map((it) => ({ ...it }))
    : baseline.items.map((it) => ({ ...it }));

  const [items, setItems] = useState<CylinderClosingItemDTO[]>(initialItems);
  const [notes, setNotes] = useState(existingClosing?.deliveryBoyNotes || "");
  const [showDeliveriesList, setShowDeliveriesList] = useState(false);
  const [detailClosing, setDetailClosing] = useState<CylinderClosingDTO | null>(null);

  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const currentStatus = existingClosing?.status || "PENDING";
  const isLocked =
    currentStatus === "VERIFIED_BY_GODOWN" || currentStatus === "CONFIRMED";

  const totals = useMemo(
    () =>
      computeClosingAggregates(
        items,
        isLocked ? currentStatus : "SUBMITTED_TO_GODOWN"
      ),
    [items, currentStatus, isLocked]
  );

  const changeDateBy = (days: number) => {
    const cur = new Date(selectedDate);
    cur.setDate(cur.getDate() + days);
    window.location.href = `?date=${cur.toISOString().slice(0, 10)}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (items.length === 0) {
      setErrorMsg("No cylinder rows to submit for this date.");
      return;
    }

    startTransition(async () => {
      const res = await submitDeliveryBoyCylinderClosing({
        date: selectedDate,
        vehicleId: existingClosing?.vehicleId || baseline.vehicle?.id || null,
        tripLogIds:
          existingClosing?.tripLogIds?.length
            ? existingClosing.tripLogIds
            : baseline.tripLogIds,
        deliveryBoyNotes: notes,
        items,
      });

      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(
          "Cylinder closing submitted to Godown Keeper! Godown Keeper will verify each product and forward to Admin/Manager for confirmation."
        );
        setTimeout(() => {
          window.location.reload();
        }, 1200);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Workflow Bar + Date Selector */}
      <div className="bg-white p-5 rounded-2xl border border-zinc-200/90 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-600" />
              Cylinder Closing Workflow
            </h2>
            <p className="text-xs text-zinc-500">
              Submit cylinder returns before entering godown: Delivery Boy → Godown Keeper Product Verification → Admin / Manager Confirmation
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-700 transition cursor-pointer"
              title="Refresh live records from database"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
              Refresh Live
            </button>
            <div className="flex items-center gap-2 bg-zinc-50 border border-zinc-200 rounded-xl p-1 shadow-2xs">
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
          </div>
        </div>

        <CylinderClosingStepper
          status={currentStatus}
          submittedAt={existingClosing?.submittedAt}
          godownVerifiedAt={existingClosing?.godownVerifiedAt}
          godownKeeperName={existingClosing?.godownKeeper?.name}
          confirmedAt={existingClosing?.confirmedAt}
          confirmedByName={existingClosing?.confirmedBy?.name}
          confirmedByRole={existingClosing?.confirmedByRole}
        />
      </div>

      {/* Main Submission Card */}
      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-xs overflow-hidden">
        <div className="p-5 bg-zinc-50/70 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Vehicle & Cylinder Return Sheet — {formatDate(selectedDate)}
              </h3>
              <p className="text-xs text-zinc-500">
                {baseline.vehicle
                  ? `${baseline.vehicle.vehicleNo} (${baseline.vehicle.vehicleName}) · ${baseline.tripLogs.length} dispatch trip(s)`
                  : "No assigned vehicle found — using delivery records"}
              </p>
            </div>
          </div>

          <CylinderClosingStatusBadge status={currentStatus} />
        </div>

        {errorMsg && (
          <div className="m-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="m-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {successMsg}
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="p-5 grid grid-cols-2 md:grid-cols-5 gap-3 border-b border-zinc-100">
          <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200">
            <p className="text-[10px] font-bold text-zinc-500 uppercase">Loaded in Vehicle</p>
            <p className="text-xl font-black text-zinc-900 mt-0.5">{totals.totalLoaded}</p>
            <p className="text-[10px] text-zinc-400">From godown dispatch</p>
          </div>
          <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100">
            <p className="text-[10px] font-bold text-blue-700 uppercase">Delivered</p>
            <p className="text-xl font-black text-blue-900 mt-0.5">{totals.totalDelivered}</p>
            <p className="text-[10px] text-blue-600">From customer records</p>
          </div>
          <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-100">
            <p className="text-[10px] font-bold text-amber-700 uppercase">Pending Orders</p>
            <p className="text-xl font-black text-amber-900 mt-0.5">{totals.totalPending}</p>
            <p className="text-[10px] text-amber-600">Not delivered / cancelled</p>
          </div>
          <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-100">
            <p className="text-[10px] font-bold text-emerald-700 uppercase">Filled Return</p>
            <p className="text-xl font-black text-emerald-900 mt-0.5">{totals.totalFilledReturned}</p>
            <p className="text-[10px] text-emerald-600">Full cylinders returning</p>
          </div>
          <div className="p-3 bg-purple-50/60 rounded-xl border border-purple-100 col-span-2 md:col-span-1">
            <p className="text-[10px] font-bold text-purple-700 uppercase">Empty Return</p>
            <p className="text-xl font-black text-purple-900 mt-0.5">{totals.totalEmptyReturned}</p>
            <p className="text-[10px] text-purple-600">Empty shells returning</p>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {(totals.filledVariance !== 0 || totals.emptyVariance !== 0) && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Count Difference Detected</p>
                <p className="text-[11px] text-amber-800">
                  Filled Variance: <b>{totals.filledVariance > 0 ? `+${totals.filledVariance}` : totals.filledVariance}</b>
                  {" · "}
                  Empty Delta vs Deliveries: <b>{totals.emptyVariance > 0 ? `+${totals.emptyVariance}` : totals.emptyVariance}</b>.
                  Select the appropriate Flow / Reason (e.g. Damaged, Swapped, Extra Empty, Missing) and add remarks below.
                </p>
              </div>
            </div>
          )}

          <CylinderClosingItemsTable
            items={items}
            status={currentStatus}
            mode={isLocked ? "READONLY" : "DELIVERY_BOY"}
            products={products}
            onChange={setItems}
          />

          {/* Auto-fetched Deliveries & Pending Customer List (Collapsible) */}
          {baseline.deliveriesSummary.length > 0 && (
            <div className="rounded-xl border border-zinc-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDeliveriesList((v) => !v)}
                className="w-full px-4 py-2.5 bg-zinc-50 flex items-center justify-between text-xs font-bold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
              >
                <span>
                  Today&apos;s Customer Delivery & Pending Records ({baseline.deliveriesSummary.length})
                </span>
                {showDeliveriesList ? (
                  <ChevronUp className="w-4 h-4 text-zinc-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-500" />
                )}
              </button>

              {showDeliveriesList && (
                <div className="overflow-x-auto max-h-60 overflow-y-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead>
                      <tr className="bg-zinc-50 border-y border-zinc-100 text-zinc-500 uppercase font-bold">
                        <th className="px-3.5 py-2">Customer</th>
                        <th className="px-3.5 py-2">Product</th>
                        <th className="px-3 py-2 text-center">Delivered</th>
                        <th className="px-3 py-2 text-center">Empty</th>
                        <th className="px-3 py-2 text-center">Pending</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {baseline.deliveriesSummary.map((d) => (
                        <tr key={d.id}>
                          <td className="px-3.5 py-2 font-semibold text-zinc-800">
                            {d.customerName}
                            {d.customerCode && (
                              <span className="ml-1 text-[10px] text-zinc-400">#{d.customerCode}</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2 text-zinc-600">{d.productName}</td>
                          <td className="px-3.5 py-2 text-center font-bold text-blue-700">{d.deliveredQty}</td>
                          <td className="px-3.5 py-2 text-center font-bold text-purple-700">{d.returnedQty}</td>
                          <td className="px-3.5 py-2 text-center font-bold text-amber-700">{d.pendingQty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
              Notes / Special Flow Explanation for Godown Keeper
            </label>
            <textarea
              disabled={isLocked || isPending}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="e.g. 8 unsold cylinders returning because 3 customers unavailable, 1 leaking regulator cylinder swapped..."
              className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs text-zinc-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-zinc-100"
            />
          </div>

          {existingClosing?.godownNotes && (
            <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900">
              <span className="font-bold block">Godown Keeper Notes:</span>
              <p className="mt-0.5 text-purple-800">{existingClosing.godownNotes}</p>
            </div>
          )}

          {existingClosing?.adminManagerNotes && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <span className="font-bold block">Admin / Manager Notes:</span>
              <p className="mt-0.5 text-emerald-800">{existingClosing.adminManagerNotes}</p>
            </div>
          )}

          {/* Action Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-zinc-100">
            <div className="text-xs text-zinc-500">
              {isLocked ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-purple-700">
                  <ShieldCheck className="w-4 h-4" />
                  This cylinder closing has been verified by Godown Keeper and is locked.
                </span>
              ) : currentStatus === "SUBMITTED_TO_GODOWN" ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-blue-700">
                  <Clock className="w-4 h-4" />
                  Submitted to Godown Keeper. You can update this form until Godown Keeper verifies it.
                </span>
              ) : (
                <span>Verify loaded, delivered, pending, filled return & empty return counts before entering godown.</span>
              )}
            </div>

            {!isLocked && (
              <button
                type="submit"
                disabled={isPending || items.length === 0}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {isPending
                  ? "Submitting..."
                  : currentStatus === "SUBMITTED_TO_GODOWN"
                  ? "Update Cylinder Closing"
                  : "Submit Cylinder Closing to Godown"}
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Past History */}
      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-zinc-100">
          <h3 className="text-sm font-bold text-zinc-900">Your Past Cylinder Closing Records</h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            History of submitted vehicle cylinder reconciliations and godown verifications.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-100 text-zinc-500 font-bold uppercase text-[10px]">
                <th className="px-4 py-3">Date</th>
                <th className="px-3 py-3 text-center">Loaded</th>
                <th className="px-3 py-3 text-center">Delivered</th>
                <th className="px-3 py-3 text-center">Pending</th>
                <th className="px-3 py-3 text-center">Filled Ret</th>
                <th className="px-3 py-3 text-center">Empty Ret</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {pastClosings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-zinc-400">
                    <ClipboardCheck className="w-7 h-7 mx-auto mb-1.5 text-zinc-300" />
                    No past cylinder closing records found.
                  </td>
                </tr>
              ) : (
                pastClosings.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-3 font-bold text-zinc-800">{formatDate(c.date)}</td>
                    <td className="px-3 py-3 text-center font-semibold">{c.totalLoaded}</td>
                    <td className="px-3 py-3 text-center font-bold text-blue-700">{c.totalDelivered}</td>
                    <td className="px-3 py-3 text-center font-bold text-amber-700">{c.totalPending}</td>
                    <td className="px-3 py-3 text-center font-bold text-emerald-700">{c.totalFilledReturned}</td>
                    <td className="px-3 py-3 text-center font-bold text-purple-700">{c.totalEmptyReturned}</td>
                    <td className="px-4 py-3">
                      <CylinderClosingStatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDetailClosing(c)}
                        className="text-xs text-blue-700 hover:text-blue-800 font-bold bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition cursor-pointer"
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {detailClosing && (
        <Modal
          open={true}
          onClose={() => setDetailClosing(null)}
          title={`Cylinder Closing — ${formatDate(detailClosing.date)}`}
          size="xl"
        >
          <div className="space-y-4">
            <CylinderClosingStepper
              status={detailClosing.status}
              submittedAt={detailClosing.submittedAt}
              godownVerifiedAt={detailClosing.godownVerifiedAt}
              godownKeeperName={detailClosing.godownKeeper?.name}
              confirmedAt={detailClosing.confirmedAt}
              confirmedByName={detailClosing.confirmedBy?.name}
              confirmedByRole={detailClosing.confirmedByRole}
            />
            <CylinderClosingItemsTable
              items={detailClosing.items}
              status={detailClosing.status}
              mode="READONLY"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}

