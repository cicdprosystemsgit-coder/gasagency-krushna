"use client";

import React from "react";
import Link from "next/link";
import {
  Truck,
  Package,
  RotateCcw,
  CheckCircle2,
  Clock,
  ArrowRight,
  Plus,
  Layers,
  Fuel,
  AlertCircle,
  AlertTriangle,
  ClipboardCheck,
  ShieldAlert,
} from "lucide-react";
import type { StaffReconciliationSummary } from "@/lib/cylinder-reconciliation";

export interface VehicleTripItem {
  productId: string;
  productName: string;
  loaded: number;
  unsoldReturned?: number;
  emptyReturned?: number;
}

export interface VehicleInventoryWidgetProps {
  assignedVehicle: {
    id: string;
    vehicleNo: string;
    vehicleName: string;
    vehicleType: string;
    status: string;
  } | null;
  todayTrip: {
    id?: string;
    tripNumber?: number;
    cylindersLoaded: number;
    cylindersDelivered: number;
    cylindersReturned: number;
    tripStatus: string;
    departureTime?: string | Date | null;
    returnTime?: string | Date | null;
    items?: any;
    notes?: string | null;
  } | null;
  todayCountRequest?: {
    id: string;
    status: string;
    totalRequested: number;
    totalLoaded: number;
    fulfilledItems?: any;
    fuelLitres?: number | null;
    fuelAmount?: number | null;
    fulfilledBy?: { name: string } | null;
  } | null;
  totalDeliveredToday: number;
  reconciliation?: StaffReconciliationSummary | null;
  dateKey?: string;
}

const CLOSING_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: "Closing Not Submitted",
    cls: "bg-zinc-100 text-zinc-700 border-zinc-200",
  },
  SUBMITTED_TO_GODOWN: {
    label: "Sheet Submitted to Godown",
    cls: "bg-blue-50 text-blue-700 border-blue-200",
  },
  VERIFIED_BY_GODOWN: {
    label: "Verified by Godown",
    cls: "bg-purple-50 text-purple-700 border-purple-200",
  },
  CONFIRMED: {
    label: "Sheet Confirmed",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

export function VehicleInventoryWidget({
  assignedVehicle,
  todayTrip,
  todayCountRequest,
  totalDeliveredToday,
  reconciliation,
  dateKey,
}: VehicleInventoryWidgetProps) {
  if (!assignedVehicle) {
    return (
      <div className="rounded-2xl p-5 mb-5 border border-zinc-200 bg-zinc-50 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-zinc-200 text-zinc-500 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-zinc-700">No Vehicle Assigned</p>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Contact your agency manager to assign a delivery vehicle to your account.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Parse trip items breakdown
  let parsedTripItems: VehicleTripItem[] = [];
  if (todayTrip?.items) {
    if (typeof todayTrip.items === "string") {
      try {
        parsedTripItems = JSON.parse(todayTrip.items);
      } catch {}
    } else if (Array.isArray(todayTrip.items)) {
      parsedTripItems = todayTrip.items;
    }
  } else if (todayCountRequest?.fulfilledItems) {
    if (Array.isArray(todayCountRequest.fulfilledItems)) {
      parsedTripItems = todayCountRequest.fulfilledItems.map((fi: any) => ({
        productId: fi.productId,
        productName: fi.productName,
        loaded: Number(fi.loadedQty) || 0,
      }));
    }
  }

  const tripStatus = todayTrip?.tripStatus || "NO_TRIP";
  const isOut = tripStatus === "OUT_FOR_DELIVERY";
  const isLoaded = tripStatus === "LOADED";
  const isReturned = tripStatus === "RETURNED" || tripStatus === "PARTIAL_RETURN";

  const totalLoaded =
    reconciliation?.loadedQty ?? (todayTrip?.cylindersLoaded || todayCountRequest?.totalLoaded || 0);
  const deliveredCount = reconciliation?.deliveredQty ?? totalDeliveredToday;
  const unsoldReturnedCount =
    reconciliation?.unsoldReturnedQty ?? (isReturned ? (todayTrip?.cylindersReturned ?? 0) : 0);
  const damagedCount = reconciliation?.damagedQty ?? 0;
  const emptiesCollectedInTruck =
    reconciliation?.emptyReturnedQty ??
    (isReturned ? (todayTrip?.cylindersDelivered ?? 0) : totalDeliveredToday);
  const customerPendingCount = reconciliation?.customerEmptyPendingQty ?? 0;
  const bookingPendingCount = reconciliation?.bookingPendingQty ?? 0;
  const isRouteFinalized = reconciliation?.hasReturnedTripOrClosing ?? isReturned;
  const remainingFilledInTruck = isRouteFinalized
    ? 0
    : reconciliation?.remainingInTruckQty ??
      Math.max(0, totalLoaded - deliveredCount - unsoldReturnedCount - damagedCount);
  const shortCylindersCount = isRouteFinalized ? reconciliation?.shortQty ?? 0 : 0;
  const closingStatus = reconciliation?.closingStatus || null;
  const closingBadge = closingStatus ? CLOSING_STATUS_BADGE[closingStatus] : null;

  const deliveredPercent = totalLoaded > 0 ? Math.min(100, (deliveredCount / totalLoaded) * 100) : 0;
  const unsoldPercent = totalLoaded > 0 ? Math.min(100 - deliveredPercent, (unsoldReturnedCount / totalLoaded) * 100) : 0;
  const shortOrRemQty = isRouteFinalized ? Math.max(0, shortCylindersCount) : remainingFilledInTruck;
  const shortOrRemPercent =
    totalLoaded > 0 ? Math.min(100 - deliveredPercent - unsoldPercent, (shortOrRemQty / totalLoaded) * 100) : 0;

  const breakdownItems = reconciliation?.products?.length
    ? reconciliation.products
    : parsedTripItems.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.loaded,
        deliveredQty: 0,
        unsoldReturnedQty: it.unsoldReturned ?? 0,
        emptyReturnedQty: it.emptyReturned ?? 0,
        damagedQty: 0,
        customerEmptyPendingQty: 0,
        bookingPendingQty: 0,
        expectedEmptyQty: 0,
        remainingInTruckQty: 0,
        filledShortQty: 0,
        emptyShortQty: 0,
        shortQty: 0,
        status: "ACTIVE" as const,
      }));

  const closingHref = dateKey
    ? `/delivery-boy/cylinder-closing?date=${encodeURIComponent(dateKey)}`
    : "/delivery-boy/cylinder-closing";

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 md:p-6 mb-5 shadow-sm space-y-5">
      {/* Top Banner: Vehicle Identity + Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-100">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100 shadow-xs">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-base md:text-lg font-extrabold text-zinc-900 tracking-tight">
                {assignedVehicle.vehicleNo}
              </span>
              <span className="text-[11px] font-semibold text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded-md">
                {assignedVehicle.vehicleName} · {assignedVehicle.vehicleType}
              </span>
              {todayTrip?.tripNumber && todayTrip.tripNumber > 1 && (
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                  {todayTrip.tripNumber} Trips Today
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Live Vehicle Cylinder Tracing · Synced with Godown Floor
            </p>
          </div>
        </div>

        {/* Status Pill */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isOut ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              On Delivery Route
            </span>
          ) : isLoaded ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 shadow-xs">
              <Package className="w-3.5 h-3.5 text-blue-600" />
              Loaded at Godown · Ready to Roll
            </span>
          ) : isReturned ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Returned & Reconciled at Godown
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-zinc-100 text-zinc-600 border border-zinc-200">
              <Clock className="w-3.5 h-3.5 text-zinc-400" />
              No Active Trip Today
            </span>
          )}
        </div>
      </div>

      {/* Main Stats Grid (Synced with Daily Sheet & Stock Register) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        {/* 1. Total Loaded From Godown */}
        <div className="p-3.5 rounded-xl border border-blue-100 bg-blue-50/40 space-y-1">
          <div className="flex items-center justify-between text-blue-600">
            <span className="text-[10px] font-bold uppercase tracking-wider">Loaded</span>
            <Package className="w-4 h-4 text-blue-500 shrink-0" />
          </div>
          <p className="text-2xl font-black text-blue-900">{totalLoaded}</p>
          <p className="text-[10px] text-blue-600/80 font-medium">From Godown</p>
        </div>

        {/* 2. Delivered to Customers */}
        <div className="p-3.5 rounded-xl border border-emerald-100 bg-emerald-50/40 space-y-1">
          <div className="flex items-center justify-between text-emerald-600">
            <span className="text-[10px] font-bold uppercase tracking-wider">Delivered</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <p className="text-2xl font-black text-emerald-900">{deliveredCount}</p>
          <p className="text-[10px] text-emerald-600/80 font-medium">To customers</p>
        </div>

        {/* 3. Unsold Returned or Remaining Filled in Vehicle */}
        <div className="p-3.5 rounded-xl border border-sky-100 bg-sky-50/40 space-y-1">
          <div className="flex items-center justify-between text-sky-700">
            <span className="text-[10px] font-bold uppercase tracking-wider">
              {isRouteFinalized ? "Unsold Ret" : "In Vehicle"}
            </span>
            <Truck className="w-4 h-4 text-sky-500 shrink-0" />
          </div>
          <p className="text-2xl font-black text-sky-900">
            {isRouteFinalized ? unsoldReturnedCount : remainingFilledInTruck}
          </p>
          <p className="text-[10px] text-sky-700/80 font-medium">
            {isRouteFinalized ? "Full back to Godown" : "Filled left in truck"}
          </p>
        </div>

        {/* 4. Empties Returned / Collected */}
        <div className="p-3.5 rounded-xl border border-purple-100 bg-purple-50/40 space-y-1">
          <div className="flex items-center justify-between text-purple-600">
            <span className="text-[10px] font-bold uppercase tracking-wider">
              {isRouteFinalized ? "Empties Ret" : "Empties"}
            </span>
            <RotateCcw className="w-4 h-4 text-purple-500 shrink-0" />
          </div>
          <p className="text-2xl font-black text-purple-900">{emptiesCollectedInTruck}</p>
          <p className="text-[10px] text-purple-600/80 font-medium">
            {isRouteFinalized ? "Deposited at Godown" : "Collected on route"}
          </p>
        </div>

        {/* 5. Pending Empty Cylinders with Customers */}
        <div
          className={`p-3.5 rounded-xl border space-y-1 ${
            customerPendingCount > 0 || bookingPendingCount > 0
              ? "border-amber-200 bg-amber-50/60"
              : "border-zinc-200 bg-zinc-50/60"
          }`}
        >
          <div
            className={`flex items-center justify-between ${
              customerPendingCount > 0 || bookingPendingCount > 0 ? "text-amber-700" : "text-zinc-500"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider">Pending Cyl</span>
            <Clock className="w-4 h-4 shrink-0" />
          </div>
          <p
            className={`text-2xl font-black ${
              customerPendingCount > 0 || bookingPendingCount > 0 ? "text-amber-900" : "text-zinc-700"
            }`}
          >
            {customerPendingCount}
          </p>
          <p className="text-[10px] text-amber-700/80 font-medium">
            {bookingPendingCount > 0
              ? `Cust empty · ${bookingPendingCount} undeliv`
              : "Due from customers"}
          </p>
        </div>

        {/* 6. Short Cylinders (Missing / Discrepancy) */}
        <div
          className={`p-3.5 rounded-xl border space-y-1 ${
            shortCylindersCount > 0
              ? "border-rose-300 bg-rose-50/70 ring-1 ring-rose-200"
              : shortCylindersCount < 0
              ? "border-indigo-200 bg-indigo-50/60"
              : isRouteFinalized
              ? "border-emerald-200 bg-emerald-50/50"
              : "border-zinc-200 bg-zinc-50/60"
          }`}
        >
          <div
            className={`flex items-center justify-between ${
              shortCylindersCount > 0
                ? "text-rose-700"
                : shortCylindersCount < 0
                ? "text-indigo-700"
                : isRouteFinalized
                ? "text-emerald-700"
                : "text-zinc-500"
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider">Short Cyl</span>
            {shortCylindersCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
          </div>
          <p
            className={`text-2xl font-black ${
              shortCylindersCount > 0
                ? "text-rose-700"
                : shortCylindersCount < 0
                ? "text-indigo-700"
                : isRouteFinalized
                ? "text-emerald-700"
                : "text-zinc-700"
            }`}
          >
            {isRouteFinalized
              ? shortCylindersCount > 0
                ? shortCylindersCount
                : shortCylindersCount < 0
                ? `+${Math.abs(shortCylindersCount)}`
                : 0
              : "—"}
          </p>
          <p
            className={`text-[10px] font-medium ${
              shortCylindersCount > 0 ? "text-rose-600" : "text-zinc-500"
            }`}
          >
            {!isRouteFinalized
              ? "Calculated on return"
              : shortCylindersCount > 0
              ? "Missing / Short"
              : shortCylindersCount < 0
              ? "Surplus returned"
              : damagedCount > 0
              ? `Balanced (${damagedCount} dmg)`
              : "Balanced"}
          </p>
        </div>
      </div>

      {/* Progress Bar of Delivery & Reconciliation */}
      {totalLoaded > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap justify-between gap-2 text-[11px] font-semibold text-zinc-600">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Delivered: {deliveredCount} ({Math.round(deliveredPercent)}%)
              </span>
              {unsoldReturnedCount > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                  Unsold Ret: {unsoldReturnedCount} ({Math.round(unsoldPercent)}%)
                </span>
              )}
            </div>
            {isRouteFinalized ? (
              shortCylindersCount > 0 ? (
                <span className="flex items-center gap-1.5 text-rose-700 font-bold">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  Short Cylinders: {shortCylindersCount} ({Math.round(shortOrRemPercent)}%)
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-emerald-700 font-bold">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  100% Accounted (0 Short)
                </span>
              )
            ) : (
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Remaining Filled: {remainingFilledInTruck} ({Math.round(shortOrRemPercent)}%)
              </span>
            )}
          </div>

          <div className="h-3 w-full bg-zinc-100 rounded-full overflow-hidden flex shadow-inner">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${deliveredPercent}%` }}
              title={`Delivered: ${deliveredCount}`}
            />
            <div
              className="h-full bg-sky-500 transition-all duration-500"
              style={{ width: `${unsoldPercent}%` }}
              title={`Unsold Returned: ${unsoldReturnedCount}`}
            />
            <div
              className={`h-full transition-all duration-500 ${
                isRouteFinalized ? "bg-rose-500" : "bg-amber-400"
              }`}
              style={{ width: `${shortOrRemPercent}%` }}
              title={
                isRouteFinalized
                  ? `Short Cylinders: ${shortCylindersCount}`
                  : `Remaining: ${remainingFilledInTruck}`
              }
            />
          </div>
        </div>
      )}

      {/* Per-Cylinder Breakdown (Synced Product-Wise View) */}
      {breakdownItems.length > 0 && (
        <div className="pt-3 border-t border-zinc-100 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Product-Wise Cylinder &amp; Short Breakdown
            </span>
            {closingBadge && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${closingBadge.cls}`}>
                {closingBadge.label}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {breakdownItems.map((item, idx) => (
              <div
                key={`${item.productId}-${idx}`}
                className={`p-3 rounded-xl border space-y-1.5 ${
                  item.shortQty > 0
                    ? "border-rose-200 bg-rose-50/40"
                    : "border-zinc-200/80 bg-zinc-50/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-zinc-900 truncate">{item.productName}</p>
                  {isRouteFinalized ? (
                    item.shortQty > 0 ? (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                        Short: {item.shortQty}
                      </span>
                    ) : item.shortQty < 0 ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200 shrink-0">
                        +{Math.abs(item.shortQty)} Surplus
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                        Balanced
                      </span>
                    )
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-zinc-200 text-zinc-700 shrink-0">
                      Left: {item.remainingInTruckQty}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1 text-[10px] pt-1 border-t border-zinc-200/60">
                  <div>
                    <span className="block text-zinc-400">Loaded</span>
                    <strong className="text-blue-700">{item.loadedQty}</strong>
                  </div>
                  <div>
                    <span className="block text-zinc-400">Deliv</span>
                    <strong className="text-emerald-700">{item.deliveredQty}</strong>
                  </div>
                  <div>
                    <span className="block text-zinc-400">Full Ret</span>
                    <strong className="text-sky-700">{item.unsoldReturnedQty}</strong>
                  </div>
                  <div>
                    <span className="block text-zinc-400">Empties</span>
                    <strong className="text-purple-700">{item.emptyReturnedQty}</strong>
                  </div>
                </div>

                {(item.customerEmptyPendingQty > 0 || item.damagedQty > 0 || item.bookingPendingQty > 0) && (
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                    {item.customerEmptyPendingQty > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                        Cust Pending Empty: {item.customerEmptyPendingQty}
                      </span>
                    )}
                    {item.bookingPendingQty > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 font-semibold">
                        Undelivered: {item.bookingPendingQty}
                      </span>
                    )}
                    {item.damagedQty > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                        Damaged: {item.damagedQty}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick CTAs Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-100">
        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
          {todayCountRequest?.fuelLitres ? (
            <span className="flex items-center gap-1 font-semibold text-zinc-600">
              <Fuel className="w-3.5 h-3.5 text-blue-600" />
              Fuel Filled: {todayCountRequest.fuelLitres}L (₹{todayCountRequest.fuelAmount || 0})
            </span>
          ) : null}
          {todayCountRequest?.fulfilledBy ? (
            <span className="text-[11px] text-zinc-400">
              Loaded by: <strong>{todayCountRequest.fulfilledBy.name}</strong>
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={closingHref}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border transition shadow-xs ${
              shortCylindersCount > 0
                ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-700"
                : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200"
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Manage Closing Sheet
          </Link>
          <Link
            href="/delivery-boy/my-deliveries"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Delivery
          </Link>
          <Link
            href="/delivery-boy/delivery-count"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-zinc-700 bg-white hover:bg-zinc-50 border border-zinc-200 rounded-xl transition shadow-xs"
          >
            Load Requests <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
