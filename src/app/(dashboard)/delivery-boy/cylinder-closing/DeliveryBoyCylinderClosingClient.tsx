"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { formatDate } from "@/lib/utils";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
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

interface TripBaselineItem {
  tripNumber: number;
  tripLogId: string;
  tripStatus: string;
  cylindersLoaded: number;
  cylindersReturned?: number;
  cylindersDelivered?: number;
  departureTime: string | null;
  returnTime?: string | null;
  items: CylinderClosingItemDTO[];
  deliveriesSummary: DeliverySummaryRow[];
}

interface DeliveryBoyCylinderClosingClientProps {
  selectedDate: string;
  baseline: {
    vehicle: { id: string; vehicleNo: string; vehicleName: string } | null;
    tripLogs: Array<{
      id: string;
      tripNumber?: number;
      tripStatus: string;
      cylindersLoaded: number;
      departureTime: string | null;
    }>;
    tripLogIds: string[];
    items: CylinderClosingItemDTO[];
    tripsBaselines?: TripBaselineItem[];
    deliveriesSummary: DeliverySummaryRow[];
  };
  existingClosing: CylinderClosingDTO | null;
  existingClosings?: CylinderClosingDTO[];
  pastClosings: CylinderClosingDTO[];
  products: Array<{ id: string; name: string; isCylinder?: boolean }>;
}

export function DeliveryBoyCylinderClosingClient({
  selectedDate,
  baseline,
  existingClosing,
  existingClosings = [],
  pastClosings,
  products,
}: DeliveryBoyCylinderClosingClientProps) {
  const router = useRouter();
  const closingsForDay = useMemo(
    () =>
      existingClosings.length > 0
        ? existingClosings
        : existingClosing
          ? [existingClosing]
          : [],
    [existingClosings, existingClosing]
  );

  const tripNumbers = useMemo(() => {
    const nums = new Set<number>();
    for (const tb of baseline.tripsBaselines || []) nums.add(tb.tripNumber || 1);
    for (const c of closingsForDay) nums.add(c.tripNumber || 1);
    if (nums.size === 0) nums.add(1);
    return Array.from(nums).sort((a, b) => a - b);
  }, [baseline.tripsBaselines, closingsForDay]);

  const initialTripNo = useMemo(() => {
    const pendingTrip = tripNumbers.find((n) => {
      const c = closingsForDay.find((cl) => (cl.tripNumber || 1) === n);
      return !c || c.status === "PENDING" || c.status === "SUBMITTED_TO_GODOWN";
    });
    return pendingTrip ?? tripNumbers[0] ?? 1;
  }, [tripNumbers, closingsForDay]);

  const [activeTripNumber, setActiveTripNumber] = useState<number>(initialTripNo);

  const activeClosing = useMemo(
    () => closingsForDay.find((c) => (c.tripNumber || 1) === activeTripNumber) || null,
    [closingsForDay, activeTripNumber]
  );
  const activeTripBaseline = useMemo(
    () => (baseline.tripsBaselines || []).find((tb) => tb.tripNumber === activeTripNumber) || null,
    [baseline.tripsBaselines, activeTripNumber]
  );

  const buildItemsForTrip = (tripNo: number) => {
    const c = closingsForDay.find((cl) => (cl.tripNumber || 1) === tripNo);
    if (c?.items?.length) return c.items.map((it) => ({ ...it }));
    const tb = (baseline.tripsBaselines || []).find((t) => t.tripNumber === tripNo);
    if (tb?.items?.length) return tb.items.map((it) => ({ ...it }));
    return baseline.items.map((it) => ({ ...it }));
  };

  const [items, setItems] = useState<CylinderClosingItemDTO[]>(() => buildItemsForTrip(initialTripNo));
  const [notes, setNotes] = useState(
    closingsForDay.find((c) => (c.tripNumber || 1) === initialTripNo)?.deliveryBoyNotes || ""
  );
  const [showDeliveriesList, setShowDeliveriesList] = useState(false);
  const [detailClosing, setDetailClosing] = useState<CylinderClosingDTO | null>(null);

  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const handleSelectTrip = (tripNo: number) => {
    setActiveTripNumber(tripNo);
    setItems(buildItemsForTrip(tripNo));
    const c = closingsForDay.find((cl) => (cl.tripNumber || 1) === tripNo);
    setNotes(c?.deliveryBoyNotes || "");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const currentStatus = activeClosing?.status || "PENDING";
  const isLocked =
    currentStatus === "VERIFIED_BY_GODOWN" || currentStatus === "CONFIRMED";

  const activeDeliveries =
    activeTripBaseline?.deliveriesSummary ?? baseline.deliveriesSummary;

  const totals = useMemo(
    () =>
      computeClosingAggregates(
        items,
        isLocked ? currentStatus : "SUBMITTED_TO_GODOWN"
      ),
    [items, currentStatus, isLocked]
  );

  const dayTotalLoaded = useMemo(
    () =>
      baseline.tripsBaselines && baseline.tripsBaselines.length > 0
        ? baseline.tripsBaselines.reduce((s, tb) => s + tb.cylindersLoaded, 0)
        : baseline.tripLogs.reduce((s, t) => s + t.cylindersLoaded, 0),
    [baseline]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (items.length === 0) {
      setErrorMsg("No cylinder rows to submit for this date.");
      return;
    }

    startTransition(async () => {
      const targetTripLogId =
        activeClosing?.tripLogId || activeTripBaseline?.tripLogId || null;
      const res = await submitDeliveryBoyCylinderClosing({
        date: selectedDate,
        tripNumber: activeTripNumber,
        tripLogId: targetTripLogId,
        vehicleId: activeClosing?.vehicleId || baseline.vehicle?.id || null,
        tripLogIds: targetTripLogId
          ? [targetTripLogId]
          : activeClosing?.tripLogIds?.length
            ? activeClosing.tripLogIds
            : baseline.tripLogIds,
        deliveryBoyNotes: notes,
        items,
      });

      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(
          `Trip #${activeTripNumber} cylinder closing submitted to Godown Keeper! Godown Keeper will verify each product and forward to Admin/Manager for confirmation.`
        );
        setTimeout(() => {
          window.location.reload();
        }, 1200);
      }
    });
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Workflow Bar + Date Selector */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Cylinder Closing Workflow
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Submit cylinder returns before entering godown: Delivery Boy → Godown Keeper Product Verification → Admin / Manager Confirmation
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
              title="Refresh live records from database"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Sync records
            </button>
            <DateNavigationHeader
              selectedDate={selectedDate}
              onChange={(nextDate) => {
                window.location.href = `?date=${nextDate}`;
              }}
            />
          </div>
        </div>

        {/* Multi-Trip Selector Strip */}
        {(tripNumbers.length > 1 || (baseline.tripsBaselines && baseline.tripsBaselines.length > 0)) && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                Select Trip:
              </span>
              {tripNumbers.map((tripNo) => {
                const c = closingsForDay.find((cl) => (cl.tripNumber || 1) === tripNo);
                const tb = (baseline.tripsBaselines || []).find((t) => t.tripNumber === tripNo);
                const isSelected = activeTripNumber === tripNo;
                return (
                  <button
                    key={tripNo}
                    type="button"
                    onClick={() => handleSelectTrip(tripNo)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer ${isSelected
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100"
                        : "bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                  >
                    <span className="font-mono tabular-nums">Trip #{tripNo}</span>
                    {tb && (
                      <span
                        className={`text-[11px] font-mono tabular-nums ${isSelected ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"
                          }`}
                      >
                        ({tb.cylindersLoaded} loaded)
                      </span>
                    )}
                    {c && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${isSelected
                            ? "bg-white/20 dark:bg-slate-900/15"
                            : c.status === "CONFIRMED"
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              : c.status === "VERIFIED_BY_GODOWN"
                                ? "bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300"
                                : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                          }`}
                      >
                        {c.status === "CONFIRMED"
                          ? "Confirmed"
                          : c.status === "VERIFIED_BY_GODOWN"
                            ? "Verified"
                            : "Submitted"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {tripNumbers.length > 1 && (
              <span className="text-[11px] font-mono font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md tabular-nums">
                All Trips Today: <b>{dayTotalLoaded}</b> Loaded ·{" "}
                <b>{baseline.deliveriesSummary.reduce((s, d) => s + d.deliveredQty, 0)}</b> Delivered
              </span>
            )}
          </div>
        )}

        <CylinderClosingStepper
          status={currentStatus}
          submittedAt={activeClosing?.submittedAt}
          godownVerifiedAt={activeClosing?.godownVerifiedAt}
          godownKeeperName={activeClosing?.godownKeeper?.name}
          confirmedAt={activeClosing?.confirmedAt}
          confirmedByName={activeClosing?.confirmedBy?.name}
          confirmedByRole={activeClosing?.confirmedByRole}
        />
      </div>

      {/* Main Submission Card */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3.5 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>Vehicle &amp; Cylinder Return Sheet — {formatDate(selectedDate)}</span>
                <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[11px] font-mono font-semibold tabular-nums">
                  Trip #{activeTripNumber}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {baseline.vehicle
                  ? `${baseline.vehicle.vehicleNo} (${baseline.vehicle.vehicleName}) · ${baseline.tripLogs.length} dispatch trip(s) today`
                  : "No assigned vehicle found — using delivery records"}
              </p>
            </div>
          </div>

          <CylinderClosingStatusBadge status={currentStatus} />
        </div>

        {errorMsg && (
          <div className="m-4 p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-md text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="m-4 p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-md text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {successMsg}
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="p-4 grid grid-cols-2 md:grid-cols-5 gap-3 border-b border-slate-200 dark:border-slate-800">
          <div
            className="p-3 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#64748B", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Loaded in Vehicle</p>
            <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {totals.totalLoaded}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">From godown dispatch</p>
          </div>
          <div
            className="p-3 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#2563EB", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Delivered</p>
            <p className="text-xl font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
              {totals.totalDelivered}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">From customer records</p>
          </div>
          <div
            className="p-3 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#D97706", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Pending Orders</p>
            <p className="text-xl font-mono font-bold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
              {totals.totalPending}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Not delivered / cancelled</p>
          </div>
          <div
            className="p-3 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800"
            style={{ borderTopColor: "#10B981", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Filled Return</p>
            <p className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
              {totals.totalFilledReturned}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Full cylinders returning</p>
          </div>
          <div
            className="p-3 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-800 col-span-2 md:col-span-1"
            style={{ borderTopColor: "#7C3AED", borderTopWidth: "2px" }}
          >
            <p className="text-[11px] font-medium text-violet-600 dark:text-violet-400">Empty Return</p>
            <p className="text-xl font-mono font-bold text-violet-600 dark:text-violet-400 mt-0.5 tabular-nums">
              {totals.totalEmptyReturned}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Empty shells returning</p>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-5">
          {(totals.filledVariance !== 0 || totals.emptyVariance !== 0) && (
            <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Count Difference Detected</p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300/90 mt-0.5 font-mono tabular-nums">
                  Filled Variance: <b>{totals.filledVariance > 0 ? `+${totals.filledVariance}` : totals.filledVariance}</b>
                  {" · "}
                  Empty Delta vs Deliveries: <b>{totals.emptyVariance > 0 ? `+${totals.emptyVariance}` : totals.emptyVariance}</b>.{" "}
                  <span className="font-sans">
                    Select the appropriate Flow / Reason (Damaged, Swapped, Extra Empty, Missing) and add remarks below.
                  </span>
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
          {activeDeliveries.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDeliveriesList((v) => !v)}
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <span>
                  Trip #{activeTripNumber} Customer Delivery &amp; Pending Records ({activeDeliveries.length})
                </span>
                {showDeliveriesList ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                )}
              </button>

              {showDeliveriesList && (
                <div className="overflow-x-auto max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/70 border-y border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] font-semibold">
                        <th className="px-3.5 py-2">Customer</th>
                        <th className="px-3.5 py-2">Product</th>
                        <th className="px-3 py-2 text-center">Delivered</th>
                        <th className="px-3 py-2 text-center">Empty</th>
                        <th className="px-3 py-2 text-center">Pending</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {activeDeliveries.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-white">
                            {d.customerName}
                            {d.customerCode && (
                              <span className="ml-1 text-[11px] font-mono text-slate-400">#{d.customerCode}</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2 text-slate-600 dark:text-slate-300">{d.productName}</td>
                          <td className="px-3.5 py-2 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                            {d.deliveredQty}
                          </td>
                          <td className="px-3.5 py-2 text-center font-mono font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                            {d.returnedQty}
                          </td>
                          <td className="px-3.5 py-2 text-center font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                            {d.pendingQty}
                          </td>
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
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Notes / Special Flow Explanation for Godown Keeper
            </label>
            <textarea
              disabled={isLocked || isPending}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="e.g. 8 unsold cylinders returning because 3 customers unavailable, 1 leaking regulator cylinder swapped..."
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>

          {existingClosing?.godownNotes && (
            <div className="p-3 rounded-lg bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 text-xs text-violet-900 dark:text-violet-200">
              <span className="font-semibold block">Godown Keeper Notes:</span>
              <p className="mt-0.5 text-violet-800 dark:text-violet-300/90">{existingClosing.godownNotes}</p>
            </div>
          )}

          {existingClosing?.adminManagerNotes && (
            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200">
              <span className="font-semibold block">Admin / Manager Notes:</span>
              <p className="mt-0.5 text-emerald-800 dark:text-emerald-300/90">{existingClosing.adminManagerNotes}</p>
            </div>
          )}

          {/* Action Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isLocked ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
                  <ShieldCheck className="w-4 h-4" />
                  This cylinder closing has been verified by Godown Keeper and is locked.
                </span>
              ) : currentStatus === "SUBMITTED_TO_GODOWN" ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
                  <Clock className="w-4 h-4" />
                  Submitted to Godown Keeper. You can update this form until Godown Keeper verifies it.
                </span>
              ) : (
                <span>Verify loaded, delivered, pending, filled return &amp; empty return counts before entering godown.</span>
              )}
            </div>

            {!isLocked && (
              <button
                type="submit"
                disabled={isPending || items.length === 0}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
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
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Your Past Cylinder Closing Records
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            History of submitted vehicle cylinder reconciliations and godown verifications.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-3 py-2.5 text-center">Loaded</th>
                <th className="px-3 py-2.5 text-center">Delivered</th>
                <th className="px-3 py-2.5 text-center">Pending</th>
                <th className="px-3 py-2.5 text-center">Filled Ret</th>
                <th className="px-3 py-2.5 text-center">Empty Ret</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {pastClosings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                    <ClipboardCheck className="w-7 h-7 mx-auto mb-1.5 text-slate-300 dark:text-slate-600" />
                    No past cylinder closing records found.
                  </td>
                </tr>
              ) : (
                pastClosings.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      <span>{formatDate(c.date)}</span>
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-semibold">
                        Trip #{c.tripNumber || 1}
                      </span>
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
                    <td className="px-4 py-3">
                      <CylinderClosingStatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDetailClosing(c)}
                        className="text-xs text-blue-700 dark:text-blue-300 font-semibold bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded-md transition cursor-pointer"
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

