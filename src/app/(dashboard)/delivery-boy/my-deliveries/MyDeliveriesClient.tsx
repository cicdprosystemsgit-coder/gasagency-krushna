"use client";

import { useState, useTransition, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import { ErpMiniStatTile } from "@/components/dashboard/DashboardErpPrimitives";
import { formatCurrency } from "@/lib/utils";
import {
  Plus, Truck, Package, Wallet, Users, Hash, Search,
  CheckCircle2, XCircle, ChevronRight, ChevronLeft, User,
  Building2, Phone, MapPin, FileText, Cylinder, IndianRupee,
  Barcode, RotateCcw, Clock, CalendarDays, CreditCard,
  AlertCircle, Check, Camera, UploadCloud, Loader2, Eye, X,
  ClipboardCheck, Trash2, QrCode, ShieldCheck,
} from "lucide-react";
import { createDeliveryRecord, createMultipleDeliveryRecords } from "@/app/actions/deliveries";
import { confirmUpiPaymentRequest, createUpiPaymentRequest, cancelUpiPaymentRequest } from "@/app/actions/upi-payments";
import { UpiQrCode } from "@/components/ui/UpiQrCode";
import type { UpiAccountSelectionResult } from "@/lib/upi-accounts";
import { submitDeliveryCountRequest } from "@/app/actions/delivery-count-requests";
import { CalendarPicker } from "@/components/ui/CalendarPicker";
import { useLocation } from "@/hooks/useLocation";
import { LocationStatusCard } from "@/components/ui/GpsStatusBox";
import { compressImage } from "@/lib/imageCompression";
import { getPhotoDisplayUrl, getPhotoFullResUrl } from "@/lib/photo-utils";
import { PhotoPreviewModal } from "@/components/ui/PhotoPreviewModal";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  type: "DOMESTIC" | "COMMERCIAL";
  customerCode: string | null;
  contactPerson: string | null;
  businessType: string | null;
}

export interface ProductRecord {
  id: string;
  name: string;
  saleRate: number;
  isCylinder?: boolean;
}

export interface DeliveryRecord {
  id: string;
  date: string;
  createdAt: string;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  cashCollected: number;
  paymentMode: string;
  creditAmount: number;
  pendingAmount?: number;
  status: string;
  customer: { name: string; phone: string; address: string | null; type: string; customerCode: string | null };
  product: { name: string; saleRate: number };
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  deliveryAccuracy?: number | null;
  utrNo?: string | null;
  upiAccount?: { id: string; label: string; upiId: string } | null;
}

interface AssignedVehicle {
  vehicleNo: string;
  vehicleName: string;
  vehicleType: string;
}

export interface TodayTrip {
  departureTime: string | null;
  returnTime: string | null;
  tripStatus: string;
  cylindersLoaded?: number;
  items?: Array<{ productId: string; productName?: string; loaded: number }> | null;
}

interface Props {
  initialDeliveries: DeliveryRecord[];
  customers: CustomerRecord[];
  products: ProductRecord[];
  userId: string;
  userName?: string;
  assignedVehicle?: AssignedVehicle | null;
  todayTrip?: TodayTrip | null;
  upiSelection?: UpiAccountSelectionResult;
  todayCountRequest?: {
    id: string;
    status: string;
    totalRequested: number;
    totalLoaded: number | null;
    items?: Array<{ productId: string; productName?: string; requestedQty: number }> | null;
    fulfilledItems?: Array<{ productId: string; productName?: string; loadedQty: number }> | null;
  } | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayStr() { return new Date().toISOString().slice(0, 10); }

function isToday(iso: string) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

const inputCls =
  "w-full px-3 py-2 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20";
const inputSty: React.CSSProperties = {};
const labelCls = "block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5";
const labelSty: React.CSSProperties = {};

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepIndicator({ step }: { step: 1 | 2 | 3 }) {
  const steps = ["Find Customer", "Delivery Details", "Review & Confirm"];
  return (
    <div className="flex items-center gap-0 mb-5">
      {steps.map((label, i) => {
        const num = i + 1;
        const done = step > num;
        const active = step === num;
        return (
          <div key={num} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-mono font-bold transition-colors ${
                  done
                    ? "bg-emerald-600 text-white"
                    : active
                    ? "bg-blue-600 text-white"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : num}
              </div>
              <span
                className={`text-[10px] font-medium whitespace-nowrap ${
                  active
                    ? "text-blue-600 dark:text-blue-400"
                    : done
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {label}
              </span>
            </div>
            {i < 2 && (
              <div
                className={`flex-1 h-0.5 mx-2 mb-4 ${
                  step > num ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-800"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Customer Card ────────────────────────────────────────────────────────────

function highlightMatch(text: string | null | undefined, query: string) {
  if (!text) return text ?? "";
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const idx = lower.indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-amber-200 text-amber-950 font-semibold px-0.5 rounded-xs">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function CustomerCard({
  c,
  selected,
  onClick,
  highlightQuery,
  isExact,
  sourceBadge,
}: {
  c: CustomerRecord;
  selected?: boolean;
  onClick?: () => void;
  highlightQuery?: string;
  isExact?: boolean;
  sourceBadge?: string;
}) {
  const isDomestic = c.type === "DOMESTIC";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-lg p-3.5 transition-colors relative border ${
        selected
          ? "border-2 border-blue-600 bg-blue-50/70 dark:bg-blue-950/40"
          : isExact
          ? "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 ring-2 ring-emerald-500/40"
          : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900"
      } ${onClick ? "cursor-pointer" : "cursor-default"}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-9 h-9 rounded-md flex items-center justify-center font-bold text-xs text-white flex-shrink-0 ${
            isDomestic ? "bg-blue-600" : "bg-violet-600"
          }`}
        >
          {c.name.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              {highlightQuery ? highlightMatch(c.name, highlightQuery) : c.name}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                isDomestic
                  ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                  : "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300"
              }`}
            >
              {isDomestic ? <User className="w-2.5 h-2.5" /> : <Building2 className="w-2.5 h-2.5" />}
              {isDomestic ? "Regular" : "Commercial"}
            </span>
            {isExact && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800/60">
                <Check className="w-2.5 h-2.5" /> Exact Match
              </span>
            )}
            {sourceBadge && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {sourceBadge}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            <span className="flex items-center gap-1 text-xs font-mono text-slate-600 dark:text-slate-400">
              <Phone className="w-3 h-3" />
              {highlightQuery ? highlightMatch(c.phone, highlightQuery) : c.phone}
            </span>
            {c.customerCode && (
              <span className="flex items-center gap-1 text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                <Hash className="w-3 h-3" />
                {highlightQuery ? highlightMatch(c.customerCode, highlightQuery) : c.customerCode}
              </span>
            )}
            {!isDomestic && c.contactPerson && (
              <span className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                <User className="w-3 h-3" />{c.contactPerson}
              </span>
            )}
            {!isDomestic && c.businessType && (
              <span className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                <Building2 className="w-3 h-3" />{c.businessType}
              </span>
            )}
          </div>
          {c.address && (
            <div className="flex items-center gap-1 mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
              <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
              <span className="truncate">{c.address}</span>
            </div>
          )}
        </div>
        {selected ? (
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-blue-600 dark:text-blue-400" />
        ) : isExact ? (
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/50 px-2 py-1 rounded-md hidden sm:inline-block">
            Press Enter ↵
          </span>
        ) : null}
      </div>
    </button>
  );
}

// ─── Step 1: Find Customer (High Performance Instant Search) ─────────────────

function Step1FindCustomer({
  customers,
  selectedCustomers,
  onChangeSelected,
  multiSelectMode,
  onChangeMultiMode,
}: {
  customers: CustomerRecord[];
  selectedCustomers: CustomerRecord[];
  onChangeSelected: (next: CustomerRecord[]) => void;
  multiSelectMode: boolean;
  onChangeMultiMode: (multi: boolean) => void;
}) {
  const [connNo, setConnNo] = useState("");
  const [nameQuery, setNameQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"conn" | "name">("conn");
  const [serverResults, setServerResults] = useState<CustomerRecord[]>([]);
  const [isSearchingServer, setIsSearchingServer] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = !multiSelectMode ? (selectedCustomers[0] ?? null) : null;
  const selectedIds = useMemo(() => new Set(selectedCustomers.map((c) => c.id)), [selectedCustomers]);

  const handleToggleCustomer = (cust: CustomerRecord, clearQueryAfterAdd = false) => {
    if (!multiSelectMode) {
      onChangeSelected(cust ? [cust] : []);
      return;
    }
    const exists = selectedIds.has(cust.id);
    if (exists) {
      onChangeSelected(selectedCustomers.filter((c) => c.id !== cust.id));
    } else {
      onChangeSelected([...selectedCustomers, cust]);
      if (clearQueryAfterAdd) {
        if (searchMode === "conn") setConnNo("");
        else setNameQuery("");
        setServerResults([]);
        inputRef.current?.focus();
      }
    }
  };

  useEffect(() => { inputRef.current?.focus(); }, [searchMode, multiSelectMode]);

  // Pre-index customers in memory for 0ms sub-millisecond filtering
  const indexedCustomers = useMemo(() => {
    return customers.map((c) => ({
      raw: c,
      cleanCode: (c.customerCode || "").toLowerCase().replace(/[\s\-_]/g, ""),
      rawCode: (c.customerCode || "").toLowerCase(),
      cleanPhone: (c.phone || "").replace(/[\s\-+()]/g, ""),
      lowerName: (c.name || "").toLowerCase(),
      lowerContact: (c.contactPerson || "").toLowerCase(),
      lowerAddress: (c.address || "").toLowerCase(),
    }));
  }, [customers]);

  // Instant in-memory search for Connection Number tab
  const { connResults, connExactMatch, connTotalMatches } = useMemo(() => {
    const q = connNo.trim().toLowerCase();
    if (!q) return { connResults: [], connExactMatch: null, connTotalMatches: 0 };
    const cleanQ = q.replace(/[\s\-_]/g, "");

    const scored: { customer: CustomerRecord; score: number }[] = [];
    let exact: CustomerRecord | null = null;

    for (const item of indexedCustomers) {
      let score = 0;
      // 1. Exact match on customer code
      if (item.rawCode === q || item.cleanCode === cleanQ) {
        score = 1000;
        exact = item.raw;
      }
      // 2. Starts with customer code
      else if (item.rawCode.startsWith(q) || item.cleanCode.startsWith(cleanQ)) {
        score = 500;
      }
      // 3. Substring of customer code
      else if (item.rawCode.includes(q) || item.cleanCode.includes(cleanQ)) {
        score = 200;
      }
      // 4. Exact match on phone number
      else if (item.cleanPhone === cleanQ) {
        score = 800;
        if (!exact) exact = item.raw;
      }
      // 5. Phone starts with or contains
      else if (cleanQ.length >= 3 && item.cleanPhone.includes(cleanQ)) {
        score = 150;
      }
      // 6. Name match if typed letters in connection number box
      else if (q.length >= 2 && item.lowerName.includes(q)) {
        score = 100;
      }

      if (score > 0) {
        scored.push({ customer: item.raw, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return {
      connResults: scored.slice(0, 10).map((s) => s.customer),
      connExactMatch: exact,
      connTotalMatches: scored.length,
    };
  }, [connNo, indexedCustomers]);

  // Instant in-memory search for Name / Phone tab
  const { nameResults, nameExactMatch, nameTotalMatches } = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    if (!q) return { nameResults: [], nameExactMatch: null, nameTotalMatches: 0 };
    const cleanQ = q.replace(/[\s\-_]/g, "");

    const scored: { customer: CustomerRecord; score: number }[] = [];
    let exact: CustomerRecord | null = null;

    for (const item of indexedCustomers) {
      let score = 0;
      // 1. Exact match on name or phone
      if (item.lowerName === q || item.cleanPhone === cleanQ) {
        score = 1000;
        exact = item.raw;
      }
      // 2. Name starts with query
      else if (item.lowerName.startsWith(q)) {
        score = 600;
      }
      // 3. Phone starts with or contains
      else if (cleanQ.length >= 2 && item.cleanPhone.includes(cleanQ)) {
        score = 500;
      }
      // 4. Customer code match
      else if (item.cleanCode.includes(cleanQ)) {
        score = 400;
      }
      // 5. Name contains query
      else if (item.lowerName.includes(q)) {
        score = 300;
      }
      // 6. Contact person or address
      else if (item.lowerContact.includes(q) || item.lowerAddress.includes(q)) {
        score = 150;
      }

      if (score > 0) {
        scored.push({ customer: item.raw, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return {
      nameResults: scored.slice(0, 10).map((s) => s.customer),
      nameExactMatch: exact,
      nameTotalMatches: scored.length,
    };
  }, [nameQuery, indexedCustomers]);

  // Live Server Fallback Lookup (runs only if query is typed but 0 local matches found)
  useEffect(() => {
    const activeQ = (searchMode === "conn" ? connNo : nameQuery).trim();
    const localCount = searchMode === "conn" ? connResults.length : nameResults.length;

    if (activeQ.length < 2 || localCount > 0) {
      setServerResults([]);
      setIsSearchingServer(false);
      return;
    }

    let isMounted = true;
    setIsSearchingServer(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/delivery-boy/search-customer?q=${encodeURIComponent(activeQ)}`);
        if (!res.ok) throw new Error("Search failed");
        const data = await res.json();
        if (isMounted) {
          setServerResults(data.customers || []);
        }
      } catch (err) {
        console.error("Live customer search error:", err);
      } finally {
        if (isMounted) setIsSearchingServer(false);
      }
    }, 200);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [connNo, nameQuery, searchMode, connResults.length, nameResults.length]);

  const activeQuery = searchMode === "conn" ? connNo.trim() : nameQuery.trim();
  const isServerSource = (searchMode === "conn" ? connResults.length : nameResults.length) === 0 && serverResults.length > 0;
  const activeResults = searchMode === "conn"
    ? (connResults.length > 0 ? connResults : serverResults)
    : (nameResults.length > 0 ? nameResults : serverResults);
  const totalMatches = searchMode === "conn" ? connTotalMatches : nameTotalMatches;
  const exactMatch = searchMode === "conn" ? connExactMatch : nameExactMatch;

  // Handle Enter Key for instant 1-tap confirmation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (exactMatch) {
        handleToggleCustomer(exactMatch, true);
      } else if (activeResults.length > 0) {
        handleToggleCustomer(activeResults[0], true);
      }
    }
  };

  return (
    <div>
      <StepIndicator step={1} />

      {/* Mode toggle + Single / Multiple Customer Selection Toggle */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSearchMode("conn")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
              searchMode === "conn"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Barcode className="w-3.5 h-3.5" /> Connection No.
          </button>
          <button
            type="button"
            onClick={() => setSearchMode("name")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
              searchMode === "name"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Search className="w-3.5 h-3.5" /> Name / Phone
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeQuery && (
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              Instant Search
            </span>
          )}

          {/* Single vs Multiple Customer Toggle */}
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60">
            <button
              type="button"
              onClick={() => {
                onChangeMultiMode(false);
                if (selectedCustomers.length > 1) {
                  onChangeSelected([selectedCustomers[0]]);
                }
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                !multiSelectMode
                  ? "bg-blue-600 text-white"
                  : "text-blue-700 dark:text-blue-300 hover:bg-blue-100/60 dark:hover:bg-blue-900/40"
              }`}
            >
              <User className="w-3 h-3" /> Single
            </button>
            <button
              type="button"
              onClick={() => onChangeMultiMode(true)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                multiSelectMode
                  ? "bg-blue-600 text-white"
                  : "text-blue-700 dark:text-blue-300 hover:bg-blue-100/60 dark:hover:bg-blue-900/40"
              }`}
            >
              <Users className="w-3 h-3" />
              Multiple{selectedCustomers.length > 0 ? ` (${selectedCustomers.length})` : ""}
            </button>
          </div>
        </div>
      </div>

      {/* Multi-select Selected Customers Tray */}
      {multiSelectMode && (
        <div className="mb-4 rounded-lg p-3 border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Selected Customers ({selectedCustomers.length})
            </span>
            {selectedCustomers.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeSelected([])}
                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
          {selectedCustomers.length === 0 ? (
            <p className="text-[11px] text-blue-700 dark:text-blue-300">
              Search and tap multiple customers below to add them to this delivery batch.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {selectedCustomers.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-blue-200 dark:border-blue-800/60"
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${c.type === "DOMESTIC" ? "bg-blue-600" : "bg-violet-600"}`} />
                  <span className="max-w-[140px] truncate">{c.name}</span>
                  {c.customerCode && (
                    <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">#{c.customerCode}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onChangeSelected(selectedCustomers.filter((sc) => sc.id !== c.id))}
                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    title="Remove customer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Connection number search */}
      {searchMode === "conn" && (
        <div className="space-y-3">
          <div>
            <label className={labelCls}>
              Enter Connection Number
              <span className="ml-1 text-[11px] font-normal text-slate-400 dark:text-slate-500">
                (or scan / type customer registration code)
              </span>
            </label>
            <div className="relative">
              <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
              <input
                ref={inputRef}
                type="text"
                value={connNo}
                onChange={(e) => {
                  setConnNo(e.target.value);
                  if (!multiSelectMode && selected) onChangeSelected([]);
                }}
                onKeyDown={handleKeyDown}
                placeholder="e.g. 1234567890 (or phone number)"
                className={`${inputCls} pl-10 text-base font-mono tracking-wider`}
              />
              {connNo && (
                <button
                  type="button"
                  onClick={() => {
                    setConnNo("");
                    if (!multiSelectMode) onChangeSelected([]);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <XCircle className="w-4 h-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" />
                </button>
              )}
            </div>
          </div>

          {/* Exact Match Banner with 1-click select/add */}
          {connExactMatch && (!selected || multiSelectMode) && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Exact Match Found: {connExactMatch.name}
                  </p>
                  <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                    Code #{connExactMatch.customerCode} · {connExactMatch.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleCustomer(connExactMatch, true)}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {multiSelectMode
                  ? (selectedIds.has(connExactMatch.id) ? "Remove ✓" : "+ Add Customer ↵")
                  : "Select Customer ↵"}
              </button>
            </div>
          )}

          {/* Live Searching Indicator */}
          {isSearchingServer && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs border border-blue-200 dark:border-blue-800/60">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Checking complete database in real time...</span>
            </div>
          )}

          {/* Results List */}
          {activeResults.length > 0 && (!selected || multiSelectMode) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>
                  {totalMatches > 10 ? `Top 10 of ${totalMatches} Matches` : `${activeResults.length} Match${activeResults.length > 1 ? "es" : ""}`}
                </span>
                <span className="text-[10px] lowercase text-slate-400 dark:text-slate-500">
                  {multiSelectMode ? "tap customers to add/remove" : "press enter to select first"}
                </span>
              </div>
              {activeResults.map((cust: CustomerRecord) => (
                <CustomerCard
                  key={cust.id}
                  c={cust}
                  selected={selectedIds.has(cust.id)}
                  onClick={() => handleToggleCustomer(cust, false)}
                  highlightQuery={connNo.trim()}
                  isExact={Boolean(connExactMatch && cust.id === connExactMatch.id)}
                  sourceBadge={isServerSource ? "Database" : undefined}
                />
              ))}
            </div>
          )}

          {/* No results notice */}
          {connNo.trim() && activeResults.length === 0 && !isSearchingServer && (
            <div className="flex items-center gap-2 px-3 py-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <div>
                <p className="text-xs font-medium">No customer found</p>
                <p className="text-[11px]">
                  No match for <strong>{connNo}</strong>. Try typing customer name or mobile number in the Name/Phone tab.
                </p>
              </div>
            </div>
          )}

          {/* Selected Customer View (Single Mode) */}
          {selected && !multiSelectMode && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    Customer Verified
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMultiMode(true);
                    setConnNo("");
                  }}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Another Customer
                </button>
              </div>
              <CustomerCard c={selected} selected />
              <button
                type="button"
                onClick={() => { onChangeSelected([]); setConnNo(""); }}
                className="mt-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Search again
              </button>
            </div>
          )}

          {/* Empty Prompt */}
          {!selected && !connNo && (
            <div className="px-4 py-6 rounded-lg text-center bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700">
              <Barcode className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {multiSelectMode ? "Enter or scan connection numbers to add customers" : "Enter or scan the connection number"}
              </p>
              <p className="text-[11px] mt-1 text-slate-400 dark:text-slate-500">
                Matches appear instantly as you type each digit
              </p>
            </div>
          )}
        </div>
      )}

      {/* Name / Phone search */}
      {searchMode === "name" && (
        <div className="space-y-3">
          <div>
            <label className={labelCls}>
              Search by Name, Mobile, or Address
            </label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
              <input
                ref={inputRef}
                type="text"
                value={nameQuery}
                onChange={(e) => {
                  setNameQuery(e.target.value);
                  if (!multiSelectMode && selected) onChangeSelected([]);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Type customer name, phone, or connection number..."
                className={`${inputCls} pl-10`}
              />
              {nameQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setNameQuery("");
                    if (!multiSelectMode) onChangeSelected([]);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <XCircle className="w-4 h-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" />
                </button>
              )}
            </div>
          </div>

          {/* Exact Match Banner with 1-click select/add */}
          {nameExactMatch && (!selected || multiSelectMode) && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Exact Match Found: {nameExactMatch.name}
                  </p>
                  <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                    Phone: {nameExactMatch.phone} {nameExactMatch.customerCode ? `· Code #${nameExactMatch.customerCode}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleCustomer(nameExactMatch, true)}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {multiSelectMode
                  ? (selectedIds.has(nameExactMatch.id) ? "Remove ✓" : "+ Add Customer ↵")
                  : "Select Customer ↵"}
              </button>
            </div>
          )}

          {/* Live Searching Indicator */}
          {isSearchingServer && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs border border-blue-200 dark:border-blue-800/60">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Checking complete database in real time...</span>
            </div>
          )}

          {/* Selected Customer View (Single Mode) */}
          {selected && !multiSelectMode && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    Customer Selected
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMultiMode(true);
                    setNameQuery("");
                  }}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Another Customer
                </button>
              </div>
              <CustomerCard c={selected} selected />
              <button
                type="button"
                onClick={() => { onChangeSelected([]); setNameQuery(""); }}
                className="mt-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Search again
              </button>
            </div>
          )}

          {/* Results List */}
          {activeResults.length > 0 && (!selected || multiSelectMode) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>
                  {totalMatches > 10 ? `Top 10 of ${totalMatches} Results` : `${activeResults.length} Result${activeResults.length > 1 ? "s" : ""}`}
                </span>
                <span className="text-[10px] lowercase text-slate-400 dark:text-slate-500">
                  {multiSelectMode ? "tap customers to add/remove" : "press enter to select first"}
                </span>
              </div>
              {activeResults.map((cust: CustomerRecord) => (
                <CustomerCard
                  key={cust.id}
                  c={cust}
                  selected={selectedIds.has(cust.id)}
                  onClick={() => handleToggleCustomer(cust, false)}
                  highlightQuery={nameQuery.trim()}
                  isExact={Boolean(nameExactMatch && cust.id === nameExactMatch.id)}
                  sourceBadge={isServerSource ? "Database" : undefined}
                />
              ))}
            </div>
          )}

          {/* No results notice */}
          {!selected && nameQuery.trim().length >= 1 && activeResults.length === 0 && !isSearchingServer && (
            <div className="flex items-center gap-2 px-3 py-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <p className="text-xs">No customers found matching &quot;{nameQuery}&quot;</p>
            </div>
          )}

          {/* Empty Prompt */}
          {!selected && !nameQuery && (
            <div className="px-4 py-6 rounded-lg text-center bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700">
              <Search className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {multiSelectMode ? "Search by name, phone, or code to select multiple customers" : "Instant search by name, phone, or code"}
              </p>
              <p className="text-[11px] mt-1 text-slate-400 dark:text-slate-500">Results appear in real time without any delay</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Step 2: Delivery Details ─────────────────────────────────────────────────

interface DeliveryForm {
  productId: string;
  deliveredQty: string;
  returnedQty: string;
  pendingQty: string;
  emptyPending: string;            // Empty cylinders not yet returned by commercial customer
  bookingQty: string;              // Number of cylinders booked (default 1, editable)
  extraCharges: string;            // Additional / delivery charges based on customer location
  cashCollected: string;
  creditAmount: string;
  pendingAmount: string;           // Unpaid / pending balance when delivery or payment is pending
  paymentMode: string;
  partialCollectionMode: string;   // How the cash part of PARTIAL was collected
  partialCollectionOther: string;  // Custom app name if partialCollectionMode === "Others"
  notes: string;
  date: string;
  otherPaymentApp?: string;        // Custom app name for main "Others" payment mode
  utrNo: string;                   // Optional UPI Ref / UTR number
  upiAccountId: string;            // Assigned UPI account ID receiving online payment
  upiRequestId: string;            // Linked UpiPaymentRequest ID if QR was generated
  upiQrConfirmed: boolean;         // Delivery boy visually confirmed payment screen
}

function calcAutoPayment(
  pId: string,
  products: ProductRecord[],
  dQty: string,
  extraStr: string,
  mode: string
): { cashCollected?: string; creditAmount?: string } {
  const prod = products.find((p) => p.id === pId);
  const rate = prod && prod.saleRate > 0 ? prod.saleRate : 0;
  const qty = Number(dQty) > 0 ? Number(dQty) : 1;
  const extra = Number(extraStr) > 0 ? Number(extraStr) : 0;
  const total = rate > 0 ? (rate * qty) + extra : extra;

  if (total <= 0) return {};

  if (mode === "CREDIT") {
    return { creditAmount: total.toFixed(0), cashCollected: "" };
  } else if (mode === "PARTIAL") {
    return { cashCollected: total.toFixed(0), creditAmount: "0" };
  } else {
    return { cashCollected: total.toFixed(0), creditAmount: "" };
  }
}

function Step2DeliveryDetails({
  customers,
  products,
  form,
  onChange,
  error,
  proofPhotos,
  photoUploading,
  onUploadPhoto,
  location,
  hasVehicleLoadedProducts,
  hasAssignedProducts,
  loadedCountMap,
  assignedCountMap,
  upiSelection,
}: {
  customers: CustomerRecord[];
  products: ProductRecord[];
  form: DeliveryForm;
  onChange: (f: Partial<DeliveryForm>) => void;
  error: string;
  proofPhotos: { paymentReceiptUrl: string | null; customerCardUrl: string | null; additionalImageUrl: string | null };
  photoUploading: { payment_receipt: boolean; customer_card: boolean; additional: boolean };
  onUploadPhoto: (file: File, type: "payment_receipt" | "customer_card" | "additional") => void;
  location?: { lat: number | null; lng: number | null; accuracy: number | null };
  hasVehicleLoadedProducts?: boolean;
  hasAssignedProducts?: boolean;
  loadedCountMap?: Map<string, number>;
  assignedCountMap?: Map<string, number>;
  upiSelection?: UpiAccountSelectionResult;
}) {
  const [qrPanel, setQrPanel] = useState<{
    requestId: string;
    upiUri: string;
    upiId: string;
    merchantName: string;
    amount: number;
    txnRef: string;
  } | null>(null);
  const [qrError, setQrError] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const customer = customers[0];
  const isMulti = customers.length > 1;
  const selectedProduct = products.find((p) => p.id === form.productId);
  const baseRate = selectedProduct && selectedProduct.saleRate > 0 ? selectedProduct.saleRate : 0;
  const dQty = Number(form.deliveredQty) || 0;
  const extraCharge = Number(form.extraCharges) || 0;
  const productSubtotal = baseRate * dQty;
  const totalValue = productSubtotal + extraCharge;

  const isDomestic = customers.every((c) => c.type === "DOMESTIC");

  // Resolve online amount & app name if an online UPI method is active
  const isDirectOnlineMode = ["PhonePe", "GPay", "Paytm", "Others"].includes(form.paymentMode);
  const isDomesticPartialOnline =
    form.paymentMode === "PARTIAL" &&
    isDomestic &&
    ["PhonePe", "GPay", "Paytm", "Others"].includes(form.partialCollectionMode);
  const isCommercialPartialOnline =
    form.paymentMode === "PARTIAL" &&
    !isDomestic &&
    ["PhonePe", "GPay", "Paytm", "Others"].includes(form.partialCollectionMode);

  const showOnlineUpiSection = isDirectOnlineMode || isDomesticPartialOnline || isCommercialPartialOnline;
  const perCustomerOnlineAmt = isDirectOnlineMode
    ? Number(form.cashCollected) || 0
    : isDomesticPartialOnline
    ? Number(form.creditAmount) || 0
    : isCommercialPartialOnline
    ? Number(form.cashCollected) || 0
    : 0;
  const totalQrAmount = Math.round(perCustomerOnlineAmt * customers.length * 100) / 100;
  const activeOnlineApp = isDirectOnlineMode
    ? form.paymentMode === "Others"
      ? (form.otherPaymentApp || "UPI").trim()
      : form.paymentMode
    : form.partialCollectionMode === "Others"
    ? (form.partialCollectionOther || "UPI").trim()
    : form.partialCollectionMode || "UPI";

  const availableUpiAccounts = upiSelection?.accounts ?? [];
  const activeUpiAccount =
    availableUpiAccounts.find((a) => a.id === form.upiAccountId) ??
    availableUpiAccounts.find((a) => a.id === upiSelection?.primaryAccountId) ??
    availableUpiAccounts[0] ??
    null;

  async function handleGenerateQr() {
    if (totalQrAmount <= 0) {
      setQrError("Enter an online amount greater than ₹0 first.");
      return;
    }
    setQrError("");
    setQrBusy(true);
    try {
      const res = await createUpiPaymentRequest({
        amount: totalQrAmount,
        customerId: customers.length === 1 ? customers[0].id : null,
        upiAccountId:
          activeUpiAccount && activeUpiAccount.id !== "legacy-default"
            ? activeUpiAccount.id
            : null,
        paymentApp: activeOnlineApp,
        note:
          customers.length === 1
            ? `${customers[0].name} - ${selectedProduct?.name || "Cylinder"}`
            : `${customers.length} deliveries`,
      });
      if ("error" in res && res.error) {
        setQrError(res.error);
        return;
      }
      if ("request" in res && res.request && res.upiUri) {
        setQrPanel({
          requestId: res.request.id,
          upiUri: res.upiUri,
          upiId: res.request.upiId,
          merchantName: res.request.merchantName,
          amount: Number(res.request.amount),
          txnRef: res.request.txnRef,
        });
        onChange({
          upiRequestId: res.request.id,
          upiAccountId: activeUpiAccount?.id ?? "",
          upiQrConfirmed: false,
        });
      }
    } finally {
      setQrBusy(false);
    }
  }

  async function handleConfirmQrPaid() {
    if (!qrPanel) return;
    setQrError("");
    setQrBusy(true);
    try {
      const res = await confirmUpiPaymentRequest({
        requestId: qrPanel.requestId,
        utrNo: form.utrNo.trim() || null,
        paymentApp: activeOnlineApp,
      });
      if ("error" in res && res.error) {
        setQrError(res.error);
        return;
      }
      onChange({ upiRequestId: qrPanel.requestId, upiQrConfirmed: true });
      setQrPanel(null);
      toast.success("UPI payment marked as confirmed!");
    } finally {
      setQrBusy(false);
    }
  }

  async function handleCancelQr() {
    if (!qrPanel) return;
    setQrBusy(true);
    try {
      await cancelUpiPaymentRequest(qrPanel.requestId);
      setQrPanel(null);
      onChange({ upiRequestId: "", upiQrConfirmed: false });
    } finally {
      setQrBusy(false);
    }
  }

  // ── Payment mode chip options ─────────────────────────────────────────────
  // DOMESTIC: no Credit/Udhari; COMMERCIAL: full set including Credit/Udhari
  const mainModes = isDomestic
    ? [
      { val: "CASH", label: "Cash", icon: "💵" },
      { val: "PhonePe", label: "PhonePe", icon: "📱" },
      { val: "GPay", label: "GPay", icon: "🔵" },
      { val: "Paytm", label: "Paytm", icon: "💙" },
      { val: "Paybook", label: "Paybook", icon: "📖" },
      { val: "Others", label: "Others", icon: "➕" },
      { val: "PARTIAL", label: "Partial Payment", icon: "💳" },
    ]
    : [
      { val: "CASH", label: "Cash", icon: "💵" },
      { val: "PhonePe", label: "PhonePe", icon: "📱" },
      { val: "GPay", label: "GPay", icon: "🔵" },
      { val: "Paytm", label: "Paytm", icon: "💙" },
      { val: "Paybook", label: "Paybook", icon: "📖" },
      { val: "PARTIAL", label: "Partial Payment", icon: "💳" },
      { val: "CREDIT", label: "Credit / Udhari", icon: "📒" },
      { val: "Others", label: "Others", icon: "➕" },
    ];

  // For DOMESTIC partial: online modes (PhonePe/GPay/Paytm/Others) for the second portion
  const onlineModes = [
    { val: "PhonePe", label: "PhonePe" },
    { val: "GPay", label: "GPay" },
    { val: "Paytm", label: "Paytm" },
    { val: "Others", label: "Others" },
  ];

  // For COMMERCIAL partial: cash collection modes (how cash was received)
  const collectionModes = [
    { val: "CASH", label: "Cash" },
    { val: "PhonePe", label: "PhonePe" },
    { val: "GPay", label: "GPay" },
    { val: "Paytm", label: "Paytm" },
    { val: "Others", label: "Others" },
  ];

  return (
    <div>
      <StepIndicator step={2} />

      {/* ── Customer reminder strip ───────────────────────────────────── */}
      {isMulti ? (
        <div className="px-4 py-3 rounded-lg mb-5 space-y-2 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-md flex items-center justify-center bg-blue-600 text-white flex-shrink-0">
                <Users className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="font-semibold text-xs text-blue-950 dark:text-blue-200">
                  {customers.length} Customers Selected
                </p>
                <p className="text-[11px] text-blue-700 dark:text-blue-400">
                  Same delivery details below will be recorded for each selected customer
                </p>
              </div>
            </div>
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
            {customers.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-blue-200 dark:border-blue-800/60"
              >
                {c.name}
                {c.customerCode ? <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">#{c.customerCode}</span> : null}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg mb-5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
          <div className={`w-8 h-8 rounded-md flex items-center justify-center font-bold text-xs text-white flex-shrink-0 ${isDomestic ? "bg-blue-600" : "bg-violet-600"}`}>
            {customer.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-xs text-slate-900 dark:text-slate-100">{customer.name}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{customer.phone}</span>
              {customer.customerCode && (
                <span className="flex items-center gap-0.5 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                  <Hash className="w-2.5 h-2.5" />{customer.customerCode}
                </span>
              )}
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${isDomestic ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300" : "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300"}`}>
                {isDomestic ? "Regular" : "Commercial"}
              </span>
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-md mb-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span className="text-xs font-medium">{error}</span>
        </div>
      )}

      <div className="space-y-4">

        {/* ── STEP A: Date ─────────────────────────────────────────────── */}
        <div className="rounded-lg p-4 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wide mb-3 text-slate-500 dark:text-slate-400">① Delivery Date</p>
          <CalendarPicker value={form.date} onChange={(val) => onChange({ date: val })} />
        </div>

        {/* ── STEP B: Product ───────────────────────────────────────────── */}
        <div className="rounded-lg p-4 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">② Product / Cylinder</p>
            {hasVehicleLoadedProducts ? (
              <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-800/60 flex items-center gap-1">
                <Truck className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                Loaded Cylinders Only
              </span>
            ) : hasAssignedProducts ? (
              <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800/60 flex items-center gap-1">
                <ClipboardCheck className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                Assigned Cylinders Only
              </span>
            ) : (
              <span className="text-[10px] text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                Cylinder Types Only
              </span>
            )}
          </div>
          <select
            value={form.productId}
            onChange={(e) => {
              const newPId = e.target.value;
              const auto = calcAutoPayment(newPId, products, form.deliveredQty || form.bookingQty || "1", form.extraCharges, form.paymentMode);
              onChange({
                productId: newPId,
                ...auto,
              });
            }}
            className={inputCls}
          >
            <option value="">Select cylinder type...</option>
            {products.map((p) => {
              const loadedQty = loadedCountMap?.get(p.id);
              const assignedQty = assignedCountMap?.get(p.id);
              const qtyLabel = loadedQty != null
                ? ` (${loadedQty} loaded in vehicle)`
                : assignedQty != null
                ? ` (${assignedQty} assigned)`
                : "";
              return (
                <option key={p.id} value={p.id}>
                  {p.name}{p.saleRate > 0 ? ` — ₹${p.saleRate}` : ""}{qtyLabel}
                </option>
              );
            })}
          </select>
          {selectedProduct && (
            <p className="text-[11px] mt-2 text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1 font-mono tabular-nums">
              <Check className="w-3 h-3" /> Rate ₹{selectedProduct.saleRate} auto-filled into payment amount
            </p>
          )}
        </div>

        {/* ── STEP C: Cylinder Count ────────────────────────────────────── */}
        <div className="rounded-lg p-4 space-y-3 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">③ Cylinder Count</p>

          {/* COMMERCIAL: 5-column layout */}
          {!isDomestic ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {/* 1. Booking Cylinder (Default 1, fully editable) */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-indigo-600 dark:text-indigo-400">Booking Cylinder</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.bookingQty}
                  onChange={(e) => {
                    const bVal = e.target.value;
                    const numB = Number(bVal) || 0;
                    const dVal = Number(form.deliveredQty) || 0;
                    const pVal = Math.max(0, numB - dVal);
                    const auto = calcAutoPayment(form.productId, products, form.deliveredQty, form.extraCharges, form.paymentMode);
                    onChange({ bookingQty: bVal, pendingQty: pVal.toString(), ...auto });
                  }}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 outline-none transition-colors focus:border-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Cylinders ordered (default 1)</p>
              </div>

              {/* 2. Delivered */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-blue-600 dark:text-blue-400">Delivered</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.deliveredQty}
                  onChange={(e) => {
                    const dVal = e.target.value;
                    const numD = Number(dVal) || 0;
                    const rVal = Number(form.returnedQty) || 0;
                    const bVal = Number(form.bookingQty) || 0;
                    const ep   = Math.max(0, numD - rVal);
                    const pVal = Math.max(0, bVal - numD);
                    const auto = calcAutoPayment(form.productId, products, dVal, form.extraCharges, form.paymentMode);
                    onChange({ deliveredQty: dVal, emptyPending: ep.toString(), pendingQty: pVal.toString(), ...auto });
                  }}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 outline-none transition-colors focus:border-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Full cylinders given</p>
              </div>

              {/* 3. Empty Returned */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-emerald-600 dark:text-emerald-400">Empty Returned</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.returnedQty}
                  onChange={(e) => {
                    const rVal = Number(e.target.value) || 0;
                    const dVal = Number(form.deliveredQty) || 0;
                    const ep   = Math.max(0, dVal - rVal);
                    onChange({ returnedQty: e.target.value, emptyPending: ep.toString() });
                  }}
                  className="w-full px-2 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-emerald-500 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 outline-none transition-colors focus:border-emerald-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Empty cylinders collected (default 1)</p>
              </div>

              {/* 4. Empty Pending */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-violet-600 dark:text-violet-400">Empty Pending</label>
                <input
                  type="number" inputMode="numeric" disabled readOnly
                  value={form.emptyPending}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-violet-200 dark:border-violet-800/60 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 outline-none select-none cursor-not-allowed opacity-85 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Not returned (auto)</p>
              </div>

              {/* 5. Not Delivered (Cancelled) */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-amber-600 dark:text-amber-400">Not Delivered</label>
                <input
                  type="number" inputMode="numeric" disabled readOnly
                  value={form.pendingQty}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 outline-none select-none cursor-not-allowed opacity-85 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Cancelled (auto)</p>
              </div>
            </div>
          ) : (
            /* DOMESTIC: 4-column layout */
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {/* 1. Booking Cylinder (Default 1, fully editable) */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-indigo-600 dark:text-indigo-400">Booking Cylinder</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.bookingQty}
                  onChange={(e) => {
                    const bVal = e.target.value;
                    const numB = Number(bVal) || 0;
                    const dVal = Number(form.deliveredQty) || 0;
                    const pVal = Math.max(0, numB - dVal);
                    const auto = calcAutoPayment(form.productId, products, form.deliveredQty, form.extraCharges, form.paymentMode);
                    onChange({ bookingQty: bVal, pendingQty: pVal.toString(), ...auto });
                  }}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 outline-none transition-colors focus:border-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Cylinders ordered (default 1)</p>
              </div>

              {/* 2. Delivered */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-blue-600 dark:text-blue-400">Delivered</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.deliveredQty}
                  onChange={(e) => {
                    const dVal = e.target.value;
                    const numD = Number(dVal) || 0;
                    const bVal = Number(form.bookingQty) || 0;
                    const pVal = Math.max(0, bVal - numD);
                    const auto = calcAutoPayment(form.productId, products, dVal, form.extraCharges, form.paymentMode);
                    onChange({ deliveredQty: dVal, pendingQty: pVal.toString(), ...auto });
                  }}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 outline-none transition-colors focus:border-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Full cylinders given</p>
              </div>

              {/* 3. Empty Returned */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-emerald-600 dark:text-emerald-400">Empty Returned</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.returnedQty}
                  onChange={(e) => onChange({ returnedQty: e.target.value })}
                  className="w-full px-2 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-emerald-500 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 outline-none transition-colors focus:border-emerald-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Empty cylinders collected (default 1)</p>
              </div>

              {/* 4. Not Delivered (Cancelled) */}
              <div>
                <label className="block text-[11px] font-medium mb-1 text-amber-600 dark:text-amber-400">Not Delivered</label>
                <input
                  type="number" inputMode="numeric" disabled readOnly
                  value={form.pendingQty}
                  className="w-full px-3 py-2 rounded-md text-sm font-mono tabular-nums font-bold text-center border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 outline-none select-none cursor-not-allowed opacity-85 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <p className="text-[10px] mt-1 text-center text-slate-400 dark:text-slate-500">Cancelled (auto)</p>
              </div>
            </div>
          )}
        </div>

        {/* ── STEP D: Additional / Delivery Charges ─────────────────────── */}
        <div className="rounded-lg p-4 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              ④ Additional / Extra Charges (Location Based)
            </p>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-800 px-2 py-0.5 rounded-md font-medium">
              Optional · Distance / Floor Fee
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
            Extra charge according to customer location or distance (directly updates total collected price)
          </p>
          <div className="relative">
            <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="number" min="0" step="1"
              value={form.extraCharges}
              onChange={(e) => {
                const newExtra = e.target.value;
                const auto = calcAutoPayment(form.productId, products, form.deliveredQty, newExtra, form.paymentMode);
                onChange({ extraCharges: newExtra, ...auto });
              }}
              placeholder="0.00 (e.g. 20, 50)"
              className={`${inputCls} pl-9 font-mono`}
            />
          </div>
          {Number(form.extraCharges) > 0 && selectedProduct && (
            <div className="mt-2 text-[11px] font-mono tabular-nums text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1.5 rounded-md border border-blue-200 dark:border-blue-800/60 flex items-center justify-between flex-wrap gap-2">
              <span>Cylinders (₹{selectedProduct.saleRate} × {form.deliveredQty || 0} = ₹{(selectedProduct.saleRate * (Number(form.deliveredQty) || 0)).toFixed(0)}) + Extra (₹{form.extraCharges})</span>
              <span className="font-bold">= Total ₹{totalValue.toFixed(0)}</span>
            </div>
          )}
        </div>

        {/* ── STEP D: Payment Method ────────────────────────────────────── */}
        <div className="rounded-lg p-4 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wide mb-3 text-slate-500 dark:text-slate-400">④ Payment Method</p>
          <div className="grid grid-cols-2 gap-2">
            {mainModes.map(({ val, label, icon }) => {
              const active = form.paymentMode === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChange({
                    paymentMode: val,
                    cashCollected: "",
                    creditAmount: "",
                    partialCollectionMode: isDomestic ? "PhonePe" : "CASH",
                    partialCollectionOther: "",
                    otherPaymentApp: "",
                    utrNo: "",
                    upiRequestId: "",
                    upiQrConfirmed: false,
                  })}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    active
                      ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="text-sm">{icon}</span>
                  <span className="text-xs">{label}</span>
                  {active && (
                    <CheckCircle2 className="w-3.5 h-3.5 ml-auto text-blue-600 dark:text-blue-400" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Others — custom app name */}
          {form.paymentMode === "Others" && (
            <div className="mt-3">
              <label className="block text-[11px] font-medium mb-1 text-slate-500 dark:text-slate-400">Specify Payment App *</label>
              <input
                type="text"
                required
                value={form.otherPaymentApp || ""}
                onChange={(e) => onChange({ otherPaymentApp: e.target.value })}
                placeholder="Enter payment app name..."
                className={inputCls}
              />
            </div>
          )}
        </div>

        {/* ── STEP E: Payment Amount ────────────────────────────────────── */}
        {form.paymentMode !== "" && (
          <div className="rounded-lg p-4 space-y-4 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">⑤ Payment Amount</p>

            {/* ── CREDIT — full udhari (COMMERCIAL only) ── */}
            {form.paymentMode === "CREDIT" && (
              <>
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                  <span className="text-xs">⚠️</span>
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    <strong>Credit / Udhari selected</strong> — this amount will be added to the customer&apos;s Credit Ledger. Leave blank to auto-use product rate × qty.
                  </p>
                </div>
                <div>
                  <label className={labelCls}>Credit / Udhari Amount (₹)</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.cashCollected}
                      onChange={(e) => onChange({ cashCollected: e.target.value })}
                      placeholder={totalValue > 0 ? `Auto: ₹${totalValue.toFixed(0)}` : "Enter amount..."}
                      className={`${inputCls} pl-9 font-mono border-amber-400 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30`}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1 font-mono text-amber-800 dark:text-amber-300">
                      📋 Rate: ₹{selectedProduct!.saleRate} × {form.deliveredQty || 0} = ₹{totalValue.toFixed(0)} (used if left blank)
                    </p>
                  )}
                </div>
              </>
            )}

            {/* ── CASH / PhonePe / GPay / Paytm / Paybook / Others — single amount ── */}
            {["CASH", "PhonePe", "GPay", "Paytm", "Paybook", "Others"].includes(form.paymentMode) && (
              <div>
                <label className={labelCls}>
                  {form.paymentMode === "Paybook" ? "Amount Paid with Booking (₹)" : "Amount Collected (₹)"}
                </label>
                <div className="relative">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  <input
                    type="number" min="0" step="0.01"
                    value={form.cashCollected}
                    onChange={(e) => onChange({ cashCollected: e.target.value })}
                    placeholder="0.00"
                    className={`${inputCls} pl-9 font-mono`}
                  />
                </div>
                {totalValue > 0 && (
                  <p className="text-[11px] mt-1 font-mono text-slate-500 dark:text-slate-400">
                    Rate: ₹{selectedProduct!.saleRate} × {form.deliveredQty || 0} = ₹{totalValue.toFixed(0)}
                  </p>
                )}
              </div>
            )}

            {/* ── PARTIAL — DOMESTIC: Cash + Online ── */}
            {form.paymentMode === "PARTIAL" && isDomestic && (
              <>
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60">
                  <span className="text-xs">💳</span>
                  <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                    <strong>Partial Payment</strong> — enter the cash collected first, then select the online payment method and enter that amount.
                  </p>
                </div>

                {/* Cash amount */}
                <div>
                  <label className={labelCls}>Cash Collected (₹)</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.cashCollected}
                      onChange={(e) => {
                        const cashVal = Number(e.target.value) || 0;
                        const onlineAuto = totalValue > 0 ? Math.max(0, totalValue - cashVal).toFixed(2) : "";
                        onChange({ cashCollected: e.target.value, creditAmount: onlineAuto });
                      }}
                      placeholder="Cash amount received"
                      className={`${inputCls} pl-9 font-mono border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20`}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1 font-mono text-slate-500 dark:text-slate-400">
                      Total: ₹{totalValue.toFixed(0)}
                    </p>
                  )}
                </div>

                {/* Online payment mode selector */}
                <div>
                  <label className={labelCls}>Online Payment Via *</label>
                  <div className="grid grid-cols-2 gap-2">
                    {onlineModes.map(({ val, label }) => {
                      const active = form.partialCollectionMode === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onChange({ partialCollectionMode: val, partialCollectionOther: "" })}
                          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {active && <CheckCircle2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {form.partialCollectionMode === "Others" && (
                    <div className="mt-2">
                      <input
                        type="text"
                        required
                        value={form.partialCollectionOther}
                        onChange={(e) => onChange({ partialCollectionOther: e.target.value })}
                        placeholder="Specify app name (required) *"
                        className={`${inputCls} border-rose-300 dark:border-rose-700`}
                      />
                    </div>
                  )}
                </div>

                {/* Online amount */}
                <div>
                  <label className={labelCls}>Online Amount (₹)</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.creditAmount}
                      onChange={(e) => onChange({ creditAmount: e.target.value })}
                      placeholder="Online amount received"
                      className={`${inputCls} pl-9 font-mono border-violet-300 dark:border-violet-700 bg-violet-50/50 dark:bg-violet-950/20`}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1 font-mono text-slate-500 dark:text-slate-400">
                      Total: ₹{totalValue.toFixed(0)} — Cash: ₹{Number(form.cashCollected || 0).toFixed(0)} = Online: ₹{Math.max(0, totalValue - Number(form.cashCollected || 0)).toFixed(0)}
                    </p>
                  )}
                </div>

                {/* Pending / Unpaid Balance if partial cash+online is less than total */}
                {(Number(form.pendingQty) > 0 || (totalValue > 0 && (Number(form.cashCollected || 0) + Number(form.creditAmount || 0)) < totalValue) || Number(form.pendingAmount || 0) > 0) && (
                  <div>
                    <label className={labelCls}>Pending Payment Due Later (₹) (Optional)</label>
                    <div className="relative">
                      <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <input
                        type="number" min="0" step="0.01"
                        value={form.pendingAmount}
                        onChange={(e) => onChange({ pendingAmount: e.target.value })}
                        placeholder={totalValue > 0 ? `Remaining: ₹${Math.max(0, totalValue - Number(form.cashCollected || 0) - Number(form.creditAmount || 0)).toFixed(0)}` : "0"}
                        className={`${inputCls} pl-9 font-mono border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20`}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ── PARTIAL — COMMERCIAL: Collection mode + Cash + Credit/Udhari ── */}
            {form.paymentMode === "PARTIAL" && !isDomestic && (
              <>
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60">
                  <span className="text-xs">💳</span>
                  <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                    <strong>Partial Payment</strong> — select how the cash was collected, enter the cash amount, then enter the remaining credit/udhari.
                  </p>
                </div>

                {/* Cash collection method */}
                <div>
                  <label className={labelCls}>Cash Collected Via *</label>
                  <div className="grid grid-cols-3 gap-2">
                    {collectionModes.map(({ val, label }) => {
                      const active = form.partialCollectionMode === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onChange({ partialCollectionMode: val, partialCollectionOther: "" })}
                          className={`px-3 py-2 rounded-md border text-center text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {form.partialCollectionMode === "Others" && (
                    <div className="mt-2">
                      <input
                        type="text"
                        required
                        value={form.partialCollectionOther}
                        onChange={(e) => onChange({ partialCollectionOther: e.target.value })}
                        placeholder="Specify app name (required) *"
                        className={`${inputCls} border-rose-300 dark:border-rose-700`}
                      />
                    </div>
                  )}
                </div>

                {/* Cash collected */}
                <div>
                  <label className={labelCls}>Cash Collected (₹) *</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.cashCollected}
                      onChange={(e) => {
                        const cashVal = Number(e.target.value) || 0;
                        const udhariAuto = totalValue > 0 ? Math.max(0, totalValue - cashVal).toFixed(2) : "";
                        onChange({ cashCollected: e.target.value, creditAmount: udhariAuto });
                      }}
                      placeholder="Amount received now"
                      className={`${inputCls} pl-9 font-mono border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20`}
                    />
                  </div>
                </div>

                {/* Credit / udhari amount */}
                <div>
                  <label className={labelCls}>Credit / Udhari Amount (₹) *</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.creditAmount}
                      onChange={(e) => onChange({ creditAmount: e.target.value })}
                      placeholder="Remaining amount on credit"
                      className={`${inputCls} pl-9 font-mono border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20`}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1 font-mono text-amber-800 dark:text-amber-300">
                      Total: ₹{totalValue.toFixed(0)} — Cash: ₹{Number(form.cashCollected || 0).toFixed(0)} = Udhari: ₹{Math.max(0, totalValue - Number(form.cashCollected || 0)).toFixed(0)}
                    </p>
                  )}
                </div>
              </>
            )}
            {/* ── Direct UPI QR Code Generator & UTR Confirmation (0% Fee) ── */}
            {showOnlineUpiSection && (
              <div className="rounded-lg border border-blue-200 dark:border-blue-800/60 bg-white dark:bg-slate-900/80 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Direct UPI QR Payment ({activeOnlineApp})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {upiSelection?.enabled && activeUpiAccount
                          ? `Money goes straight to ${activeUpiAccount.label} (${activeUpiAccount.upiId})`
                          : !upiSelection?.enabled
                          ? "Direct UPI QR payments are disabled in System Settings."
                          : "No UPI / Merchant account is assigned to you yet."}
                      </p>
                    </div>
                  </div>
                  {form.upiQrConfirmed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                      <CheckCircle2 className="w-3 h-3" /> Paid &amp; Confirmed
                    </span>
                  )}
                </div>

                {upiSelection?.enabled && availableUpiAccounts.length > 1 && !qrPanel && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Merchant / UPI Account
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {availableUpiAccounts.map((acc) => {
                        const selected = acc.id === activeUpiAccount?.id;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() =>
                              onChange({
                                upiAccountId: acc.id,
                                upiRequestId: "",
                                upiQrConfirmed: false,
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                              selected
                                ? "border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {acc.label} ({acc.upiId})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {qrError && (
                  <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{qrError}</span>
                  </div>
                )}

                {upiSelection?.enabled && activeUpiAccount && !qrPanel && (
                  <button
                    type="button"
                    disabled={qrBusy || totalQrAmount <= 0}
                    onClick={handleGenerateQr}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <QrCode className="w-4 h-4" />
                    {qrBusy
                      ? "Generating QR..."
                      : form.upiQrConfirmed
                      ? `Regenerate UPI QR (₹${totalQrAmount.toFixed(0)})`
                      : `Generate Payment QR (₹${totalQrAmount > 0 ? totalQrAmount.toFixed(0) : "0"})`}
                  </button>
                )}

                {qrPanel && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <UpiQrCode
                      upiUri={qrPanel.upiUri}
                      upiId={qrPanel.upiId}
                      merchantName={qrPanel.merchantName}
                      amount={qrPanel.amount}
                      txnRef={qrPanel.txnRef}
                      size={185}
                      showOpenAppButton
                    />
                    <div className="p-2.5 rounded-md bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                      <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Visually check <strong>&ldquo;Payment Successful&rdquo;</strong> on the customer&apos;s phone before confirming.
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={qrBusy}
                        onClick={handleConfirmQrPaid}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {qrBusy ? "Confirming..." : "Confirm Paid"}
                      </button>
                      <button
                        type="button"
                        disabled={qrBusy}
                        onClick={handleCancelQr}
                        className="px-3 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    UPI Ref / UTR Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.utrNo}
                    onChange={(e) => onChange({ utrNo: e.target.value.toUpperCase() })}
                    placeholder="e.g. 432198765432 (12-digit UTR)"
                    maxLength={35}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
            )}

            {/* ── Pending payment field when delivery has pending cylinders or shortfall ── */}
            {(Number(form.pendingQty) > 0 || Number(form.pendingAmount) > 0) && form.paymentMode !== "PARTIAL" && (
              <div>
                <label className={labelCls}>Pending Payment Due Later (₹) (Optional)</label>
                <div className="relative">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <input
                    type="number" min="0" step="0.01"
                    value={form.pendingAmount}
                    onChange={(e) => onChange({ pendingAmount: e.target.value })}
                    placeholder="Pending customer balance if not yet collected"
                    className={`${inputCls} pl-9 font-mono border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20`}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP F: Notes ─────────────────────────────────────────────── */}
        <div className="rounded-lg p-4 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wide mb-3 text-slate-500 dark:text-slate-400">⑥ Notes (Optional)</p>
          <div className="relative">
            <FileText className="absolute left-3 top-3 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            <textarea
              value={form.notes}
              onChange={(e) => onChange({ notes: e.target.value })}
              placeholder="Any remarks, issues, customer requests..."
              rows={2}
              className={`${inputCls} pl-9 resize-none`}
            />
          </div>
        </div>

        {/* ── STEP G: Delivery Proof Photos (with Geo-tag) ─────────────── */}
        <div className="rounded-lg p-4 space-y-3 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              ⑦ Delivery Proof Photos (Optional)
            </p>
            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              Geo-tag &amp; IST Timestamp Stamped
            </span>
          </div>

          {/* Geo-tag status banner */}
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-[12px] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <MapPin className={`w-4 h-4 flex-shrink-0 ${location?.lat ? "text-emerald-400" : "text-amber-400"}`} />
              <div>
                <p className="font-semibold text-xs flex items-center gap-1.5 text-white">
                  {location?.lat ? "GPS Geo-tag Active" : "GPS Location Not Selected"}
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-sm font-medium ${location?.lat ? "bg-emerald-950 text-emerald-300 border border-emerald-600/40" : "bg-amber-950 text-amber-300 border border-amber-600/40"}`}>
                    {location?.lat ? "Will be burned on photo" : "Optional"}
                  </span>
                </p>
                <p className="text-[11px] text-slate-300 font-mono mt-0.5">
                  {location?.lat
                    ? `Lat ${location.lat.toFixed(5)}°, Lng ${location.lng?.toFixed(5)}° (±${Math.round(location.accuracy || 0)}m)`
                    : "Tap 'Capture Location' button above if you want GPS coordinates stamped"}
                </p>
              </div>
            </div>
            <div className="text-right hidden sm:block">
              <span className="text-[10px] font-semibold text-blue-400 block">Tamper-Proof</span>
              <span className="text-[10px] text-slate-400">Date, Time, Agent, Customer ID</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <PhotoSlot
              label="1. Payment Receipt"
              value={proofPhotos.paymentReceiptUrl}
              uploading={photoUploading.payment_receipt}
              onCapture={(file) => onUploadPhoto(file, "payment_receipt")}
            />
            <PhotoSlot
              label="2. Customer Card Entry"
              value={proofPhotos.customerCardUrl}
              uploading={photoUploading.customer_card}
              onCapture={(file) => onUploadPhoto(file, "customer_card")}
            />
            <PhotoSlot
              label="3. Extra Photo"
              value={proofPhotos.additionalImageUrl}
              uploading={photoUploading.additional}
              onCapture={(file) => onUploadPhoto(file, "additional")}
            />
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── Photo Upload Slot ────────────────────────────────────────────────────────

// ─── Photo Preview Modal ─────────────────────────────────────────────────────

function ImagePreviewModal({
  url,
  title,
  onClose,
}: {
  url: string | null;
  title?: string;
  onClose: () => void;
}) {
  return (
    <PhotoPreviewModal
      url={url}
      title={title || "Delivery Proof Photo"}
      onClose={onClose}
    />
  );
}

// ─── Photo Upload Slot ────────────────────────────────────────────────────────

function PhotoSlot({
  label,
  required,
  value,
  uploading,
  onCapture,
}: {
  label: string;
  required?: boolean;
  value: string | null;
  uploading: boolean;
  onCapture: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);

  // Clear local preview when value is cleared on reset
  useEffect(() => {
    if (!value && !uploading) {
      setLocalPreview(null);
      setImgLoadFailed(false);
    }
  }, [value, uploading]);

  // If remote URL fails to load, fall back to local preview
  const displayUrl = imgLoadFailed ? (localPreview || value) : (value || localPreview);

  return (
    <>
      <div
        className={`rounded-lg border transition-colors p-3 space-y-2.5 ${
          value
            ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
            : required && !displayUrl
            ? "border-rose-300 dark:border-rose-700 bg-slate-50 dark:bg-slate-900/60"
            : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {label} {required && <span className="text-rose-600 dark:text-rose-400">*</span>}
          </span>
          {uploading ? (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" /> Uploading...
            </span>
          ) : value ? (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
              ✅ Uploaded
            </span>
          ) : required ? (
            <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">Required</span>
          ) : (
            <span className="text-[10px] text-slate-400 dark:text-slate-500">Optional</span>
          )}
        </div>

        {/* Preview thumbnail with instant display */}
        {displayUrl && (
          <div
            className="relative rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 group"
            style={{ aspectRatio: "16/9" }}
          >
            <img
              src={displayUrl}
              alt={label}
              className="w-full h-full object-contain cursor-pointer"
              onClick={() => setShowFullPreview(true)}
              onError={() => {
                if (value && localPreview && !imgLoadFailed) {
                  setImgLoadFailed(true);
                }
              }}
            />
            {uploading && (
              <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-1.5">
                <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                <span className="text-[11px] font-medium">Uploading proof...</span>
              </div>
            )}
            {!uploading && (
              <button
                type="button"
                onClick={() => setShowFullPreview(true)}
                title="Tap to enlarge"
                className="absolute bottom-1.5 right-1.5 bg-black/75 hover:bg-black text-white text-[10px] font-medium px-2 py-1 rounded-md flex items-center gap-1 shadow-xs transition-opacity cursor-pointer"
              >
                <Eye className="w-3 h-3" /> View
              </button>
            )}
          </div>
        )}

        {/* Camera button */}
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className={`w-full flex items-center justify-center gap-2 py-2 rounded-md border text-xs font-semibold transition-colors ${
            uploading
              ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 cursor-not-allowed"
              : value || displayUrl
              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
              : "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
          }`}
        >
          {uploading ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Processing...</>
          ) : value || displayUrl ? (
            <><Camera className="w-4 h-4" /> Retake Photo</>
          ) : (
            <><Camera className="w-4 h-4" /> {required ? "Take Photo" : "Add Photo (Optional)"}</>
          )}
        </button>

        {/* Hidden file input — opens rear camera on mobile */}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              // Immediately generate local object URL for instant preview
              const objectUrl = URL.createObjectURL(file);
              setLocalPreview(objectUrl);
              setImgLoadFailed(false);
              onCapture(file);
              e.target.value = ""; // reset so same file can be re-selected
            }
          }}
        />
      </div>

      {showFullPreview && displayUrl && (
        <ImagePreviewModal
          url={displayUrl}
          title={label}
          onClose={() => setShowFullPreview(false)}
        />
      )}
    </>
  );
}

// ─── Step 3: Review & Confirm ─────────────────────────────────────────────────

function Step3Review({
  customers,
  form,
  product,
  proofPhotos,
  location,
}: {
  customers: CustomerRecord[];
  form: DeliveryForm;
  product: ProductRecord | undefined;
  proofPhotos: { paymentReceiptUrl: string | null; customerCardUrl: string | null; additionalImageUrl: string | null };
  location?: { lat: number | null; lng: number | null; accuracy: number | null };
}) {
  const [selectedReviewPhoto, setSelectedReviewPhoto] = useState<{ url: string; label: string } | null>(null);
  const customer = customers[0];
  const isMulti = customers.length > 1;
  const isDomestic = customers.every((c) => c.type === "DOMESTIC");
  const collectionLabel = form.partialCollectionMode === "Others"
    ? (form.partialCollectionOther || "Others")
    : (form.partialCollectionMode || "Cash");
  const paymentLabel =
    form.paymentMode === "CASH" ? "Cash"
      : form.paymentMode === "CREDIT" ? "Credit / Udhari (Full)"
        : form.paymentMode === "PARTIAL"
          ? isDomestic
            ? `Partial (Cash + ${collectionLabel})`
            : `Partial (via ${collectionLabel} + Udhari)`
          : form.paymentMode === "Paybook" ? "Paybook (Already Paid)"
            : form.paymentMode === "Others" ? (form.otherPaymentApp || "Others")
              : form.paymentMode;

  const perCustomerCash = Number(form.cashCollected || 0);
  const perCustomerCredit = Number(form.creditAmount || 0);
  const totalBatchCylinders = Number(form.deliveredQty || 0) * customers.length;
  const totalBatchAmount = perCustomerCash * customers.length;

  const rows = [
    isMulti
      ? { label: "Customers", value: `${customers.length} customers selected (${customers.map((c) => c.name).join(", ")})`, highlight: true }
      : { label: "Customer", value: customer.name },
    !isMulti
      ? { label: "Type", value: isDomestic ? "Regular (Domestic)" : "Commercial" }
      : null,
    !isMulti && customer.customerCode
      ? { label: isDomestic ? "Connection No." : "Reg. No.", value: customer.customerCode, mono: true }
      : null,
    !isMulti ? { label: "Phone", value: customer.phone } : null,
    !isMulti && customer.address ? { label: "Address", value: customer.address } : null,
    !isMulti && !isDomestic && customer.contactPerson ? { label: "Contact Person", value: customer.contactPerson } : null,
    { label: "Product", value: product?.name ?? "—" },
    { label: "Date", value: new Date(form.date).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }) },
    { label: "Booking Cylinder", value: `${form.bookingQty} cylinder${Number(form.bookingQty) !== 1 ? "s" : ""}${isMulti ? " (each)" : ""}` },
    { label: "Delivered", value: `${form.deliveredQty} cylinder${Number(form.deliveredQty) !== 1 ? "s" : ""}${isMulti ? ` each (${totalBatchCylinders} total)` : ""}`, highlight: true },
    Number(form.returnedQty) > 0 ? { label: "Empty Returned", value: `${form.returnedQty} empty cylinder${Number(form.returnedQty) !== 1 ? "s" : ""}${isMulti ? " (each)" : ""}` } : null,
    !isDomestic && Number(form.emptyPending) > 0 ? { label: "Empty Pending", value: `${form.emptyPending} empty not returned`, warn: true } : null,
    Number(form.pendingQty) > 0 ? { label: "Not Delivered", value: `${form.pendingQty} cylinder${Number(form.pendingQty) !== 1 ? "s" : ""}`, warn: true } : null,
    Number(form.extraCharges) > 0 ? { label: "Extra Charges", value: `₹${Number(form.extraCharges).toFixed(2)}` } : null,
    location?.lat ? { label: "GPS Geo-tag", value: `Lat ${location.lat.toFixed(5)}°, Lng ${location.lng?.toFixed(5)}°` } : null,
    { label: "Payment Mode", value: paymentLabel },
    form.paymentMode !== "CREDIT"
      ? {
          label: form.paymentMode === "PARTIAL" ? "Cash Received" : form.paymentMode === "Paybook" ? "Prepaid Amount" : "Amount Collected",
          value: isMulti
            ? `₹${perCustomerCash.toFixed(2)} each (Total: ₹${totalBatchAmount.toFixed(2)})`
            : `₹${perCustomerCash.toFixed(2)}`,
          highlight: true,
        }
      : {
          label: "Credit Amount",
          value: isMulti
            ? `₹${(perCustomerCredit || perCustomerCash).toFixed(2)} each (Total: ₹${((perCustomerCredit || perCustomerCash) * customers.length).toFixed(2)})`
            : `₹${(perCustomerCredit || perCustomerCash).toFixed(2)}`,
          warn: true,
        },
    form.paymentMode === "PARTIAL" && perCustomerCredit > 0
      ? {
          label: isDomestic ? `Online (${collectionLabel})` : "Udhari (Credit)",
          value: isMulti
            ? `₹${perCustomerCredit.toFixed(2)} each (Total: ₹${(perCustomerCredit * customers.length).toFixed(2)})`
            : `₹${perCustomerCredit.toFixed(2)}`,
          warn: !isDomestic,
          highlight: isDomestic,
        }
      : null,
    Number(form.pendingAmount || 0) > 0
      ? {
          label: "Pending Payment Due",
          value: isMulti
            ? `₹${Number(form.pendingAmount).toFixed(2)} each`
            : `₹${Number(form.pendingAmount).toFixed(2)}`,
          warn: true,
        }
      : null,
    form.utrNo ? { label: "UPI Ref / UTR", value: `${form.utrNo}${form.upiQrConfirmed ? " (QR Confirmed)" : ""}`, mono: true, highlight: true } : form.upiQrConfirmed ? { label: "UPI QR Status", value: "Confirmed Paid by Delivery Agent", highlight: true } : null,
    form.notes ? { label: "Notes", value: form.notes } : null,
  ].filter(Boolean);

  return (
    <div>
      <StepIndicator step={3} />

      <div className="flex items-center gap-2 mb-4">
        <div className="w-8 h-8 rounded-md flex items-center justify-center bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Delivery Summary</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Please review before submitting</p>
        </div>
      </div>

      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row, i) => (
          <div
            key={i}
            className={`flex items-start gap-3 px-4 py-2.5 ${
              i % 2 === 0 ? "bg-slate-50/70 dark:bg-slate-900/50" : "bg-white dark:bg-[#0F172A]"
            }`}
          >
            <span className="text-xs w-28 flex-shrink-0 pt-0.5 text-slate-500 dark:text-slate-400">{row!.label}</span>
            <span
              className={`text-xs font-medium flex-1 ${(row as { mono?: boolean }).mono ? "font-mono" : ""} ${
                (row as { highlight?: boolean }).highlight
                  ? "text-blue-600 dark:text-blue-400 font-semibold"
                  : (row as { warn?: boolean }).warn
                  ? "text-amber-600 dark:text-amber-400 font-semibold"
                  : "text-slate-900 dark:text-slate-100"
              }`}
            >
              {row!.value}
            </span>
          </div>
        ))}
      </div>

      {/* Proof Photo Thumbnails preview */}
      <div className="mt-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">📸 Delivery Proof Photos (Optional)</p>
        {(proofPhotos.paymentReceiptUrl || proofPhotos.customerCardUrl || proofPhotos.additionalImageUrl) ? (
          <div className="grid grid-cols-3 gap-2">
            {proofPhotos.paymentReceiptUrl && (
              <div
                className="rounded-md overflow-hidden border border-slate-300 dark:border-slate-700 relative aspect-video bg-black cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setSelectedReviewPhoto({ url: proofPhotos.paymentReceiptUrl!, label: "Payment Receipt" })}
              >
                <img src={getPhotoDisplayUrl(proofPhotos.paymentReceiptUrl)} alt="Receipt" className="w-full h-full object-contain" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] font-medium text-center py-0.5">Receipt</span>
              </div>
            )}
            {proofPhotos.customerCardUrl && (
              <div
                className="rounded-md overflow-hidden border border-slate-300 dark:border-slate-700 relative aspect-video bg-black cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setSelectedReviewPhoto({ url: proofPhotos.customerCardUrl!, label: "Customer Card Entry" })}
              >
                <img src={getPhotoDisplayUrl(proofPhotos.customerCardUrl)} alt="Card" className="w-full h-full object-contain" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] font-medium text-center py-0.5">Customer Card</span>
              </div>
            )}
            {proofPhotos.additionalImageUrl && (
              <div
                className="rounded-md overflow-hidden border border-slate-300 dark:border-slate-700 relative aspect-video bg-black cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setSelectedReviewPhoto({ url: proofPhotos.additionalImageUrl!, label: "Extra Photo" })}
              >
                <img src={getPhotoDisplayUrl(proofPhotos.additionalImageUrl)} alt="Extra" className="w-full h-full object-contain" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] font-medium text-center py-0.5">Extra Photo</span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">No photos attached (optional)</p>
        )}
      </div>

      {selectedReviewPhoto && (
        <ImagePreviewModal
          url={selectedReviewPhoto.url}
          title={selectedReviewPhoto.label}
          onClose={() => setSelectedReviewPhoto(null)}
        />
      )}
    </div>
  );
}

// GpsStatusBox is now in @/components/ui/GpsStatusBox as LocationStatusCard

import Link from "next/link";

// ─── Main Client Component ────────────────────────────────────────────────────

export function MyDeliveriesClient({
  initialDeliveries,
  customers,
  products,
  userId,
  userName,
  assignedVehicle,
  todayTrip,
  todayCountRequest,
  upiSelection,
}: Props) {
  const router = useRouter();
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>(initialDeliveries);
  
  const hasVehicleAssigned = !!assignedVehicle;
  const hasDeparted = !!todayTrip && !!todayTrip.departureTime;
  const isDeparted = hasVehicleAssigned && hasDeparted;

  // Optional Daily Count Request first-screen flow (not compulsory)
  const skipStorageKey = `skip_count_req_${userId}_${todayStr()}`;
  const [showOptionalCountScreen, setShowOptionalCountScreen] = useState<boolean>(
    !todayCountRequest && !hasDeparted
  );
  const [countDate, setCountDate] = useState<string>(todayStr());
  const [countItems, setCountItems] = useState<Array<{ productId: string; requestedQty: number }>>(() => [
    { productId: products[0]?.id || "", requestedQty: 10 },
  ]);
  const [countNotes, setCountNotes] = useState<string>("");
  const [countFormError, setCountFormError] = useState<string>("");
  const [countSubmitting, startCountTransition] = useTransition();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (todayCountRequest || hasDeparted) {
      setShowOptionalCountScreen(false);
      return;
    }
    try {
      if (sessionStorage.getItem(skipStorageKey) === "1") {
        setShowOptionalCountScreen(false);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [todayCountRequest, hasDeparted, skipStorageKey]);

  const handleCancelCountScreen = () => {
    try {
      sessionStorage.setItem(skipStorageKey, "1");
    } catch {
      // Ignore storage restrictions
    }
    setShowOptionalCountScreen(false);
  };

  const handleAddCountItem = () => {
    const available = products.find((p) => !countItems.some((ri) => ri.productId === p.id));
    setCountItems((prev) => [
      ...prev,
      { productId: (available || products[0])?.id || "", requestedQty: 5 },
    ]);
  };

  const handleRemoveCountItem = (idx: number) => {
    if (countItems.length <= 1) return;
    setCountItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCountItemChange = (idx: number, field: "productId" | "requestedQty", val: string) => {
    setCountItems((prev) =>
      prev.map((item, i) =>
        i === idx
          ? { ...item, [field]: field === "requestedQty" ? Math.max(0, Number(val) || 0) : val }
          : item
      )
    );
  };

  const handleCountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCountFormError("");

    const validItems = countItems
      .filter((it) => it.productId && Number(it.requestedQty) > 0)
      .map((it) => ({
        productId: it.productId,
        productName: products.find((p) => p.id === it.productId)?.name || "Product",
        requestedQty: Number(it.requestedQty),
      }));

    if (validItems.length === 0) {
      setCountFormError("Please enter valid quantities for at least one product, or click Cancel to continue directly to deliveries.");
      return;
    }

    startCountTransition(async () => {
      const res = await submitDeliveryCountRequest({
        date: countDate,
        items: validItems,
        notes: countNotes,
      });
      if (res.error) {
        setCountFormError(res.error);
      } else {
        toast.success("Daily count request submitted! You can also continue recording deliveries.");
        setShowOptionalCountScreen(false);
        router.refresh();
      }
    });
  };

  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedCustomers, setSelectedCustomers] = useState<CustomerRecord[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState<boolean>(false);

  // ── Loaded & Assigned Cylinder Products ────────────────────────────────────
  const loadedProductMap = new Map<string, number>();
  if (todayTrip?.items && Array.isArray(todayTrip.items)) {
    for (const item of todayTrip.items) {
      if (item.productId && Number(item.loaded) > 0) {
        loadedProductMap.set(item.productId, (loadedProductMap.get(item.productId) || 0) + Number(item.loaded));
      }
    }
  }
  if (loadedProductMap.size === 0 && todayCountRequest?.fulfilledItems && Array.isArray(todayCountRequest.fulfilledItems)) {
    for (const item of todayCountRequest.fulfilledItems) {
      if (item.productId && Number(item.loadedQty) > 0) {
        loadedProductMap.set(item.productId, (loadedProductMap.get(item.productId) || 0) + Number(item.loadedQty));
      }
    }
  }

  const assignedProductMap = new Map<string, number>();
  if (
    loadedProductMap.size === 0 &&
    todayCountRequest &&
    todayCountRequest.status !== "REJECTED" &&
    Array.isArray(todayCountRequest.items)
  ) {
    for (const item of todayCountRequest.items) {
      if (item.productId && Number(item.requestedQty) > 0) {
        assignedProductMap.set(item.productId, (assignedProductMap.get(item.productId) || 0) + Number(item.requestedQty));
      }
    }
  }

  const cylinderProducts = products.filter((p) => p.isCylinder !== false);
  const baseCylinderProducts = cylinderProducts.length > 0 ? cylinderProducts : products;

  const hasVehicleLoadedProducts = loadedProductMap.size > 0;
  const hasAssignedProducts = !hasVehicleLoadedProducts && assignedProductMap.size > 0;

  // Strictly filter dropdown ONLY to loaded cylinders, else assigned/requested cylinders, else cylinder types only
  const availableProducts = hasVehicleLoadedProducts
    ? products.filter((p) => loadedProductMap.has(p.id))
    : hasAssignedProducts
    ? products.filter((p) => assignedProductMap.has(p.id))
    : baseCylinderProducts;

  const defaultInitialProd = availableProducts.length === 1 ? availableProducts[0].id : "";
  const initialAutoPay = defaultInitialProd ? calcAutoPayment(defaultInitialProd, availableProducts, "1", "", "CASH") : {};

  const [form, setForm] = useState<DeliveryForm>({
    productId: defaultInitialProd,
    deliveredQty: "1",
    returnedQty: "1",
    pendingQty: "0",
    emptyPending: "0",
    bookingQty: "1",
    extraCharges: "",
    cashCollected: initialAutoPay.cashCollected || "",
    creditAmount: initialAutoPay.creditAmount || "",
    pendingAmount: "",
    paymentMode: "CASH",
    partialCollectionMode: "CASH",
    partialCollectionOther: "",
    notes: "",
    date: todayStr(),
    otherPaymentApp: "",
    utrNo: "",
    upiAccountId: upiSelection?.primaryAccountId ?? upiSelection?.accounts[0]?.id ?? "",
    upiRequestId: "",
    upiQrConfirmed: false,
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [, startTransition] = useTransition();
  const [historyExpanded, setHistoryExpanded] = useState(false);

  // ── Delivery Proof Photos state ──────────────────────────────────────────────
  const [proofPhotos, setProofPhotos] = useState<{
    paymentReceiptUrl: string | null;
    customerCardUrl: string | null;
    additionalImageUrl: string | null;
  }>({ paymentReceiptUrl: null, customerCardUrl: null, additionalImageUrl: null });

  const [photoUploading, setPhotoUploading] = useState<{
    payment_receipt: boolean;
    customer_card: boolean;
    additional: boolean;
  }>({ payment_receipt: false, customer_card: false, additional: false });

  // ── Location (optional — captured fresh every time wizard opens) ─────────────
  const { location, captureLocation, resetLocation } = useLocation({ timeout: 10000, highAccuracy: true });

  async function uploadProofPhoto(
    file: File,
    type: "payment_receipt" | "customer_card" | "additional"
  ) {
    setPhotoUploading((prev) => ({ ...prev, [type]: true }));
    setFormError("");
    try {
      // Compress image client-side to prevent 413 (Content Too Large) from high-res phone cameras
      const processedFile = await compressImage(file);

      const fd = new FormData();
      fd.append("file", processedFile);
      fd.append("deliveryId", "pending");
      fd.append("type", type);
      // Pass location GPS if selected/captured
      if (location.lat != null) fd.append("lat", location.lat.toString());
      if (location.lng != null) fd.append("lng", location.lng.toString());
      if (location.accuracy != null) fd.append("accuracy", location.accuracy.toString());
      // Pass customer & delivery agent info for tamper-evident Geo-tag stamp
      if (selectedCustomers.length === 1) {
        fd.append("customerId", selectedCustomers[0].customerCode || selectedCustomers[0].id);
        fd.append("customerName", selectedCustomers[0].name);
      } else if (selectedCustomers.length > 1) {
        fd.append("customerId", `${selectedCustomers.length} Customers`);
        fd.append("customerName", selectedCustomers.map((c) => c.name).slice(0, 3).join(", "));
      }
      if (userName) {
        fd.append("deliveryBoyName", userName);
      }

      const res = await fetch("/api/upload-delivery-proof", { method: "POST", body: fd });
      
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Non-JSON response (e.g., reverse-proxy HTML error)
      }

      if (!res.ok || !data?.url) {
        if (res.status === 413) {
          throw new Error("Photo is too large (maximum size is 50 MB). Please try again or take a new photo.");
        }
        throw new Error(data?.error ?? `Upload failed (${res.status}: ${res.statusText || "Server error"})`);
      }

      const key = type === "payment_receipt"
        ? "paymentReceiptUrl"
        : type === "customer_card"
        ? "customerCardUrl"
        : "additionalImageUrl";
      setProofPhotos((prev) => ({ ...prev, [key]: data.url as string }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Photo upload failed. Try again.");
    } finally {
      setPhotoUploading((prev) => ({ ...prev, [type]: false }));
    }
  }

  const todayDeliveries = deliveries.filter((d) => isToday(d.date));
  const pastDeliveries = deliveries.filter((d) => !isToday(d.date));

  const todayCylinders = todayDeliveries.reduce((a, d) => a + d.deliveredQty, 0);
  const todayTotals = todayDeliveries.reduce(
    (acc, d) => {
      const isDom = d.customer.type === "DOMESTIC";
      const isPartial = d.paymentMode === "PARTIAL";
      const isCredit = d.paymentMode === "CREDIT";
      const isCash = d.paymentMode === "CASH";
      const isOnline = ["PhonePe", "GPay", "Paytm", "Paybook", "Others"].includes(d.paymentMode);

      let cashVal = 0;
      let onlineVal = 0;
      let creditVal = 0;

      if (isCash) {
        cashVal = d.cashCollected;
      } else if (isCredit) {
        creditVal = d.creditAmount || 0;
      } else if (isPartial) {
        cashVal = d.cashCollected;
        if (isDom) {
          onlineVal = d.creditAmount || 0;
        } else {
          creditVal = d.creditAmount || 0;
        }
      } else if (isOnline) {
        onlineVal = d.cashCollected;
      }

      acc.cash += cashVal;
      acc.online += onlineVal;
      acc.udhari += creditVal;
      return acc;
    },
    { cash: 0, online: 0, udhari: 0 }
  );
  const todayPending = todayDeliveries.reduce((a, d) => a + d.pendingQty, 0);
  const todayCustomers = todayDeliveries.length;

  function openWizard() {
    setStep(1);
    setSelectedCustomers([]);
    setMultiSelectMode(false);
    const initialProd = availableProducts.length === 1 ? availableProducts[0].id : "";
    const autoPay = initialProd ? calcAutoPayment(initialProd, availableProducts, "1", "", "CASH") : {};
    setForm({
      productId: initialProd,
      deliveredQty: "1",
      returnedQty: "1",
      pendingQty: "0",
      emptyPending: "0",
      bookingQty: "1",
      extraCharges: "",
      cashCollected: autoPay.cashCollected || "",
      creditAmount: autoPay.creditAmount || "",
      pendingAmount: "",
      paymentMode: "CASH",
      partialCollectionMode: "CASH",
      partialCollectionOther: "",
      notes: "",
      date: todayStr(),
      otherPaymentApp: "",
      utrNo: "",
      upiAccountId: upiSelection?.primaryAccountId ?? upiSelection?.accounts[0]?.id ?? "",
      upiRequestId: "",
      upiQrConfirmed: false,
    });
    setFormError("");
    resetLocation();
    setProofPhotos({ paymentReceiptUrl: null, customerCardUrl: null, additionalImageUrl: null });
    setPhotoUploading({ payment_receipt: false, customer_card: false, additional: false });
    setWizardOpen(true);
    // Location is intentionally NOT auto-captured.
    // The user must explicitly tap the location button if desired.
  }

  function goStep2() {
    if (selectedCustomers.length === 0) { setFormError("Please find and select at least one customer first."); return; }
    setFormError("");
    setStep(2);
    // Location is NOT auto-captured here — user must tap the button
  }

  function goStep3() {
    if (!form.productId) { setFormError("Please select a product."); return; }
    if (!form.deliveredQty || Number(form.deliveredQty) < 0) { setFormError("Delivered quantity cannot be negative."); return; }
    if (Number(form.deliveredQty) === 0 && Number(form.pendingQty) === 0) { setFormError("Enter cylinders delivered or mark as pending."); return; }
    if (form.paymentMode === "Others" && !(form.otherPaymentApp || "").trim()) {
      setFormError("Please specify the payment app name.");
      return;
    }
    if (form.paymentMode === "Paybook" && (!form.cashCollected || Number(form.cashCollected) <= 0)) {
      setFormError("Please enter the amount paid with booking.");
      return;
    }
    if (form.paymentMode === "PARTIAL") {
      if (!Number(form.cashCollected) && !Number(form.creditAmount) && !Number(form.pendingAmount)) {
        setFormError("For partial payment, enter cash collected and/or online/credit amount.");
        return;
      }
      const isDomesticSelection = selectedCustomers.every((c) => c.type === "DOMESTIC");
      if (isDomesticSelection && (!form.partialCollectionMode || form.partialCollectionMode === "CASH")) {
        setFormError("Please select which online payment method (PhonePe, GPay, Paytm, or Others) was used.");
        return;
      }
      if (form.partialCollectionMode === "Others" && !form.partialCollectionOther.trim()) {
        setFormError("Please specify the app name for partial payment method.");
        return;
      }
    }
    // Photo validation — all photos are optional
    setFormError("");
    setStep(3);
  }

  function handleSubmit() {
    if (selectedCustomers.length === 0) return;
    // Location is optional — submit even without GPS
    setSubmitting(true);
    const fd = new FormData();
    if (selectedCustomers.length === 1) {
      fd.append("customerId", selectedCustomers[0].id);
    } else {
      fd.append("customerIds", JSON.stringify(selectedCustomers.map((c) => c.id)));
    }
    fd.append("productId", form.productId);
    fd.append("deliveredQty", form.deliveredQty);
    fd.append("returnedQty", form.returnedQty);
    fd.append("pendingQty", form.pendingQty);
    fd.append("cashCollected", form.cashCollected || "0");
    fd.append("creditAmount", form.creditAmount);
    if (form.pendingAmount) fd.append("pendingAmount", form.pendingAmount);
    if (form.extraCharges) fd.append("extraCharges", form.extraCharges);
    fd.append("paymentMode", form.paymentMode === "Others" ? (form.otherPaymentApp || "Others").trim() : form.paymentMode);
    fd.append("partialCollectionMode", form.partialCollectionMode === "Others" ? (form.partialCollectionOther || "Others").trim() : (form.partialCollectionMode || "CASH"));
    fd.append("notes", form.notes || "");
    fd.append("date", form.date);
    fd.append("deliveredById", userId);
    // Attach GPS only if successfully captured (optional)
    if (location.lat != null) fd.append("deliveryLat", location.lat.toString());
    if (location.lng != null) fd.append("deliveryLng", location.lng.toString());
    if (location.accuracy != null) fd.append("deliveryAccuracy", location.accuracy.toString());
    // ── Append proof photo URLs ──
    if (proofPhotos.paymentReceiptUrl) fd.append("paymentReceiptUrl", proofPhotos.paymentReceiptUrl);
    if (proofPhotos.customerCardUrl) fd.append("customerCardUrl", proofPhotos.customerCardUrl);
    if (proofPhotos.additionalImageUrl) fd.append("additionalImageUrl", proofPhotos.additionalImageUrl);
    if (form.utrNo.trim()) fd.append("utrNo", form.utrNo.trim());
    if (form.upiAccountId && form.upiAccountId !== "legacy-default") {
      fd.append("upiAccountId", form.upiAccountId);
    }
    if (selectedCustomers.length === 1 && form.upiRequestId) fd.append("upiRequestId", form.upiRequestId);

    startTransition(async () => {
      if (selectedCustomers.length === 1) {
        const res = await createDeliveryRecord(fd);
        setSubmitting(false);
        if ("error" in res && res.error) { setFormError(res.error); setStep(2); return; }
        if (res.delivery) {
          setDeliveries((prev) => [res.delivery as unknown as DeliveryRecord, ...prev]);
          setWizardOpen(false);
          toast.success("Delivery recorded successfully!");
        }
      } else {
        const res = await createMultipleDeliveryRecords(fd);
        setSubmitting(false);
        if ("error" in res && res.error) { setFormError(res.error); setStep(2); return; }
        if (res.deliveries && res.deliveries.length > 0) {
          setDeliveries((prev) => [
            ...(res.deliveries as unknown as DeliveryRecord[]),
            ...prev,
          ]);
          setWizardOpen(false);
          toast.success(`${res.deliveries.length} customer deliveries recorded!`);
        }
      }
    });
  }

  const selectedProduct = products.find((p) => p.id === form.productId);

  // Group past deliveries by date
  const pastByDate: Record<string, DeliveryRecord[]> = {};
  pastDeliveries.forEach((d) => {
    const key = fmtDate(d.date);
    if (!pastByDate[key]) pastByDate[key] = [];
    pastByDate[key].push(d);
  });

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Vehicle banner */}
      {assignedVehicle && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A]" style={{ borderTopColor: "#2563EB" }}>
          <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-800/60 flex items-center justify-center flex-shrink-0">
            <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Assigned Vehicle
            </p>
            <p className="text-sm font-bold font-mono text-slate-900 dark:text-white truncate">
              {assignedVehicle.vehicleNo}
              <span className="ml-2 font-normal text-xs font-sans text-slate-500 dark:text-slate-400">
                {assignedVehicle.vehicleName} · {assignedVehicle.vehicleType}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <ErpMiniStatTile
          label="Delivered Today"
          value={todayCylinders}
          unit="cyl"
          subtext="Cylinders delivered"
          icon={<Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          accentColor="#2563EB"
        />
        <ErpMiniStatTile
          label="Collected (Cash + Online)"
          value={formatCurrency(todayTotals.cash + todayTotals.online)}
          subtext={`Cash: ${formatCurrency(todayTotals.cash)} · Online: ${formatCurrency(todayTotals.online)}`}
          icon={<Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          accentColor="#10B981"
        />
        <ErpMiniStatTile
          label="Pending"
          value={todayPending}
          unit="cyl"
          subtext="Need follow-up"
          icon={<Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
          accentColor={todayPending > 0 ? "#D97706" : "#10B981"}
        />
        <ErpMiniStatTile
          label="Customers"
          value={todayCustomers}
          subtext="Visited today"
          icon={<Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
          accentColor="#7C3AED"
        />
      </div>

      {/* Step 1 Flow (Optional): Daily Count Request Screen shown first if not submitted/skipped today */}
      {showOptionalCountScreen ? (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 overflow-hidden" style={{ borderTopColor: "#2563EB" }}>
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Daily Delivery Count Request</h2>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                    Optional
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {assignedVehicle
                    ? `Vehicle: ${assignedVehicle.vehicleNo} (${assignedVehicle.vehicleName})`
                    : "Request today's cylinder load for Godown approval & filling"}
                </p>
              </div>
            </div>

            <Link
              href="/delivery-boy/delivery-count"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto"
            >
              View Past Requests
            </Link>
          </div>

          <form onSubmit={handleCountSubmit} className="p-4 sm:p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date for Delivery Load <span className="text-rose-500">*</span>
              </label>
              <CalendarPicker
                value={countDate}
                onChange={setCountDate}
                clearable={false}
                className="w-full sm:w-64"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Products &amp; Cylinder Count
                </label>
                <button
                  type="button"
                  onClick={handleAddCountItem}
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Product
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {countItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={item.productId}
                      onChange={(e) => handleCountItemChange(idx, "productId", e.target.value)}
                      className="flex-1 text-xs px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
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
                        onChange={(e) => handleCountItemChange(idx, "requestedQty", e.target.value)}
                        className="w-full text-xs font-mono tabular-nums px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none text-right pr-8"
                      />
                      <span className="absolute right-2.5 top-2 text-xs text-slate-400 dark:text-slate-500">cyl</span>
                    </div>

                    {countItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCountItem(idx)}
                        className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        title="Remove row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="mt-2 text-right text-xs font-semibold text-slate-600 dark:text-slate-400">
                Total Requested:{" "}
                <span className="text-blue-600 dark:text-blue-400 text-sm font-mono tabular-nums font-bold">
                  {countItems.reduce((sum, it) => sum + (Number(it.requestedQty) || 0), 0)} cylinders
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Notes or Special Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={countNotes}
                onChange={(e) => setCountNotes(e.target.value)}
                placeholder="e.g. Extra cylinders for commercial route..."
                className="w-full text-xs px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-md focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>

            {countFormError && (
              <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {countFormError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={countSubmitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
              >
                {countSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Submitting Request...
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="w-3.5 h-3.5" /> Submit Count Request
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Message below count request screen + Cancel button */}
          <div className="mx-4 sm:mx-5 mb-4 sm:mb-5 p-4 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Daily count request is optional (not compulsory)</p>
                <p className="text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                  You do not need to submit a daily count request to log customer deliveries. Submit the request above only if you need Godown loading/fuel approval, or click <strong>Cancel</strong> to skip and start recording deliveries directly.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelCountScreen}
              disabled={countSubmitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors shrink-0 self-start sm:self-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        </div>
      ) : (
      <>
      {/* Synchronized Workflow Banner: Vehicle loading & optional request status (never locks deliveries) */}
      {!isDeparted ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 text-blue-950 dark:text-blue-200">
          <div className="flex items-start gap-3">
            <ClipboardCheck className="w-5 h-5 flex-shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
            <div className="text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                  {!todayCountRequest
                    ? "Daily Count Request is Optional"
                    : todayCountRequest.status === "PENDING"
                    ? "Optional Load Request Pending Approval"
                    : todayCountRequest.status === "APPROVED"
                    ? "Load Request Approved • Waiting for Godown"
                    : todayCountRequest.status === "REJECTED"
                    ? "Load Request Not Approved"
                    : "Direct Delivery Mode Active"}
                </p>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  Deliveries Unlocked
                </span>
              </div>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300 text-xs">
                {!hasVehicleAssigned ? (
                  "No vehicle is assigned yet, but you can still record customer deliveries directly below."
                ) : !todayCountRequest ? (
                  <>
                    You can record deliveries directly below without submitting a daily count request, or optionally submit a load request for Godown filling.
                  </>
                ) : todayCountRequest.status === "PENDING" ? (
                  <>
                    Your optional load request (<strong className="font-mono">{todayCountRequest.totalRequested} cylinders</strong>) is awaiting Admin/Manager approval. You can still record deliveries below.
                  </>
                ) : todayCountRequest.status === "APPROVED" ? (
                  <>
                    Your load request is <strong>approved</strong>! Waiting for Godown keeper to load your vehicle — you can also record deliveries below.
                  </>
                ) : todayCountRequest.status === "REJECTED" ? (
                  <>
                    Your load request was <strong>rejected</strong>, but daily count requests are optional so you can continue recording deliveries below.
                  </>
                ) : (
                  `Vehicle (${assignedVehicle.vehicleNo}) ready — you can record deliveries anytime.`
                )}
              </p>
            </div>
          </div>

          {!todayCountRequest ? (
            <button
              type="button"
              onClick={() => setShowOptionalCountScreen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 rounded-md text-xs font-semibold shrink-0 self-start sm:self-auto cursor-pointer"
            >
              Request Today&apos;s Load (Optional)
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Link
              href="/delivery-boy/delivery-count"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 rounded-md text-xs font-semibold shrink-0 self-start sm:self-auto"
            >
              View Request Status
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      ) : (
        /* Vehicle Loaded Live Stock Tracker */
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 border-t-2 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderTopColor: "#2563EB" }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap font-mono">
                <span>Vehicle Dispatched: {assignedVehicle.vehicleNo}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-sans text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  <Check className="w-2.5 h-2.5" /> Ready for Deliveries
                </span>
              </p>
              <div className="flex items-center gap-3 text-xs mt-0.5 text-slate-600 dark:text-slate-400 font-mono tabular-nums flex-wrap">
                <span>
                  Loaded: <strong className="text-blue-600 dark:text-blue-400">{todayTrip?.cylindersLoaded ?? todayCountRequest?.totalLoaded ?? 0} cyl</strong>
                </span>
                <span>•</span>
                <span>
                  Delivered: <strong className="text-emerald-600 dark:text-emerald-400">{todayCylinders} cyl</strong>
                </span>
                <span>•</span>
                <span>
                  Remaining:{" "}
                  <strong className="text-amber-600 dark:text-amber-400">
                    {Math.max(0, (todayTrip?.cylindersLoaded ?? todayCountRequest?.totalLoaded ?? 0) - todayCylinders)} cyl
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <Link
            href="/delivery-boy/delivery-count"
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold flex items-center gap-1"
          >
            Load Details <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
      )}

      {/* Today header + Add button */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Today — {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </h3>
          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {todayDeliveries.length} delivery record{todayDeliveries.length !== 1 ? "s" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={openWizard}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Delivery
        </button>
      </div>

      {/* Today's deliveries */}
      {todayDeliveries.length === 0 ? (
        <div className="rounded-lg py-14 flex flex-col items-center justify-center bg-white dark:bg-[#0F172A] border border-dashed border-slate-300 dark:border-slate-700">
          <Truck className="w-10 h-10 mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No deliveries recorded today</p>
          <p className="text-xs mt-1 mb-4 text-slate-400 dark:text-slate-500">
            Tap &apos;Add Delivery&apos; and use the connection number to find a customer
          </p>
          <button
            type="button"
            onClick={openWizard}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add First Delivery
          </button>
        </div>
      ) : (
        <DeliveryTable deliveries={todayDeliveries} />
      )}
      </>
      )}

      {/* Past 7-day history */}
      {Object.keys(pastByDate).length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setHistoryExpanded((v) => !v)}
            className="flex items-center gap-2 text-xs font-semibold mb-3 w-full text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <CalendarDays className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            Last 7 Days History
            <span className="ml-auto text-[11px] text-slate-400 dark:text-slate-500">
              {historyExpanded ? "Hide ▲" : "Show ▼"}
            </span>
          </button>
          {historyExpanded && (
            <div className="space-y-4">
              {Object.entries(pastByDate).map(([date, recs]) => (
                <div key={date}>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-xs font-semibold font-mono text-slate-600 dark:text-slate-300">{date}</span>
                    <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {recs.reduce((a, r) => a + r.deliveredQty, 0)} cyl · {(() => {
                        const totalColl = recs.reduce((acc, r) => {
                          const isDom = r.customer.type === "DOMESTIC";
                          const isPartial = r.paymentMode === "PARTIAL";
                          if (isPartial && isDom) {
                            return acc + r.cashCollected + (r.creditAmount || 0);
                          }
                          return acc + r.cashCollected;
                        }, 0);
                        return formatCurrency(totalColl);
                      })()}
                    </span>
                  </div>
                  <DeliveryTable deliveries={recs} compact />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Wizard Modal ────────────────────────────────────────────────────── */}
      <Modal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title={step === 1 ? "Step 1 — Find Customer" : step === 2 ? "Step 2 — Delivery Details" : "Step 3 — Review & Confirm"}
        size="xl"
      >
        <div>
          {step === 1 && (
            <>
              <Step1FindCustomer
                customers={customers}
                selectedCustomers={selectedCustomers}
                onChangeSelected={(next) => {
                  setSelectedCustomers(next);
                  setFormError("");
                }}
                multiSelectMode={multiSelectMode}
                onChangeMultiMode={(multi) => {
                  setMultiSelectMode(multi);
                  setFormError("");
                }}
              />
              {/* Show location CTA at step 1 — user taps to capture, never auto-captures */}
              <div className="mt-4">
                <LocationStatusCard
                  location={location}
                  onCapture={captureLocation}
                  showWhenIdle
                  label="Delivery Location"
                />
              </div>
              {formError && (
                <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span className="text-xs font-medium">{formError}</span>
                </div>
              )}
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setWizardOpen(false)}
                  className="flex-1 py-2 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={goStep2}
                  disabled={selectedCustomers.length === 0}
                  className="flex-2 flex items-center justify-center gap-2 px-6 py-2 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 transition-colors cursor-pointer"
                  style={{ flex: 2 }}
                >
                  Next: Delivery Details{selectedCustomers.length > 1 ? ` (${selectedCustomers.length})` : ""} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}

          {step === 2 && selectedCustomers.length > 0 && (
            <>
              {/* Location status — optional, non-blocking */}
              <div className="mb-3">
                <LocationStatusCard
                  location={location}
                  onCapture={captureLocation}
                  showWhenIdle
                  label="Delivery Location"
                />
              </div>
              <Step2DeliveryDetails
                customers={selectedCustomers}
                products={availableProducts}
                form={form}
                onChange={(f) =>
                  setForm((prev) => {
                    const next = { ...prev, ...f };
                    const amountChanged =
                      ("cashCollected" in f && f.cashCollected !== prev.cashCollected) ||
                      ("creditAmount" in f && f.creditAmount !== prev.creditAmount) ||
                      ("paymentMode" in f && f.paymentMode !== prev.paymentMode) ||
                      ("partialCollectionMode" in f &&
                        f.partialCollectionMode !== prev.partialCollectionMode);
                    const explicitlyTouchingQr =
                      "upiRequestId" in f || "upiQrConfirmed" in f;
                    if (amountChanged && !explicitlyTouchingQr && (prev.upiRequestId || prev.upiQrConfirmed)) {
                      next.upiRequestId = "";
                      next.upiQrConfirmed = false;
                      toast.info("Amount or mode changed — please regenerate the UPI QR.");
                    }
                    return next;
                  })
                }
                error={formError}
                proofPhotos={proofPhotos}
                photoUploading={photoUploading}
                onUploadPhoto={uploadProofPhoto}
                location={location}
                hasVehicleLoadedProducts={hasVehicleLoadedProducts}
                hasAssignedProducts={hasAssignedProducts}
                loadedCountMap={loadedProductMap}
                assignedCountMap={assignedProductMap}
                upiSelection={upiSelection}
              />
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => { setStep(1); setFormError(""); }}
                  className="flex items-center gap-1 py-2 px-4 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={goStep3}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer transition-colors">
                  Review Delivery{selectedCustomers.length > 1 ? ` (${selectedCustomers.length})` : ""} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}

          {step === 3 && selectedCustomers.length > 0 && (
            <>
              {/* Location status on review — optional */}
              <div className="mb-3">
                <LocationStatusCard
                  location={location}
                  onCapture={captureLocation}
                  showWhenIdle
                  label="Delivery Location"
                />
              </div>
              <Step3Review
                customers={selectedCustomers}
                form={form}
                product={selectedProduct}
                proofPhotos={proofPhotos}
                location={location}
              />
              {formError && (
                <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span className="text-xs font-medium">{formError}</span>
                </div>
              )}
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => { setStep(2); setFormError(""); }}
                  className="flex items-center gap-1 py-2 px-4 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <ChevronLeft className="w-4 h-4" /> Edit
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Recording...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />{" "}
                      {selectedCustomers.length > 1
                        ? `Confirm ${selectedCustomers.length} Deliveries`
                        : "Confirm Delivery"}
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}

// ─── Payment mode badge helper ────────────────────────────────────────────────

function PaymentBadge({ mode }: { mode: string }) {
  const cfg: Record<string, { label: string; cls: string }> = {
    CASH: { label: "Cash", cls: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" },
    CREDIT: { label: "Udhari", cls: "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60" },
    PARTIAL: { label: "Partial", cls: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" },
    PhonePe: { label: "PhonePe", cls: "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/60" },
    GPay: { label: "GPay", cls: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60" },
    Paytm: { label: "Paytm", cls: "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60" },
    Paybook: { label: "Paybook", cls: "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/60" },
  };
  const c = cfg[mode] ?? { label: mode, cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${c.cls}`}>
      {c.label}
    </span>
  );
}

// ─── Delivery table ───────────────────────────────────────────────────────────

function DeliveryTable({ deliveries, compact = false }: { deliveries: DeliveryRecord[]; compact?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
      {/* Mobile Vertical Cards (< 768px) */}
      <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {deliveries.map((d) => {
          const isDom = d.customer.type === "DOMESTIC";
          const isPartial = d.paymentMode === "PARTIAL";
          const isCredit = d.paymentMode === "CREDIT";
          const isCash = d.paymentMode === "CASH";
          const isOnline = ["PhonePe", "GPay", "Paytm", "Paybook", "Others"].includes(d.paymentMode);
          let cashVal = 0, onlineVal = 0, creditVal = 0;
          if (isCash) cashVal = d.cashCollected;
          else if (isCredit) creditVal = d.creditAmount || 0;
          else if (isPartial) {
            cashVal = d.cashCollected;
            if (isDom) onlineVal = d.creditAmount || 0;
            else creditVal = d.creditAmount || 0;
          } else if (isOnline) onlineVal = d.cashCollected;

          return (
            <div key={`mob-dt-${d.id}`} className="p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{d.customer.name}</p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    {d.customer.phone}{d.customer.customerCode ? ` · #${d.customer.customerCode}` : ""}
                  </p>
                </div>
                <PaymentBadge mode={d.paymentMode || "CASH"} />
              </div>
              {(d.utrNo || d.upiAccount) && (
                <p className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                  {d.upiAccount ? `${d.upiAccount.label}` : ""}{d.upiAccount && d.utrNo ? " · " : ""}{d.utrNo ? `UTR: ${d.utrNo}` : ""}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <p className="text-[10px] uppercase text-slate-400 dark:text-slate-500">Product</p>
                  <p className="text-slate-700 dark:text-slate-300 truncate">{d.product.name}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-400 dark:text-slate-500">Del / Ret / Pen</p>
                  <p className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">{d.deliveredQty} / {d.returnedQty || 0} / {d.pendingQty || 0}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-400 dark:text-slate-500">Amount</p>
                  <p className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    {cashVal > 0 ? formatCurrency(cashVal) : onlineVal > 0 ? formatCurrency(onlineVal) : creditVal > 0 ? `${formatCurrency(creditVal)} (Cr)` : "—"}
                  </p>
                </div>
              </div>
              {!compact && <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500">{fmtTime(d.createdAt)}</p>}
            </div>
          );
        })}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Customer</th>
              <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Product</th>
              <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Delivered</th>
              <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Returned</th>
              <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pending</th>
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Cash</th>
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Online</th>
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Udhari</th>
              <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Mode</th>
              {!compact && <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Time</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {deliveries.map((d) => {
              const isDom = d.customer.type === "DOMESTIC";
              const isPartial = d.paymentMode === "PARTIAL";
              const isCredit = d.paymentMode === "CREDIT";
              const isCash = d.paymentMode === "CASH";
              const isOnline = ["PhonePe", "GPay", "Paytm", "Paybook", "Others"].includes(d.paymentMode);

              let cashVal = 0;
              let onlineVal = 0;
              let creditVal = 0;

              if (isCash) {
                cashVal = d.cashCollected;
              } else if (isCredit) {
                creditVal = d.creditAmount || 0;
              } else if (isPartial) {
                cashVal = d.cashCollected;
                if (isDom) {
                  onlineVal = d.creditAmount || 0;
                } else {
                  creditVal = d.creditAmount || 0;
                }
              } else if (isOnline) {
                onlineVal = d.cashCollected;
              }

              return (
                <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{d.customer.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{d.customer.phone}</span>
                      {d.customer.customerCode && (
                        <span className="flex items-center gap-0.5 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                          <Hash className="w-2.5 h-2.5" />{d.customer.customerCode}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium ${
                          d.customer.type === "DOMESTIC"
                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                            : "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300"
                        }`}
                      >
                        {d.customer.type === "DOMESTIC" ? "Regular" : "Commercial"}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{d.product.name}</td>
                  <td className="px-4 py-3 text-center font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">{d.deliveredQty}</td>
                  <td className="px-4 py-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">{d.returnedQty || "—"}</td>
                  <td className={`px-4 py-3 text-center font-mono tabular-nums font-medium ${d.pendingQty > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {d.pendingQty > 0 ? d.pendingQty : "—"}
                  </td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${cashVal > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {cashVal > 0 ? formatCurrency(cashVal) : "—"}
                  </td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${onlineVal > 0 ? "text-violet-600 dark:text-violet-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {onlineVal > 0 ? formatCurrency(onlineVal) : "—"}
                  </td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${creditVal > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>
                    {creditVal > 0 ? formatCurrency(creditVal) : "—"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex flex-col items-center gap-0.5">
                      <PaymentBadge mode={d.paymentMode || "CASH"} />
                      {d.upiAccount && (
                        <span className="text-[10px] text-violet-600 dark:text-violet-400 font-medium">
                          {d.upiAccount.label}
                        </span>
                      )}
                      {d.utrNo && (
                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                          UTR: {d.utrNo}
                        </span>
                      )}
                    </div>
                  </td>
                  {!compact && (
                    <td className="px-4 py-3 text-center text-[11px] font-mono text-slate-400 dark:text-slate-500">
                      {fmtTime(d.createdAt)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {(() => {
              const totals = deliveries.reduce(
                (acc, d) => {
                  const isDom = d.customer.type === "DOMESTIC";
                  const isPartial = d.paymentMode === "PARTIAL";
                  const isCredit = d.paymentMode === "CREDIT";
                  const isCash = d.paymentMode === "CASH";
                  const isOnline = ["PhonePe", "GPay", "Paytm", "Paybook", "Others"].includes(d.paymentMode);

                  let cashVal = 0;
                  let onlineVal = 0;
                  let creditVal = 0;

                  if (isCash) {
                    cashVal = d.cashCollected;
                  } else if (isCredit) {
                    creditVal = d.creditAmount || 0;
                  } else if (isPartial) {
                    cashVal = d.cashCollected;
                    if (isDom) {
                      onlineVal = d.creditAmount || 0;
                    } else {
                      creditVal = d.creditAmount || 0;
                    }
                  } else if (isOnline) {
                    onlineVal = d.cashCollected;
                  }

                  acc.cash += cashVal;
                  acc.online += onlineVal;
                  acc.udhari += creditVal;
                  return acc;
                },
                { cash: 0, online: 0, udhari: 0 }
              );

              return (
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800">
                  <td colSpan={2} className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Total ({deliveries.length} records)
                  </td>
                  <td className="px-4 py-2.5 text-center text-xs font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                    {deliveries.reduce((a, d) => a + d.deliveredQty, 0)}
                  </td>
                  <td className="px-4 py-2.5 text-center text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {deliveries.reduce((a, d) => a + d.returnedQty, 0)}
                  </td>
                  <td className="px-4 py-2.5 text-center text-xs font-mono tabular-nums font-medium text-amber-600 dark:text-amber-400">
                    {deliveries.reduce((a, d) => a + d.pendingQty, 0) || "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                    {totals.cash > 0 ? formatCurrency(totals.cash) : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono tabular-nums font-bold text-violet-600 dark:text-violet-400">
                    {totals.online > 0 ? formatCurrency(totals.online) : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                    {totals.udhari > 0 ? formatCurrency(totals.udhari) : "—"}
                  </td>
                  <td />
                  {!compact && <td />}
                </tr>
              );
            })()}
          </tfoot>
        </table>
      </div>
    </div>
  );
}
