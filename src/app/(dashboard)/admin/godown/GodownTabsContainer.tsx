"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Warehouse, Truck, MapPin, Map, CheckCircle2, ClipboardCheck, Lock } from "lucide-react";
import { GodownClient } from "./GodownClient";
import { InternalVehiclesClient } from "./InternalVehiclesClient";
import { DeliveryRequestsClient, GodownDeliveryRequest } from "../../godown-keeper/delivery-requests/DeliveryRequestsClient";
import { GodownDayEndClient } from "@/components/godown-keeper/GodownDayEndClient";
import type { GodownDayEndContextData } from "@/lib/godown-day-end-types";
import type { ReturnHandoffPayload } from "@/lib/cylinder-closing-helpers";

import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { CylinderLoader } from "@/components/ui/CylinderLoader";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";

// Dynamically import map component with SSR disabled
const GodownTrackingMap = dynamic(
  () => import("@/components/attendance/GodownTrackingMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[600px] bg-slate-50 dark:bg-slate-900 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800">
        <CylinderLoader size="md" color="red" message="Loading Map Layer" subtitle="Synchronizing godown cylinders and vehicles..." />
      </div>
    ),
  }
);

interface Props {
  initialRecords: any[];
  initialDeletedRecords?: any[];
  totalFilled: number;
  totalEmpty: number;
  deliveryVehicles: any[];
  deliveryBoys: any[];
  todayTripLogs: any[];
  initialDeletedTripLogs?: any[];
  cylinderTypes: any[];
  isAdmin: boolean;
  userId: string;
  userRole?: string;
  
  // For Map view
  mapRecords: any[];
  mapTrips: any[];
  mapMovements: any[];
  selectedDate: string;

  // For Delivery Requests & Vehicle Loading Flow
  deliveryRequests?: GodownDeliveryRequest[];
  products?: any[];

  // Godown stock map (productId → { officeStock, godownStock, godownEmpty })
  stockMap?: Record<string, { officeStock: number; godownStock: number; godownEmpty?: number }>;
  liveGodownStocks?: Array<{
    productId: string;
    productName: string;
    godownFilled: number;
    godownEmpty: number;
  }>;
  pendingReturnClosings?: ReturnHandoffPayload[];
  godownDayEndContext?: GodownDayEndContextData | null;
}

const EMPTY_RECORDS: any[] = [];
const EMPTY_TRIP_LOGS: any[] = [];
const EMPTY_DELIVERY_REQUESTS: GodownDeliveryRequest[] = [];
const EMPTY_PRODUCTS: any[] = [];
const EMPTY_RETURN_CLOSINGS: ReturnHandoffPayload[] = [];
const EMPTY_LIVE_STOCKS: Array<{
  productId: string;
  productName: string;
  godownFilled: number;
  godownEmpty: number;
}> = [];

export function GodownTabsContainer({
  initialRecords,
  initialDeletedRecords = EMPTY_RECORDS,
  totalFilled,
  totalEmpty,
  deliveryVehicles,
  deliveryBoys,
  todayTripLogs,
  initialDeletedTripLogs = EMPTY_TRIP_LOGS,
  cylinderTypes,
  isAdmin,
  userId,
  userRole = "ADMIN",
  mapRecords,
  mapTrips,
  mapMovements,
  selectedDate,
  deliveryRequests = EMPTY_DELIVERY_REQUESTS,
  products = EMPTY_PRODUCTS,
  stockMap = {},
  liveGodownStocks = EMPTY_LIVE_STOCKS,
  pendingReturnClosings = EMPTY_RETURN_CLOSINGS,
  godownDayEndContext = null,
}: Props) {
  const [activeTab, setActiveTab] = useState<"supply" | "fleet" | "requests" | "live" | "day-end">("supply");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("godown");
  const GODOWN_TABS = ["supply", "fleet", "requests", "live", "day-end"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, GODOWN_TABS);

  // Auto-switch to Internal Fleet tab when ?tab=fleet, return closing handoff, or loading request exists
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const tabParam = searchParams.get("tab");
      const returnClosingId = searchParams.get("returnClosingId");
      if (returnClosingId) {
        setActiveTab("fleet");
        return;
      }
      if (tabParam === "fleet" || tabParam === "requests" || tabParam === "live" || tabParam === "supply" || tabParam === "day-end") {
        setActiveTab(tabParam);
        if (tabParam === "fleet" || tabParam === "day-end") return;
      }
      if (sessionStorage.getItem("pending_departure_handoff") || sessionStorage.getItem("pending_return_handoff")) {
        setActiveTab("fleet");
        return;
      }
    } catch {
      // Ignore browser environment restrictions
    }

    const activeReqs = deliveryRequests.filter((r) => {
      if (r.status !== "APPROVED" && r.status !== "PENDING") return false;
      const reqDate = typeof r.date === "string" ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10);
      return reqDate === selectedDate;
    });
    if (activeReqs.length === 0) return;
    try {
      const hasUndismissed = activeReqs.some(
        (r) => sessionStorage.getItem(`dismissed_auto_dep_${r.id}`) !== "1"
      );
      if (hasUndismissed) {
        setActiveTab("fleet");
      }
    } catch {
      setActiveTab("fleet");
    }
  }, [deliveryRequests, selectedDate]);

  const pendingRequestsCount = deliveryRequests.filter((r) => r.status === "PENDING").length;
  const approvedRequestsCount = deliveryRequests.filter((r) => r.status === "APPROVED").length;
  const totalActiveRequests = pendingRequestsCount + approvedRequestsCount;

  if (noTabsPermitted) {
    return <NoTabsPermittedBanner pageName="Godown & Yard Management" />;
  }

  return (
    <div className="space-y-6">
      {/* Header bar with Tab selection and Date selector */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-3 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100/80 border border-slate-200/60 w-full sm:w-fit backdrop-blur-xs">
          {isTabAllowed("supply") && (
            <button
              onClick={() => setActiveTab("supply")}
              className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-all duration-200 ${
                effectiveTab === "supply"
                  ? "bg-white text-blue-600 shadow-sm border border-slate-200/50"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <Warehouse className="w-4 h-4" />
              <span>Supply Vehicles</span>
            </button>
          )}

          {isTabAllowed("fleet") && (
            <button
              onClick={() => setActiveTab("fleet")}
              className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-all duration-200 ${
                effectiveTab === "fleet"
                  ? "bg-white text-emerald-600 shadow-sm border border-slate-200/50"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>Internal Fleet</span>
            </button>
          )}

          {isTabAllowed("requests") && (
            <button
              onClick={() => setActiveTab("requests")}
              className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-all duration-200 ${
                effectiveTab === "requests"
                  ? "bg-white text-indigo-600 shadow-sm border border-slate-200/50"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>Vehicle Loading</span>
              {totalActiveRequests > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-600 text-white shadow-xs animate-pulse">
                  {totalActiveRequests}
                </span>
              )}
            </button>
          )}

          {isTabAllowed("live") && (
            <button
              onClick={() => setActiveTab("live")}
              className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-all duration-200 ${
                effectiveTab === "live"
                  ? "bg-white text-purple-600 shadow-sm border border-slate-200/50"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <Map className="w-4 h-4 animate-pulse" />
              <span>Live GPS Tracking</span>
            </button>
          )}

          {godownDayEndContext && isTabAllowed("day-end") && (
            <button
              onClick={() => setActiveTab("day-end")}
              className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition-all duration-200 ${
                effectiveTab === "day-end"
                  ? "bg-white text-amber-700 shadow-sm border border-slate-200/50"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>Day End</span>
              {(godownDayEndContext.existingReport?.status === "PENDING" ||
                godownDayEndContext.existingReport?.status === "MANAGER_VERIFIED") && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                  1
                </span>
              )}
            </button>
          )}
        </div>

        {/* Date Selector & Stock Register Quick Link */}
        <div className="flex items-center gap-2.5 self-stretch sm:self-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 flex-wrap">
          <Link
            href={`${userRole === "ADMIN" ? "/admin" : userRole === "MANAGER" ? "/manager" : "/godown-keeper"}/stock?date=${selectedDate}`}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition shadow-2xs"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Stock Register</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Date:</span>
            <DateNavigationHeader selectedDate={selectedDate} />
          </div>
        </div>
      </div>

      {/* Tab Panels */}
      <div className="transition-all duration-200">
        {effectiveTab === "supply" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <div className="w-2 h-2 rounded-full bg-blue-600" />
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-500">
                Company Supply Vehicle (Bharat Gas)
              </p>
            </div>
            <GodownClient
              initialRecords={initialRecords}
              initialDeletedRecords={initialDeletedRecords}
              totalFilled={totalFilled}
              totalEmpty={totalEmpty}
              isAdmin={isAdmin}
              userId={userId}
              userRole={userRole}
              cylinderTypes={cylinderTypes}
              selectedDate={selectedDate}
              liveGodownStocks={liveGodownStocks}
            />
          </div>
        )}

        {effectiveTab === "fleet" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <div className="w-2 h-2 rounded-full bg-emerald-600" />
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-500">
                Internal Delivery Fleet & Vehicle Loading
              </p>
            </div>
            <InternalVehiclesClient
              initialVehicles={deliveryVehicles}
              initialTripLogs={todayTripLogs}
              initialDeletedTripLogs={initialDeletedTripLogs}
              deliveryBoys={deliveryBoys}
              isAdmin={isAdmin}
              userId={userId}
              userRole={userRole}
              cylinderTypes={cylinderTypes}
              selectedDate={selectedDate}
              deliveryRequests={deliveryRequests}
              products={products.length > 0 ? products : cylinderTypes}
              stockMap={stockMap}
              pendingReturnClosings={pendingReturnClosings}
            />
          </div>
        )}

        {effectiveTab === "requests" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <div className="w-2 h-2 rounded-full bg-indigo-600" />
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-500">
                Delivery Boy Cylinder Count Requests & Vehicle Loading Dispatch
              </p>
            </div>
            <DeliveryRequestsClient
              initialRequests={deliveryRequests}
              products={products.length > 0 ? products : cylinderTypes}
              userId={userId}
              userRole={userRole}
              initialSelectedDate={selectedDate}
              onProceedToDeparture={() => setActiveTab("fleet")}
            />
          </div>
        )}

        {effectiveTab === "live" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <div className="w-2 h-2 rounded-full bg-purple-600" />
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-500">
                Live Operations Geo-Tracking Map
              </p>
            </div>
            <GodownTrackingMap
              initialRecords={mapRecords}
              initialTrips={mapTrips}
              initialMovements={mapMovements}
              selectedDate={selectedDate}
            />
          </div>
        )}

        {effectiveTab === "day-end" && godownDayEndContext && (
          <GodownDayEndClient context={godownDayEndContext} userRole={userRole} />
        )}
      </div>
    </div>
  );
}
