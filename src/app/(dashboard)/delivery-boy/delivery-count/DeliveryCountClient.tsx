"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ClipboardCheck, Clock, CheckCircle2, XCircle, Truck, Fuel,
  Plus, Trash2, AlertCircle, Calendar, FileText, ChevronRight,
  Eye, RefreshCw, X
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  submitDeliveryCountRequest,
  cancelDeliveryCountRequest,
} from "@/app/actions/delivery-count-requests";

interface ProductItem {
  id: string;
  name: string;
  isCylinder: boolean;
}

export interface SerializedDeliveryCountRequest {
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
  createdAt: string;
}

interface DeliveryCountClientProps {
  products: ProductItem[];
  initialRequests: SerializedDeliveryCountRequest[];
  userId: string;
  assignedVehicle: {
    id: string;
    vehicleNo: string;
    vehicleName: string;
    vehicleType: string;
  } | null;
}

export function DeliveryCountClient({
  products,
  initialRequests,
  userId,
  assignedVehicle,
}: DeliveryCountClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const confirm = useConfirm();

  // Check if a request already exists for today
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const hasTodayRequest = initialRequests.some(
    (r) => format(new Date(r.date), "yyyy-MM-dd") === todayStr
  );

  // Form State — show count request screen first if none submitted today
  const [isCreateOpen, setIsCreateOpen] = useState(!hasTodayRequest);
  const [requestDate, setRequestDate] = useState(todayStr);
  const [requestItems, setRequestItems] = useState<Array<{ productId: string; requestedQty: number }>>([
    { productId: products[0]?.id || "", requestedQty: 10 },
  ]);
  const [requestNotes, setRequestNotes] = useState("");
  const [formError, setFormError] = useState("");

  const handleCancelScreen = () => {
    try {
      sessionStorage.setItem(`skip_count_req_${userId}_${todayStr}`, "1");
    } catch {
      // Ignore storage restrictions
    }
    setIsCreateOpen(false);
    if (!hasTodayRequest) {
      router.push("/delivery-boy/my-deliveries");
    }
  };

  // Details Modal State
  const [selectedRequest, setSelectedRequest] = useState<SerializedDeliveryCountRequest | null>(null);

  // Tab filter
  const [filterTab, setFilterTab] = useState<"ALL" | "PENDING" | "APPROVED" | "FULFILLED" | "REJECTED">("ALL");

  const filteredRequests = initialRequests.filter((req) => {
    if (filterTab === "ALL") return true;
    return req.status === filterTab;
  });

  // KPI counters
  const counts = {
    pending: initialRequests.filter((r) => r.status === "PENDING").length,
    approved: initialRequests.filter((r) => r.status === "APPROVED").length,
    fulfilled: initialRequests.filter((r) => r.status === "FULFILLED").length,
    rejected: initialRequests.filter((r) => r.status === "REJECTED").length,
  };

  const handleAddItem = () => {
    const available = products.find((p) => !requestItems.some((ri) => ri.productId === p.id));
    if (available) {
      setRequestItems([...requestItems, { productId: available.id, requestedQty: 5 }]);
    } else {
      setRequestItems([...requestItems, { productId: products[0]?.id || "", requestedQty: 5 }]);
    }
  };

  const handleRemoveItem = (index: number) => {
    if (requestItems.length <= 1) return;
    setRequestItems(requestItems.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: "productId" | "requestedQty", val: any) => {
    const updated = [...requestItems];
    updated[index] = { ...updated[index], [field]: val };
    setRequestItems(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const itemsToSubmit = requestItems
      .filter((it) => Number(it.requestedQty) > 0)
      .map((it) => {
        const prod = products.find((p) => p.id === it.productId);
        return {
          productId: it.productId,
          productName: prod?.name || "Product",
          requestedQty: Number(it.requestedQty),
        };
      });

    if (itemsToSubmit.length === 0) {
      setFormError("Please enter valid quantities for at least one cylinder product");
      return;
    }

    startTransition(async () => {
      const res = await submitDeliveryCountRequest({
        date: requestDate,
        items: itemsToSubmit,
        notes: requestNotes,
      });

      if (res.error) {
        setFormError(res.error);
      } else {
        setIsCreateOpen(false);
        setRequestNotes("");
        setRequestItems([{ productId: products[0]?.id || "", requestedQty: 10 }]);
        router.refresh();
      }
    });
  };

  const handleCancelRequest = async (id: string) => {
    const ok = await confirm({
      title: "Cancel Delivery Count Request",
      message: "Are you sure you want to cancel this delivery count request?",
      confirmText: "Cancel Request",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await cancelDeliveryCountRequest(id);
      if (res.error) {
        alert(res.error);
      } else {
        if (selectedRequest?.id === id) setSelectedRequest(null);
        router.refresh();
      }
    });
  };

  const getStatusBadge = (status: SerializedDeliveryCountRequest["status"]) => {
    switch (status) {
      case "PENDING":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <Clock className="w-3 h-3" /> Pending Approval
          </span>
        );
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <CheckCircle2 className="w-3 h-3" /> Approved · Waiting for Godown
          </span>
        );
      case "FULFILLED":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <Truck className="w-3 h-3" /> Vehicle Loaded &amp; Filled
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <XCircle className="w-3 h-3" /> Rejected
          </span>
        );
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Top Action Strip / Vehicle Info */}
      <div
        className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ borderTopColor: "#2563EB", borderTopWidth: "2px" }}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Truck className="w-4.5 h-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                {assignedVehicle
                  ? `${assignedVehicle.vehicleNo} (${assignedVehicle.vehicleName})`
                  : "Daily Count Request"}
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                Optional
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
              {assignedVehicle
                ? `Vehicle Type: ${assignedVehicle.vehicleType}. Daily count request is optional. Submit your required cylinder count if you need Godown loading approval, or cancel to proceed directly to deliveries.`
                : "Daily count request is optional. Submit a cylinder count if you want Godown loading approval, or proceed directly to My Deliveries."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-md transition self-start sm:self-auto shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {hasTodayRequest ? "Request Next Trip / Extra Load" : "Request Today's Load"}
        </button>
      </div>

      {/* Inline Daily Count Request Screen */}
      {isCreateOpen && (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Request Daily Delivery Load (Optional)</h3>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Not Compulsory</span>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date for Delivery Load <span className="text-rose-500">*</span>
              </label>
              <CalendarPicker
                value={requestDate}
                onChange={setRequestDate}
                clearable={false}
                className="w-full sm:w-64"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Products &amp; Cylinder Count <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Product
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {requestItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={item.productId}
                      onChange={(e) => handleItemChange(idx, "productId", e.target.value)}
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
                        min="1"
                        placeholder="Qty"
                        value={item.requestedQty}
                        onChange={(e) => handleItemChange(idx, "requestedQty", e.target.value)}
                        className="w-full text-xs font-mono tabular-nums font-bold px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md focus:border-blue-600 focus:outline-none text-right pr-8"
                        required
                      />
                      <span className="absolute right-2.5 top-2 text-[11px] text-slate-400">cyl</span>
                    </div>

                    {requestItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="mt-2 text-right text-xs font-semibold text-slate-600 dark:text-slate-300">
                Total Requested:{" "}
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 text-sm font-bold">
                  {requestItems.reduce((sum, it) => sum + (Number(it.requestedQty) || 0), 0)} cylinders
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Notes or Special Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={requestNotes}
                onChange={(e) => setRequestNotes(e.target.value)}
                placeholder="e.g. Extra cylinders for commercial route, morning urgent load..."
                className="w-full text-xs px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md focus:border-blue-600 focus:outline-none"
              />
            </div>

            {formError && (
              <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {formError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isPending}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Submitting...
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="w-3.5 h-3.5" /> Submit Request
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Clear optional message & Cancel button directly below the request screen */}
          <div className="mx-4 mb-4 p-3.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-100">
                <p className="font-semibold">Daily count request is optional (not compulsory)</p>
                <p className="text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                  You do not need to submit a daily count request to deliver cylinders. Click <strong>Cancel</strong> below to skip and go directly to My Deliveries.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={handleCancelScreen}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition shrink-0 self-start sm:self-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        </div>
      )}

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilterTab("PENDING")}
          className={`p-3.5 rounded-lg border text-left transition cursor-pointer border-t-2 border-t-amber-500 ${
            filterTab === "PENDING"
              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700"
              : "bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pending Approval</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{counts.pending}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab("APPROVED")}
          className={`p-3.5 rounded-lg border text-left transition cursor-pointer border-t-2 border-t-blue-600 ${
            filterTab === "APPROVED"
              ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-300 dark:border-blue-700"
              : "bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Approved by Admin</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{counts.approved}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab("FULFILLED")}
          className={`p-3.5 rounded-lg border text-left transition cursor-pointer border-t-2 border-t-emerald-600 ${
            filterTab === "FULFILLED"
              ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700"
              : "bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Loaded by Godown</span>
            <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{counts.fulfilled}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab("REJECTED")}
          className={`p-3.5 rounded-lg border text-left transition cursor-pointer border-t-2 border-t-rose-600 ${
            filterTab === "REJECTED"
              ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700"
              : "bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Rejected</span>
            <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{counts.rejected}</div>
        </button>
      </div>

      {/* Filter Tabs & Search Header */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="inline-flex gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-x-auto">
            {(["ALL", "PENDING", "APPROVED", "FULFILLED", "REJECTED"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterTab(tab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap cursor-pointer ${
                  filterTab === tab
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {tab === "ALL" ? "All Requests" : tab.charAt(0) + tab.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 font-medium">
            Showing {filteredRequests.length} record{filteredRequests.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Requests List */}
        {filteredRequests.length === 0 ? (
          <div className="py-12 text-center text-slate-500 dark:text-slate-400">
            <ClipboardCheck className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600 mb-2.5" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No requests found</p>
            <p className="text-xs text-slate-400 mt-1">
              {filterTab === "ALL"
                ? "Click 'Request Today's Load' above to submit your cylinder count."
                : `No requests with status ${filterTab}.`}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white text-sm">
                      {format(new Date(req.date), "EEE, dd MMM yyyy")}
                    </span>
                    <span className="px-2 py-0.5 rounded font-mono text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      Trip #{req.tripNumber || 1}
                    </span>
                    {req.isDirectFill && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                        Direct Godown Fill
                      </span>
                    )}
                    {getStatusBadge(req.status)}
                    <span className="font-mono tabular-nums text-xs text-slate-400">
                      Submitted at {format(new Date(req.createdAt), "hh:mm a")}
                    </span>
                  </div>

                  {/* Products summary badge pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Requested:</span>
                    {req.items.map((it, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium border border-slate-200 dark:border-slate-700"
                      >
                        {it.productName}: <strong className="ml-1 font-mono tabular-nums">{it.requestedQty}</strong>
                      </span>
                    ))}
                    <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 font-semibold ml-1">
                      (Total: {req.totalRequested} cyl)
                    </span>
                  </div>

                  {/* If fulfilled, show fulfillment pill */}
                  {req.status === "FULFILLED" && (
                    <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium bg-emerald-50/80 dark:bg-emerald-950/30 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800 w-fit">
                      <Truck className="w-3.5 h-3.5" />
                      <span>
                        Loaded: <strong className="font-mono tabular-nums">{req.totalLoaded}</strong> cylinders by {req.fulfilledBy || "Godown"}
                        {req.fuelLitres ? ` · Fueled: ${req.fuelLitres}L (${req.fuelType || "Fuel"}) ₹${req.fuelAmount || 0}` : ""}
                      </span>
                    </div>
                  )}

                  {/* If rejected, show reason */}
                  {req.status === "REJECTED" && req.reviewNote && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1 font-medium">
                      <XCircle className="w-3.5 h-3.5 shrink-0" /> Reason: {req.reviewNote}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  <button
                    type="button"
                    onClick={() => setSelectedRequest(req)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Details
                  </button>

                  {req.status === "PENDING" && (
                    <button
                      type="button"
                      onClick={() => handleCancelRequest(req.id)}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 rounded-md transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: View Details */}
      {selectedRequest && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedRequest(null)}
          title="Delivery Load Request Details"
        >
          <div className="space-y-4 text-xs">
            {/* Header info */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Delivery Date</span>
                <p className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-white">
                  {format(new Date(selectedRequest.date), "EEEE, dd MMMM yyyy")}
                </p>
              </div>
              {getStatusBadge(selectedRequest.status)}
            </div>

            {/* Requested Items */}
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Requested Cylinders (<span className="font-mono tabular-nums">{selectedRequest.totalRequested}</span> Total)
              </h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                {selectedRequest.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between items-center px-3 py-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{it.productName}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{it.requestedQty} cyl</span>
                  </div>
                ))}
              </div>
              {selectedRequest.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 bg-slate-50 dark:bg-slate-900/60 p-2 rounded-md border border-slate-200 dark:border-slate-800">
                  <strong>Notes:</strong> {selectedRequest.notes}
                </p>
              )}
            </div>

            {/* Approval Info */}
            <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Approval Status
              </h4>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Status: <strong className="text-slate-900 dark:text-white">{selectedRequest.status}</strong>
              </p>
              {selectedRequest.reviewedBy && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Reviewed by: <strong className="text-slate-800 dark:text-slate-200">{selectedRequest.reviewedBy}</strong> on{" "}
                  {selectedRequest.reviewedAt ? format(new Date(selectedRequest.reviewedAt), "dd MMM yyyy, hh:mm a") : ""}
                </p>
              )}
              {selectedRequest.reviewNote && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Reviewer Note: <em>{selectedRequest.reviewNote}</em>
                </p>
              )}
            </div>

            {/* Fulfilled / Godown Loading Info */}
            {selectedRequest.status === "FULFILLED" && (
              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5" /> Godown Vehicle Loading
                  </h4>
                  <span className="font-mono tabular-nums text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Total Loaded: {selectedRequest.totalLoaded} cyl
                  </span>
                </div>

                {selectedRequest.fulfilledItems && (
                  <div className="border border-emerald-200 dark:border-emerald-800 rounded-md divide-y divide-emerald-200 dark:divide-slate-800 bg-white dark:bg-[#0F172A]">
                    {selectedRequest.fulfilledItems.map((fit, idx) => (
                      <div key={idx} className="flex justify-between items-center px-2.5 py-1.5 text-xs">
                        <span className="text-slate-700 dark:text-slate-300">{fit.productName}</span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{fit.loadedQty} loaded</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Fuel Info */}
                {(selectedRequest.fuelLitres != null || selectedRequest.fuelAmount != null) && (
                  <div className="flex items-center gap-4 text-xs text-emerald-900 dark:text-emerald-200 bg-emerald-100/60 dark:bg-emerald-900/40 p-2 rounded">
                    <div className="flex items-center gap-1">
                      <Fuel className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>
                        Fuel: <strong className="font-mono tabular-nums">{selectedRequest.fuelLitres || 0} Litres</strong> ({selectedRequest.fuelType || "Petrol"})
                      </span>
                    </div>
                    {selectedRequest.fuelAmount && (
                      <div>
                        Amount: <strong className="font-mono tabular-nums">₹{selectedRequest.fuelAmount.toFixed(2)}</strong>
                      </div>
                    )}
                  </div>
                )}

                {selectedRequest.fulfilledBy && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">
                    Loaded by: <strong>{selectedRequest.fulfilledBy}</strong> on{" "}
                    {selectedRequest.fulfilledAt ? format(new Date(selectedRequest.fulfilledAt), "dd MMM yyyy, hh:mm a") : ""}
                  </p>
                )}

                {selectedRequest.godownNotes && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">
                    Godown Notes: {selectedRequest.godownNotes}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedRequest(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
