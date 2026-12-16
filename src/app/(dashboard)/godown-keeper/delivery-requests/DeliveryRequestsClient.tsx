"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import {
  Truck, CheckCircle2, Clock, AlertCircle, Fuel, Plus, Trash2,
  Eye, RefreshCw, X, ShieldAlert, Sparkles, User, Calendar
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { PageTabs, type PageTabItem } from "@/components/ui/PageTabs";
import { toast } from "sonner";
import {
  reviewDeliveryCountRequest,
  bulkReviewDeliveryCountRequests,
  type FulfillItemInput,
} from "@/app/actions/delivery-count-requests";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";

interface ProductItem {
  id: string;
  name: string;
  isCylinder: boolean;
}

export interface GodownDeliveryRequest {
  id: string;
  date: string;
  items: Array<{ productId: string; productName: string; requestedQty: number }>;
  totalRequested: number;
  notes: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "FULFILLED";
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  fulfilledItems: Array<{ productId: string; productName: string; loadedQty: number }> | null;
  totalLoaded: number | null;
  fuelLitres: number | null;
  fuelAmount: number | null;
  fuelType: string | null;
  fulfilledBy: string | null;
  fulfilledAt: string | null;
  godownNotes: string | null;
  tripNumber?: number;
  isDirectFill?: boolean;
  tripLogId?: string | null;
  createdAt: string;
  deliveryBoy: {
    id: string;
    name: string;
    phone: string | null;
    vehicle: {
      id: string;
      vehicleNo: string;
      vehicleName: string;
      vehicleType: string;
    } | null;
  };
}

export interface DepartureHandoffPayload {
  deliveryRequestId: string;
  deliveryBoyId: string;
  vehicleId: string;
  date: string;
  items: FulfillItemInput[];
  fuelType: string;
  fuelLitres: string;
  fuelAmount: string;
  godownNotes: string;
}

interface DeliveryRequestsClientProps {
  initialRequests: GodownDeliveryRequest[];
  products: ProductItem[];
  userId: string;
  userRole: string;
  initialSelectedDate?: string;
  onProceedToDeparture?: (payload: DepartureHandoffPayload) => void;
}

export function DeliveryRequestsClient({
  initialRequests,
  products,
  userId,
  userRole,
  initialSelectedDate,
  onProceedToDeparture,
}: DeliveryRequestsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Day-wise Calendar filter state
  const todayKey = format(new Date(), "yyyy-MM-dd");
  const [selectedDate, setSelectedDate] = useState<string>(initialSelectedDate || todayKey);
  const [dateFilterMode, setDateFilterMode] = useState<"DAY" | "ALL">("DAY");

  // Active Tab: "APPROVED" (Ready to Load), "FULFILLED" (Completed), "PENDING" (Awaiting Admin)
  const [activeTab, setActiveTab] = useState<"APPROVED" | "FULFILLED" | "PENDING">("APPROVED");
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("deliveryRequests");
  const REQ_TABS = ["APPROVED", "PENDING", "FULFILLED"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, REQ_TABS);

  // Modals
  const [loadingModalRequest, setLoadingModalRequest] = useState<GodownDeliveryRequest | null>(null);
  const [viewDetailsRequest, setViewDetailsRequest] = useState<GodownDeliveryRequest | null>(null);
  const [rejectModalRequest, setRejectModalRequest] = useState<GodownDeliveryRequest | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");

  // Loading Form State
  const [loadItems, setLoadItems] = useState<Array<{ productId: string; productName: string; loadedQty: number }>>([]);
  const [fuelLitres, setFuelLitres] = useState<string>("");
  const [fuelAmount, setFuelAmount] = useState<string>("");
  const [fuelType, setFuelType] = useState<string>("Petrol");
  const [godownNotes, setGodownNotes] = useState<string>("");
  const [formError, setFormError] = useState<string>("");

  const handleApproveRequest = (id: string, deliveryBoyName?: string) => {
    startTransition(async () => {
      const res = await reviewDeliveryCountRequest(id, "APPROVED");
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Request accepted & approved for ${deliveryBoyName || "delivery boy"}! Ready to load.`);
        router.refresh();
      }
    });
  };

  const handleRejectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalRequest) return;
    if (!rejectReason.trim()) {
      toast.error("Please enter a reason for rejecting the request");
      return;
    }
    startTransition(async () => {
      const res = await reviewDeliveryCountRequest(rejectModalRequest.id, "REJECTED", rejectReason.trim());
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success("Delivery request rejected");
        setRejectModalRequest(null);
        setRejectReason("");
        router.refresh();
      }
    });
  };

  const handleBulkApprove = () => {
    if (pendingList.length === 0) return;
    startTransition(async () => {
      const res = await bulkReviewDeliveryCountRequests(pendingList.map((r) => r.id), "APPROVED");
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Successfully accepted all ${pendingList.length} pending requests!`);
        router.refresh();
      }
    });
  };

  const getReqDateKey = (isoDate: string) => {
    try {
      return format(parseISO(isoDate), "yyyy-MM-dd");
    } catch {
      return isoDate.slice(0, 10);
    }
  };

  const dateFilteredRequests =
    dateFilterMode === "ALL"
      ? initialRequests
      : initialRequests.filter((r) => getReqDateKey(r.date) === selectedDate);

  const approvedList = dateFilteredRequests.filter((r) => r.status === "APPROVED");
  const fulfilledList = dateFilteredRequests.filter((r) => r.status === "FULFILLED");
  const pendingList = dateFilteredRequests.filter((r) => r.status === "PENDING");

  const otherDateActiveCount =
    dateFilterMode === "DAY"
      ? initialRequests.filter(
          (r) =>
            getReqDateKey(r.date) !== selectedDate &&
            (r.status === "PENDING" || r.status === "APPROVED")
        ).length
      : 0;

  // Day-wise summary details for selected scope
  const dayTotalLoadedCylinders = fulfilledList.reduce((s, r) => s + (r.totalLoaded ?? r.totalRequested ?? 0), 0);
  const dayTotalRequestedCylinders = dateFilteredRequests.reduce((s, r) => s + (r.totalRequested || 0), 0);
  const dayTotalFuelLitres = fulfilledList.reduce((s, r) => s + (r.fuelLitres || 0), 0);
  const dayTotalFuelAmount = fulfilledList.reduce((s, r) => s + (r.fuelAmount || 0), 0);
  const dayProductTotals = new Map<string, number>();
  for (const r of fulfilledList) {
    const itemsList = r.fulfilledItems && r.fulfilledItems.length > 0
      ? r.fulfilledItems.map((it) => ({ name: it.productName, qty: it.loadedQty }))
      : r.items.map((it) => ({ name: it.productName, qty: it.requestedQty }));
    for (const it of itemsList) {
      dayProductTotals.set(it.name, (dayProductTotals.get(it.name) || 0) + (it.qty || 0));
    }
  }

  const displayedRequests =
    effectiveTab === "APPROVED"
      ? approvedList
      : effectiveTab === "FULFILLED"
      ? fulfilledList
      : pendingList;

  // Open the vehicle loading modal
  const openLoadModal = (req: GodownDeliveryRequest) => {
    setLoadingModalRequest(req);
    // Pre-populate items matching the requested quantities
    setLoadItems(
      req.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        loadedQty: it.requestedQty,
      }))
    );
    setFuelLitres("");
    setFuelAmount("");
    setFuelType(req.deliveryBoy.vehicle?.vehicleType === "Two-Wheeler" ? "Petrol" : "Diesel");
    setGodownNotes("");
    setFormError("");
  };

  const handleLoadedQtyChange = (idx: number, val: number) => {
    const updated = [...loadItems];
    updated[idx] = { ...updated[idx], loadedQty: Math.max(0, val) };
    setLoadItems(updated);
  };

  const handleAddExtraProduct = () => {
    const available = products.find((p) => !loadItems.some((li) => li.productId === p.id));
    const target = available || products[0];
    if (target) {
      setLoadItems([...loadItems, { productId: target.id, productName: target.name, loadedQty: 1 }]);
    }
  };

  const handleRemoveLoadItem = (idx: number) => {
    if (loadItems.length <= 1) return;
    setLoadItems(loadItems.filter((_, i) => i !== idx));
  };

  const handleFulfillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loadingModalRequest) return;
    setFormError("");

    const validItems = loadItems.filter((it) => Number(it.loadedQty) > 0);
    if (validItems.length === 0) {
      setFormError("At least one product must have loaded quantity > 0");
      return;
    }

    const handoffPayload: DepartureHandoffPayload = {
      deliveryRequestId: loadingModalRequest.id,
      deliveryBoyId: loadingModalRequest.deliveryBoy.id,
      vehicleId: loadingModalRequest.deliveryBoy.vehicle?.id || "",
      date: loadingModalRequest.date,
      items: validItems,
      fuelType: fuelType || "Petrol",
      fuelLitres: fuelLitres || "",
      fuelAmount: fuelAmount || "",
      godownNotes: godownNotes || "",
    };

    try {
      sessionStorage.setItem("pending_departure_handoff", JSON.stringify(handoffPayload));
      sessionStorage.removeItem(`dismissed_auto_dep_${loadingModalRequest.id}`);
    } catch {
      // Ignore storage restrictions
    }

    toast.success(`Loaded details shifted to Record Vehicle Departure for ${loadingModalRequest.deliveryBoy.name}`);
    setLoadingModalRequest(null);

    if (onProceedToDeparture) {
      onProceedToDeparture(handoffPayload);
      return;
    }

    const targetPath =
      userRole === "ADMIN"
        ? "/admin/godown?tab=fleet"
        : userRole === "MANAGER"
        ? "/manager/godown?tab=fleet"
        : "/godown-keeper/godown?tab=fleet";
    router.push(targetPath);
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Unified Day-Wise Filter, Header, KPIs & Tab Switcher Card */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3.5" style={{ borderTopColor: "#0D9488", borderTopWidth: "2px" }}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Truck className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Godown Vehicle Loading Dispatch</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Review delivery boy loading requests or dispatch directly from Godown &amp; Fleet.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              Day:
            </span>

            <DateNavigationHeader
              selectedDate={selectedDate}
              onChange={(val) => {
                setSelectedDate(val);
                setDateFilterMode("DAY");
              }}
            />

            <button
              type="button"
              onClick={() => setDateFilterMode("ALL")}
              className={`h-9 px-3 rounded-md text-xs font-semibold border transition cursor-pointer ${
                dateFilterMode === "ALL"
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              All Dates (<span className="font-mono tabular-nums">{initialRequests.length}</span>)
            </button>
          </div>
        </div>

        {otherDateActiveCount > 0 && (
          <button
            type="button"
            onClick={() => setDateFilterMode("ALL")}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer"
          >
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            {otherDateActiveCount} pending/ready on other dates — View All
          </button>
        )}

        {/* Row 2: Unified Segmented Tabs */}
        {!noTabsPermitted && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <PageTabs
              tabs={[
                ...(isTabAllowed("APPROVED")
                  ? [{
                      id: "APPROVED" as const,
                      label: `Ready to Load (${approvedList.length})`,
                      icon: <Truck className="w-4 h-4" />,
                      activeClassName: "text-blue-600 dark:text-blue-400",
                    }]
                  : []),
                ...(isTabAllowed("PENDING")
                  ? [{
                      id: "PENDING" as const,
                      label: `Pending Requests (${pendingList.length})`,
                      icon: <Clock className="w-4 h-4" />,
                      activeClassName: "text-amber-600 dark:text-amber-400",
                    }]
                  : []),
                ...(isTabAllowed("FULFILLED")
                  ? [{
                      id: "FULFILLED" as const,
                      label: `Loaded History (${fulfilledList.length})`,
                      icon: <CheckCircle2 className="w-4 h-4" />,
                      activeClassName: "text-emerald-600 dark:text-emerald-400",
                    }]
                  : []),
              ] as PageTabItem<"APPROVED" | "PENDING" | "FULFILLED">[]}
              activeTab={(effectiveTab ?? "APPROVED") as "APPROVED" | "PENDING" | "FULFILLED"}
              onChange={(id) => setActiveTab(id)}
              rightSlot={
                <div className="flex items-center gap-2">
                  {effectiveTab === "PENDING" && pendingList.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBulkApprove}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Accept All ({pendingList.length})
                    </button>
                  )}
                  <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                    Showing {displayedRequests.length} record{displayedRequests.length !== 1 ? "s" : ""}
                  </span>
                </div>
              }
            />
          </div>
        )}

        {/* Day-Wise Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] font-semibold uppercase text-slate-400 block">
              {dateFilterMode === "DAY" ? format(parseISO(selectedDate), "dd MMM yyyy") : "All Dates"}
            </span>
            <span className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
              {dateFilteredRequests.length} Record{dateFilteredRequests.length !== 1 ? "s" : ""}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60">
            <span className="text-[10px] font-semibold uppercase text-blue-600 dark:text-blue-400 block">Total Requested</span>
            <span className="font-mono tabular-nums text-sm font-bold text-blue-900 dark:text-blue-200">{dayTotalRequestedCylinders} cyls</span>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400 block">Total Loaded</span>
            <span className="font-mono tabular-nums text-sm font-bold text-emerald-900 dark:text-emerald-200">
              {dayTotalLoadedCylinders} cyls ({fulfilledList.length} trips)
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
            <span className="text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-400 block">Fuel Recorded</span>
            <span className="font-mono tabular-nums text-sm font-bold text-amber-900 dark:text-amber-200">
              {dayTotalFuelLitres > 0 ? `${dayTotalFuelLitres.toFixed(1)} L (₹${dayTotalFuelAmount.toFixed(0)})` : "₹0"}
            </span>
          </div>
        </div>

        {dayProductTotals.size > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              {dateFilterMode === "DAY" ? "Loaded this day:" : "Loaded total:"}
            </span>
            {Array.from(dayProductTotals.entries()).map(([pName, qty]) => (
              <span
                key={pName}
                className="px-2 py-0.5 rounded font-mono tabular-nums text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              >
                {pName}: <strong>{qty}</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Tab Content */}
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Vehicle Loading Requests" />
      ) : (
      <>

      {/* Requests List */}
      {displayedRequests.length === 0 ? (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500 dark:text-slate-400">
          <Truck className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {effectiveTab === "APPROVED"
              ? "No count-request vehicles waiting to be loaded"
              : effectiveTab === "FULFILLED"
              ? "No loaded vehicle history found"
              : "No pending requests from delivery boys"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            {effectiveTab === "APPROVED"
              ? "Daily count requests are optional for delivery boys. Any approved requests appear here, or you can load and dispatch vehicles directly from Godown & Fleet."
              : effectiveTab === "PENDING"
              ? "Daily count requests are optional — delivery boys can record deliveries directly without submitting a count request."
              : "Switch tabs to view other records."}
          </p>
          <div className="mt-4">
            <Link
              href={
                userRole === "ADMIN"
                  ? "/admin/godown"
                  : userRole === "MANAGER"
                  ? "/manager/godown"
                  : "/godown-keeper/godown"
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 rounded-md transition"
            >
              <Truck className="w-3.5 h-3.5" /> Open Godown &amp; Fleet
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedRequests.map((req) => {
            const isApproved = req.status === "APPROVED";
            const isFulfilled = req.status === "FULFILLED";

            return (
              <div
                key={req.id}
                className={`bg-white dark:bg-[#0F172A] rounded-lg border p-4 transition flex flex-col justify-between ${
                  isApproved
                    ? "border-blue-300 dark:border-blue-700 border-t-2 border-t-blue-600"
                    : isFulfilled
                    ? "border-emerald-200 dark:border-emerald-800 border-t-2 border-t-emerald-600"
                    : "border-slate-200 dark:border-slate-800 border-t-2 border-t-amber-500"
                }`}
              >
                <div className="space-y-3">
                  {/* Header: Delivery Boy & Vehicle */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 font-bold text-xs">
                        {req.deliveryBoy.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-semibold text-slate-900 dark:text-white text-sm leading-tight">
                            {req.deliveryBoy.name}
                          </h4>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono text-[10px] font-semibold">
                            Trip #{req.tripNumber || 1}
                          </span>
                          {req.isDirectFill && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[10px] font-semibold">
                              Direct Fill
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {req.deliveryBoy.vehicle
                            ? `${req.deliveryBoy.vehicle.vehicleNo} (${req.deliveryBoy.vehicle.vehicleName})`
                            : "No vehicle assigned"}
                        </p>
                      </div>
                    </div>

                    {isApproved && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Ready
                      </span>
                    )}
                    {isFulfilled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                        <Truck className="w-3 h-3" /> Loaded
                      </span>
                    )}
                    {req.status === "PENDING" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                        <Clock className="w-3 h-3" /> Pending
                      </span>
                    )}
                  </div>

                  {/* Delivery Date */}
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>For Date: <strong className="font-mono tabular-nums">{format(parseISO(req.date), "dd MMM yyyy")}</strong></span>
                  </div>

                  {/* Cylinders Requested Breakdown */}
                  <div>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">
                      Requested Load (<span className="font-mono tabular-nums">{req.totalRequested}</span> Total Cylinders)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {req.items.map((it, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                        >
                          {it.productName}: <strong className="ml-1 font-mono tabular-nums text-slate-900 dark:text-white">{it.requestedQty}</strong>
                        </span>
                      ))}
                    </div>
                    {req.notes && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-2 bg-slate-50 dark:bg-slate-900/60 p-2 rounded-md border border-slate-200 dark:border-slate-800">
                        <strong>Delivery Boy Note:</strong> {req.notes}
                      </p>
                    )}
                  </div>

                  {/* Fulfillment / Loaded details if fulfilled */}
                  {isFulfilled && (
                    <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-xs space-y-1">
                      <div className="flex justify-between font-semibold text-emerald-900 dark:text-emerald-200">
                        <span>Total Loaded:</span>
                        <span className="font-mono tabular-nums">{req.totalLoaded} cylinders</span>
                      </div>
                      {req.fuelLitres != null && (
                        <div className="flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                          <Fuel className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            Fueled: <strong className="font-mono tabular-nums">{req.fuelLitres}L</strong> ({req.fuelType || "Fuel"}) <span className="font-mono tabular-nums">₹{req.fuelAmount || 0}</span>
                          </span>
                        </div>
                      )}
                      {req.fulfilledBy && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          By {req.fulfilledBy} on {req.fulfilledAt ? format(parseISO(req.fulfilledAt), "dd MMM, hh:mm a") : ""}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Approval info */}
                  {req.reviewedBy && (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Approved by {req.reviewedBy}
                    </p>
                  )}
                </div>

                {/* Card Action Footer */}
                <div className="pt-3.5 mt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setViewDetailsRequest(req)}
                    className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition border border-slate-200 dark:border-slate-700 cursor-pointer"
                    title="View Request Details"
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  {isApproved && !req.tripLogId && !req.isDirectFill && (
                    <button
                      type="button"
                      onClick={() => openLoadModal(req)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Fill / Load Vehicle
                    </button>
                  )}

                  {isFulfilled && (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Completed
                    </span>
                  )}

                  {req.status === "PENDING" && (
                    req.isDirectFill || req.tripLogId ? (
                      <div className="flex-1 flex items-center justify-end gap-1.5">
                        <span className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 px-2.5 py-1.5 rounded-md">
                          Vehicle Already Loaded · Awaiting Approval
                        </span>
                      </div>
                    ) : (
                      <div className="flex-1 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleApproveRequest(req.id, req.deliveryBoy.name)}
                          disabled={isPending}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition disabled:opacity-50 cursor-pointer"
                          title="Accept / Approve loading request"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => openLoadModal(req)}
                          disabled={isPending}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition disabled:opacity-50 cursor-pointer"
                          title="Accept and load vehicle immediately"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Accept & Load
                        </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectModalRequest(req);
                          setRejectReason("");
                        }}
                        disabled={isPending}
                        className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md transition disabled:opacity-50 cursor-pointer"
                        title="Reject Request"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: Fulfill / Vehicle Loading */}
      {loadingModalRequest && (
        <Modal
          isOpen={true}
          onClose={() => !isPending && setLoadingModalRequest(null)}
          title="Vehicle Loading & Fueling"
        >
          <form onSubmit={handleFulfillSubmit} className="space-y-4 text-xs">
            {/* Delivery Boy & Vehicle Summary */}
            <div className="bg-blue-50 dark:bg-blue-950/30 p-3.5 rounded-lg border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase font-semibold text-blue-700 dark:text-blue-400">Delivery Boy</span>
                <p className="font-semibold text-sm text-slate-900 dark:text-white">{loadingModalRequest.deliveryBoy.name}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                  {loadingModalRequest.deliveryBoy.vehicle
                    ? `${loadingModalRequest.deliveryBoy.vehicle.vehicleNo} · ${loadingModalRequest.deliveryBoy.vehicle.vehicleName}`
                    : "No vehicle assigned"}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-semibold text-blue-700 dark:text-blue-400">Requested Date</span>
                <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {format(parseISO(loadingModalRequest.date), "dd MMM yyyy")}
                </p>
              </div>
            </div>

            {/* Cylinder Loading section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wide">
                  Cylinders Loaded onto Vehicle <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleAddExtraProduct}
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Product
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {loadItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={item.productId}
                      onChange={(e) => {
                        const prod = products.find((p) => p.id === e.target.value);
                        const updated = [...loadItems];
                        updated[idx] = {
                          ...updated[idx],
                          productId: e.target.value,
                          productName: prod?.name || "Product",
                        };
                        setLoadItems(updated);
                      }}
                      className="flex-1 text-xs px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <div className="w-28 relative">
                      <input
                        type="number"
                        min="0"
                        placeholder="Loaded"
                        value={item.loadedQty}
                        onChange={(e) => handleLoadedQtyChange(idx, Number(e.target.value))}
                        className="w-full text-xs font-mono tabular-nums px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md focus:border-blue-600 focus:outline-none text-right pr-7 font-bold text-slate-900 dark:text-white"
                        required
                      />
                      <span className="absolute right-2 top-2 text-[11px] text-slate-400">cyl</span>
                    </div>

                    {loadItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLoadItem(idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="mt-2 text-right text-xs font-semibold text-slate-600 dark:text-slate-300">
                Total Loaded:{" "}
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 text-sm font-bold">
                  {loadItems.reduce((sum, it) => sum + (Number(it.loadedQty) || 0), 0)} cylinders
                </span>
              </div>
            </div>

            {/* Vehicle Fuel Section */}
            <div className="border border-purple-200 dark:border-purple-800/70 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-lg space-y-2.5">
              <div className="flex items-center gap-1.5 text-purple-900 dark:text-purple-200 font-semibold text-xs">
                <Fuel className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>Vehicle Fuel Filling (Optional)</span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Fuel Type</label>
                  <select
                    value={fuelType}
                    onChange={(e) => setFuelType(e.target.value)}
                    className="w-full text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-purple-600 focus:outline-none"
                  >
                    <option value="Petrol">Petrol</option>
                    <option value="Diesel">Diesel</option>
                    <option value="CNG">CNG</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Litres</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 5.5"
                    value={fuelLitres}
                    onChange={(e) => setFuelLitres(e.target.value)}
                    className="w-full text-xs font-mono tabular-nums px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-purple-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 550"
                    value={fuelAmount}
                    onChange={(e) => setFuelAmount(e.target.value)}
                    className="w-full text-xs font-mono tabular-nums px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-purple-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Godown Loading Remarks (Optional)
              </label>
              <textarea
                rows={2}
                value={godownNotes}
                onChange={(e) => setGodownNotes(e.target.value)}
                placeholder="e.g. Full load loaded, vehicle tire pressure checked..."
                className="w-full text-xs px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md focus:border-blue-600 focus:outline-none"
              />
            </div>

            {formError && (
              <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {formError}
              </div>
            )}

            {/* Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setLoadingModalRequest(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Confirming...
                  </>
                ) : (
                  <>
                    <Truck className="w-3.5 h-3.5" /> Confirm Vehicle Loaded &amp; Dispatched
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: View Details */}
      {viewDetailsRequest && (
        <Modal
          isOpen={true}
          onClose={() => setViewDetailsRequest(null)}
          title="Delivery Load Details"
        >
          <div className="space-y-4 text-xs">
            <div className="flex justify-between items-start pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-semibold text-sm text-slate-900 dark:text-white">{viewDetailsRequest.deliveryBoy.name}</p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {viewDetailsRequest.deliveryBoy.vehicle
                    ? `${viewDetailsRequest.deliveryBoy.vehicle.vehicleNo} (${viewDetailsRequest.deliveryBoy.vehicle.vehicleName})`
                    : "No vehicle assigned"}
                </p>
                <p className="font-mono tabular-nums text-xs text-slate-400 mt-0.5">
                  Requested Date: {format(parseISO(viewDetailsRequest.date), "dd MMMM yyyy")}
                </p>
              </div>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                {viewDetailsRequest.status}
              </span>
            </div>

            <div>
              <h4 className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-2">
                Requested Products ({viewDetailsRequest.totalRequested} Total)
              </h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                {viewDetailsRequest.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between px-3 py-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{it.productName}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{it.requestedQty} cyl</span>
                  </div>
                ))}
              </div>
            </div>

            {viewDetailsRequest.status === "FULFILLED" && (
              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-emerald-900 dark:text-emerald-200">
                  <span>Actual Cylinders Loaded</span>
                  <span className="font-mono tabular-nums">{viewDetailsRequest.totalLoaded} cylinders</span>
                </div>

                {viewDetailsRequest.fulfilledItems && (
                  <div className="bg-white dark:bg-[#0F172A] rounded-md border border-emerald-200 dark:border-emerald-800 divide-y divide-emerald-200 dark:divide-slate-800">
                    {viewDetailsRequest.fulfilledItems.map((fit, idx) => (
                      <div key={idx} className="flex justify-between px-2.5 py-1.5 text-slate-800 dark:text-slate-200">
                        <span>{fit.productName}</span>
                        <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{fit.loadedQty} loaded</strong>
                      </div>
                    ))}
                  </div>
                )}

                {viewDetailsRequest.fuelLitres != null && (
                  <p className="text-emerald-900 dark:text-emerald-200">
                    Vehicle Fuel: <strong className="font-mono tabular-nums">{viewDetailsRequest.fuelLitres} Litres</strong> ({viewDetailsRequest.fuelType || "Fuel"}) - <span className="font-mono tabular-nums">₹{viewDetailsRequest.fuelAmount || 0}</span>
                  </p>
                )}

                {viewDetailsRequest.fulfilledBy && (
                  <p className="text-emerald-800 dark:text-emerald-300">
                    Loaded by: <strong>{viewDetailsRequest.fulfilledBy}</strong> on{" "}
                    {viewDetailsRequest.fulfilledAt ? format(parseISO(viewDetailsRequest.fulfilledAt), "dd MMM yyyy, hh:mm a") : ""}
                  </p>
                )}

                {viewDetailsRequest.godownNotes && (
                  <p className="text-emerald-800 dark:text-emerald-300">
                    Godown Notes: {viewDetailsRequest.godownNotes}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewDetailsRequest(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
      {/* MODAL: Reject Request */}
      {rejectModalRequest && (
        <Modal
          isOpen={true}
          onClose={() => !isPending && setRejectModalRequest(null)}
          title="Reject Delivery Loading Request"
        >
          <form onSubmit={handleRejectSubmit} className="space-y-4 text-xs">
            <div className="bg-rose-50 dark:bg-rose-950/40 p-3.5 rounded-lg border border-rose-200 dark:border-rose-800">
              <p className="font-semibold text-rose-950 dark:text-rose-200 text-sm">
                Reject request from {rejectModalRequest.deliveryBoy.name}?
              </p>
              <p className="text-xs font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-0.5">
                Total requested: {rejectModalRequest.totalRequested} cylinders
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Reason for Rejection <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Stock shortage at godown, vehicle under maintenance, etc."
                rows={3}
                required
                className="w-full text-xs p-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRejectModalRequest(null)}
                disabled={isPending}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending || !rejectReason.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "Rejecting..." : "Confirm Reject"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      </>
      )}
    </div>
  );
}
