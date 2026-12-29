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
  Fuel,
  AlertTriangle,
  ClipboardCheck,
  ShieldAlert,
} from "lucide-react";
import { ErpStatusChip } from "@/components/dashboard/DashboardErpPrimitives";
import type { StaffReconciliationSummary } from "@/lib/cylinder-reconciliation";
import { cn } from "@/lib/utils";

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
    items?: unknown;
    notes?: string | null;
  } | null;
  todayCountRequest?: {
    id: string;
    status: string;
    totalRequested: number;
    totalLoaded: number;
    fulfilledItems?: unknown;
    fuelLitres?: number | null;
    fuelAmount?: number | null;
    fulfilledBy?: { name: string } | null;
  } | null;
  totalDeliveredToday: number;
  reconciliation?: StaffReconciliationSummary;
  dateKey?: string;
}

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
      <div className="rounded-lg p-4 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex items-center gap-3">
        <div className="w-9 h-9 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
          <Truck className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:text-white">No Vehicle Assigned</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Contact your agency manager to assign a delivery vehicle.
          </p>
        </div>
      </div>
    );
  }

  let parsedTripItems: VehicleTripItem[] = [];
  if (todayTrip?.items) {
    if (typeof todayTrip.items === "string") {
      try {
        parsedTripItems = JSON.parse(todayTrip.items);
      } catch {}
    } else if (Array.isArray(todayTrip.items)) {
      parsedTripItems = todayTrip.items;
    }
  } else if (todayCountRequest?.fulfilledItems && Array.isArray(todayCountRequest.fulfilledItems)) {
    parsedTripItems = todayCountRequest.fulfilledItems.map(
      (fi: { productId?: string; productName?: string; loadedQty?: number | string }) => ({
        productId: String(fi.productId ?? ""),
        productName: String(fi.productName ?? ""),
        loaded: Number(fi.loadedQty) || 0,
      })
    );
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

  const tripBadgeStatus = isOut
    ? "OUT_FOR_DELIVERY"
    : isLoaded
      ? "LOADED"
      : isReturned
        ? "RETURNED"
        : "UNPUNCHED";
  const tripBadgeLabel = isOut
    ? "On Route"
    : isLoaded
      ? "Loaded"
      : isReturned
        ? "Returned"
        : "No Trip";

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-3.5">
      {/* Header: Vehicle Identity & Status Chip */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                {assignedVehicle.vehicleNo}
              </span>
              {todayTrip?.tripNumber && todayTrip.tripNumber > 1 && (
                <span className="text-[10px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 rounded">
                  #{todayTrip.tripNumber} Trips
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {assignedVehicle.vehicleName} · {assignedVehicle.vehicleType}
            </p>
          </div>
        </div>

        <ErpStatusChip status={tripBadgeStatus} label={tripBadgeLabel} />
      </div>

      {/* 2x3 Clean ERP Metric Tiles */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2.5 space-y-0.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Loaded</span>
            <Package className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">{totalLoaded}</p>
          <p className="text-[10px] text-slate-400 truncate">From Godown</p>
        </div>

        <div className="rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2.5 space-y-0.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Delivered</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">{deliveredCount}</p>
          <p className="text-[10px] text-slate-400 truncate">To customers</p>
        </div>

        <div className="rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2.5 space-y-0.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">{isRouteFinalized ? "Unsold Ret" : "In Vehicle"}</span>
            <Truck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {isRouteFinalized ? unsoldReturnedCount : remainingFilledInTruck}
          </p>
          <p className="text-[10px] text-slate-400 truncate">
            {isRouteFinalized ? "Back to godown" : "Filled in truck"}
          </p>
        </div>

        <div className="rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2.5 space-y-0.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">{isRouteFinalized ? "Empties Ret" : "Empties"}</span>
            <RotateCcw className="w-3.5 h-3.5 text-violet-500 shrink-0" />
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {emptiesCollectedInTruck}
          </p>
          <p className="text-[10px] text-slate-400 truncate">
            {isRouteFinalized ? "At godown" : "On route"}
          </p>
        </div>

        <div
          className={cn(
            "rounded-md border px-3 py-2.5 space-y-0.5",
            customerPendingCount > 0 || bookingPendingCount > 0
              ? "border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20"
              : "border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50"
          )}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Pending Empty</span>
            <Clock
              className={cn(
                "w-3.5 h-3.5 shrink-0",
                customerPendingCount > 0 || bookingPendingCount > 0 ? "text-amber-500" : "text-slate-400"
              )}
            />
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {customerPendingCount}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {bookingPendingCount > 0 ? `${bookingPendingCount} undelivered` : "Due from customers"}
          </p>
        </div>

        <div
          className={cn(
            "rounded-md border px-3 py-2.5 space-y-0.5",
            shortCylindersCount > 0
              ? "border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/20"
              : "border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50"
          )}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Short Cyl</span>
            {shortCylindersCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
          </div>
          <p
            className={cn(
              "text-lg font-bold font-mono tabular-nums",
              shortCylindersCount > 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-slate-900 dark:text-white"
            )}
          >
            {isRouteFinalized
              ? shortCylindersCount > 0
                ? shortCylindersCount
                : shortCylindersCount < 0
                  ? `+${Math.abs(shortCylindersCount)}`
                  : 0
              : "—"}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {!isRouteFinalized
              ? "Calc on return"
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

      {/* Reconciliation Progress Bar */}
      {totalLoaded > 0 && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              Delivered: <strong className="text-slate-800 dark:text-slate-200">{deliveredCount}</strong> ({Math.round(deliveredPercent)}%)
            </span>
            <span>
              {isRouteFinalized
                ? shortCylindersCount > 0
                  ? `Short: ${shortCylindersCount}`
                  : "100% Accounted"
                : `Remaining: ${remainingFilledInTruck}`}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
            <div className="h-full bg-emerald-500" style={{ width: `${deliveredPercent}%` }} />
            <div className="h-full bg-sky-500" style={{ width: `${unsoldPercent}%` }} />
            <div
              className={cn("h-full", isRouteFinalized ? "bg-rose-500" : "bg-amber-400")}
              style={{ width: `${shortOrRemPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Product-Wise Breakdown */}
      {breakdownItems.length > 0 && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              SKU Breakdown
            </span>
            {closingStatus && <ErpStatusChip status={closingStatus} />}
          </div>

          <div className="space-y-2">
            {breakdownItems.map((item, idx) => (
              <div
                key={`${item.productId}-${idx}`}
                className={cn(
                  "p-2.5 rounded-md border space-y-1.5",
                  item.shortQty > 0
                    ? "border-rose-200 dark:border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20"
                    : "border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.productName}
                  </p>
                  <ErpStatusChip
                    status={isRouteFinalized ? (item.shortQty > 0 ? "REJECTED" : "APPROVED") : "LOADED"}
                    label={
                      isRouteFinalized
                        ? item.shortQty > 0
                          ? `Short ${item.shortQty}`
                          : item.shortQty < 0
                            ? `+${Math.abs(item.shortQty)} Surplus`
                            : "Balanced"
                        : `Left ${item.remainingInTruckQty}`
                    }
                  />
                </div>

                <div className="grid grid-cols-4 gap-1 text-[10px] pt-1 border-t border-slate-200/60 dark:border-slate-800 font-mono tabular-nums">
                  <div>
                    <span className="block font-sans text-slate-400">Loaded</span>
                    <strong className="text-blue-600 dark:text-blue-400">{item.loadedQty}</strong>
                  </div>
                  <div>
                    <span className="block font-sans text-slate-400">Deliv</span>
                    <strong className="text-emerald-600 dark:text-emerald-400">{item.deliveredQty}</strong>
                  </div>
                  <div>
                    <span className="block font-sans text-slate-400">Full Ret</span>
                    <strong className="text-sky-600 dark:text-sky-400">{item.unsoldReturnedQty}</strong>
                  </div>
                  <div>
                    <span className="block font-sans text-slate-400">Empties</span>
                    <strong className="text-violet-600 dark:text-violet-400">{item.emptyReturnedQty}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean ERP Actions Footer */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        {(todayCountRequest?.fuelLitres || todayCountRequest?.fulfilledBy) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {todayCountRequest.fuelLitres ? (
              <span className="inline-flex items-center gap-1">
                <Fuel className="w-3 h-3 text-blue-500" />
                {todayCountRequest.fuelLitres}L (₹{todayCountRequest.fuelAmount || 0})
              </span>
            ) : (
              <span />
            )}
            {todayCountRequest.fulfilledBy && (
              <span className="font-sans">Loaded by {todayCountRequest.fulfilledBy.name}</span>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Link
            href={closingHref}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md border transition-colors",
              shortCylindersCount > 0
                ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            )}
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Closing Sheet</span>
          </Link>
          <Link
            href="/delivery-boy/my-deliveries"
            className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Add Delivery</span>
          </Link>
        </div>

        <Link
          href="/delivery-boy/delivery-count"
          className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <span>Load Requests</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
