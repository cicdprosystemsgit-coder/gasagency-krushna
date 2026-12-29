"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Truck,
  RotateCcw,
  ArrowUpRight,
  ClipboardCheck,
  ChevronRight,
  MessageSquare,
  ArrowRight,
} from "lucide-react";
import { formatDateTime } from "@/lib/utils";

export interface FeedGodownRecord {
  id: string;
  vehicleNo: string;
  driverName?: string | null;
  status: string;
  entryDate: string | Date;
  filledCylindersReceived: number;
  emptyCylindersReturned: number;
  items?: unknown;
  ervNo?: string | null;
  submittedBy?: { name: string } | null;
}

export interface FeedTripLog {
  id: string;
  cylindersLoaded: number;
  cylindersDelivered: number;
  cylindersReturned: number;
  tripStatus: string;
  departureTime?: string | Date | null;
  returnTime?: string | Date | null;
  createdAt: string | Date;
  items?: unknown;
  notes?: string | null;
  vehicle: {
    vehicleNo: string;
    vehicleName: string;
    assignedTo?: { name: string } | null;
  };
}

export interface FeedDeliveryRequest {
  id: string;
  date: string | Date;
  totalRequested: number;
  totalLoaded: number;
  status: string;
  createdAt: string | Date;
  requestedBy: {
    name: string;
    assignedVehicle?: { vehicleNo: string; vehicleName: string } | null;
  };
  notes?: string | null;
  fulfilledBy?: { name: string } | null;
}

interface ActivityFeedPanelProps {
  recentRecords: FeedGodownRecord[];
  todayTrips: FeedTripLog[];
  deliveryRequests: FeedDeliveryRequest[];
}

type ActivityType = "ALL" | "PLANT" | "LOADING" | "RETURN" | "REQUEST";

interface FeedItem {
  id: string;
  type: "PLANT" | "LOADING" | "RETURN" | "REQUEST";
  timestamp: Date;
  actorName: string;
  actorRole: string;
  title: string;
  message: string;
  statusBadge: { label: string; bg: string; text: string };
  pills: { label: string; val: number | string; variant: "blue" | "emerald" | "amber" | "purple" }[];
  stockImpact?: string;
  linkHref?: string;
  linkText?: string;
}

export function ActivityFeedPanel({
  recentRecords,
  todayTrips,
  deliveryRequests,
}: ActivityFeedPanelProps) {
  const [activeTab, setActiveTab] = useState<ActivityType>("ALL");

  // Format all activity events into a single unified chronological timeline
  const feedItems = useMemo<FeedItem[]>(() => {
    const list: FeedItem[] = [];

    // 1. Plant / Company Supply Records
    recentRecords.forEach((r) => {
      const isApproved = r.status === "APPROVED";
      const isPending = r.status === "PENDING";
      const ts = new Date(r.entryDate);

      list.push({
        id: `plant-${r.id}`,
        type: "PLANT",
        timestamp: ts,
        actorName: r.driverName ? `Driver ${r.driverName}` : `Plant Truck`,
        actorRole: "Company Supply Vehicle",
        title: `Plant Delivery: ${r.vehicleNo}`,
        message: `${r.vehicleNo} arrived with ${r.filledCylindersReceived} filled cylinders${
          r.emptyCylindersReturned > 0 ? ` and returned ${r.emptyCylindersReturned} empty cylinders to plant` : ""
        }.${r.ervNo ? ` (ERV #${r.ervNo})` : ""}`,
        statusBadge: isApproved
          ? { label: "Approved & In Stock", bg: "#ECFDF5", text: "#047857" }
          : isPending
          ? { label: "Pending Approval", bg: "#FFFBEB", text: "#B45309" }
          : { label: r.status, bg: "#FEF2F2", text: "#B91C1C" },
        pills: [
          { label: "Filled Received", val: `+${r.filledCylindersReceived}`, variant: "blue" },
          ...(r.emptyCylindersReturned > 0
            ? [{ label: "Empties Returned", val: `-${r.emptyCylindersReturned}`, variant: "amber" as const }]
            : []),
        ],
        stockImpact: isApproved
          ? `+${r.filledCylindersReceived} Filled Stock`
          : `Awaiting admin approval to add stock`,
        linkHref: "/godown-keeper/godown",
        linkText: "View Gate Pass",
      });
    });

    // 2. Vehicle Trip Logs (Departures & Returns)
    todayTrips.forEach((t) => {
      const vehicleName = t.vehicle.vehicleNo;
      const agentName = t.vehicle.assignedTo?.name || "Delivery Boy";

      // If returned or partial return
      if (t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN") {
        const ts = t.returnTime ? new Date(t.returnTime) : new Date(t.createdAt);
        list.push({
          id: `trip-return-${t.id}`,
          type: "RETURN",
          timestamp: ts,
          actorName: agentName,
          actorRole: `Vehicle ${vehicleName}`,
          title: `Trip Returned: ${agentName}`,
          message: `${agentName} completed route. Reconciled: ${t.cylindersDelivered} cylinders delivered to customers, ${t.cylindersReturned} unsold filled returned, and ${t.cylindersDelivered} empties returned to godown.`,
          statusBadge: { label: "Returned & Reconciled", bg: "#ECFDF5", text: "#047857" },
          pills: [
            { label: "Delivered", val: t.cylindersDelivered, variant: "emerald" },
            { label: "Unsold Returned", val: `+${t.cylindersReturned}`, variant: "blue" },
            { label: "Empties Added", val: `+${t.cylindersDelivered}`, variant: "purple" },
          ],
          stockImpact: `Godown: +${t.cylindersReturned} Filled, +${t.cylindersDelivered} Empties`,
          linkHref: "/godown-keeper/stock",
          linkText: "View Stock Tally",
        });
      } else {
        // Loaded or Out for Delivery
        const ts = t.departureTime ? new Date(t.departureTime) : new Date(t.createdAt);
        list.push({
          id: `trip-load-${t.id}`,
          type: "LOADING",
          timestamp: ts,
          actorName: agentName,
          actorRole: `Vehicle ${vehicleName}`,
          title: `Loaded & Dispatched: ${agentName}`,
          message: `${agentName} departed on vehicle ${vehicleName} with ${t.cylindersLoaded} loaded cylinders. Stock deducted from godown floor.`,
          statusBadge:
            t.tripStatus === "OUT_FOR_DELIVERY"
              ? { label: "Out for Delivery", bg: "#EFF6FF", text: "#1D4ED8" }
              : { label: "Loaded at Godown", bg: "#F0FDF4", text: "#15803D" },
          pills: [
            { label: "Cylinders Loaded", val: t.cylindersLoaded, variant: "blue" },
          ],
          stockImpact: `Godown: -${t.cylindersLoaded} Filled Stock`,
          linkHref: "/godown-keeper/godown",
          linkText: "View Vehicle Trip",
        });
      }
    });

    // 3. Delivery Count Requests
    deliveryRequests.forEach((req) => {
      if (req.status === "PENDING" || req.status === "APPROVED") {
        const ts = new Date(req.createdAt || req.date);
        list.push({
          id: `req-${req.id}`,
          type: "REQUEST",
          timestamp: ts,
          actorName: req.requestedBy.name,
          actorRole: req.requestedBy.assignedVehicle?.vehicleNo || "Delivery Agent",
          title: `Load Request: ${req.requestedBy.name}`,
          message: `${req.requestedBy.name} requested loading of ${req.totalRequested} cylinders. ${
            req.status === "APPROVED"
              ? "Approved by manager! Ready for godown keeper to load."
              : "Pending administrative approval."
          }`,
          statusBadge:
            req.status === "APPROVED"
              ? { label: "Approved • Ready to Load", bg: "#EFF6FF", text: "#1D4ED8" }
              : { label: "Pending Approval", bg: "#FFFBEB", text: "#B45309" },
          pills: [
            { label: "Requested", val: req.totalRequested, variant: "amber" },
          ],
          stockImpact: "Pending Vehicle Filling",
          linkHref: "/godown-keeper/delivery-requests",
          linkText: req.status === "APPROVED" ? "Load Vehicle Now" : "Review Request",
        });
      }
    });

    // Sort newest first
    return list.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }, [recentRecords, todayTrips, deliveryRequests]);

  const filteredItems = useMemo(() => {
    if (activeTab === "ALL") return feedItems;
    return feedItems.filter((i) => i.type === activeTab);
  }, [feedItems, activeTab]);

  return (
    <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Godown Activity Stream</h3>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Chronological log of plant arrivals, vehicle loadings, and returns
            </p>
          </div>
        </div>

        <Link
          href="/godown-keeper/godown"
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 shrink-0 self-start sm:self-auto"
        >
          Full Log <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 overflow-x-auto text-xs font-medium scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab("ALL")}
          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === "ALL"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          All ({feedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("PLANT")}
          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
            activeTab === "PLANT"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <Truck className="w-3 h-3" />
          Plant
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("LOADING")}
          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
            activeTab === "LOADING"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <ArrowUpRight className="w-3 h-3" />
          Loads
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("RETURN")}
          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
            activeTab === "RETURN"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          Returns
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("REQUEST")}
          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
            activeTab === "REQUEST"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <ClipboardCheck className="w-3 h-3" />
          Requests
        </button>
      </div>

      {/* Chat Timeline Stream */}
      <div className="p-4 space-y-3 max-h-[420px] overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="text-center py-10 text-slate-400 space-y-2">
            <MessageSquare className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-xs">No activity logged under this category today.</p>
          </div>
        ) : (
          filteredItems.map((item) => {
            const isPlant = item.type === "PLANT";
            const isLoad = item.type === "LOADING";
            const isReturn = item.type === "RETURN";

            return (
              <div key={item.id} className="flex items-start gap-2.5 group">
                <div
                  className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 text-xs font-bold border ${
                    isPlant
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                      : isLoad
                      ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30"
                      : isReturn
                      ? "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30"
                      : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
                  }`}
                >
                  {isPlant && <Truck className="w-3.5 h-3.5" />}
                  {isLoad && <ArrowUpRight className="w-3.5 h-3.5" />}
                  {isReturn && <RotateCcw className="w-3.5 h-3.5" />}
                  {!isPlant && !isLoad && !isReturn && <ClipboardCheck className="w-3.5 h-3.5" />}
                </div>

                <div className="flex-1 min-w-0 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-lg p-3 space-y-2 transition-colors hover:border-slate-300 dark:hover:border-slate-700">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{item.actorName}</span>
                      <span className="text-[10px] text-slate-400 truncate">({item.actorRole})</span>
                    </div>

                    <span className="text-[10px] text-slate-400 font-mono">
                      {formatDateTime(item.timestamp)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.pills.map((pill, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                        >
                          <span className="font-sans text-slate-500 dark:text-slate-400">{pill.label}:</span>
                          <strong>{pill.val}</strong>
                        </span>
                      ))}
                    </div>

                    {item.linkHref && (
                      <Link
                        href={item.linkHref}
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                      >
                        {item.linkText || "View"} <ChevronRight className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
