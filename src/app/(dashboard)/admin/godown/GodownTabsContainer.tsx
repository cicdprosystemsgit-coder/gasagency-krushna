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
import { PageTabs, type PageTabItem } from "@/components/ui/PageTabs";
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

  const godownTabs: PageTabItem<"supply" | "fleet" | "requests" | "live" | "day-end">[] = [
    ...(isTabAllowed("supply")
      ? [{
          id: "supply" as const,
          label: "Supply Vehicles",
          icon: <Warehouse className="w-4 h-4" />,
          activeClassName: "text-blue-600 dark:text-blue-400",
        }]
      : []),
    ...(isTabAllowed("fleet")
      ? [{
          id: "fleet" as const,
          label: "Internal Fleet",
          icon: <Truck className="w-4 h-4" />,
          activeClassName: "text-emerald-600 dark:text-emerald-400",
        }]
      : []),
    ...(isTabAllowed("requests")
      ? [{
          id: "requests" as const,
          label: "Vehicle Loading",
          icon: <Truck className="w-4 h-4" />,
          activeClassName: "text-indigo-600 dark:text-indigo-400",
          badge:
            totalActiveRequests > 0 ? (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-600 text-white shadow-xs animate-pulse">
                {totalActiveRequests}
              </span>
            ) : undefined,
        }]
      : []),
    ...(isTabAllowed("live")
      ? [{
          id: "live" as const,
          label: "Live GPS Tracking",
          icon: <Map className="w-4 h-4 animate-pulse" />,
          activeClassName: "text-purple-600 dark:text-purple-400",
        }]
      : []),
    ...(godownDayEndContext && isTabAllowed("day-end")
      ? [{
          id: "day-end" as const,
          label: "Day End",
          icon: <Lock className="w-4 h-4" />,
          activeClassName: "text-amber-700 dark:text-amber-400",
          badge:
            godownDayEndContext.existingReport?.status === "PENDING" ||
            godownDayEndContext.existingReport?.status === "MANAGER_VERIFIED" ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                1
              </span>
            ) : undefined,
        }]
      : []),
  ];

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Unified Header Bar: Row 1 Calendar & Actions, Row 2 Single-Row Segmented Tabs */}
      <div className="rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
              Date:
            </span>
            <DateNavigationHeader selectedDate={selectedDate} />
          </div>

          <Link
            href={`${userRole === "ADMIN" ? "/admin" : userRole === "MANAGER" ? "/manager" : "/godown-keeper"}/stock?date=${selectedDate}`}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950 border border-blue-200 dark:border-blue-800/60 transition-colors self-start lg:self-auto"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Stock Register</span>
          </Link>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <PageTabs
            tabs={godownTabs}
            activeTab={effectiveTab as "supply" | "fleet" | "requests" | "live" | "day-end"}
            onChange={(id) => setActiveTab(id)}
          />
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
