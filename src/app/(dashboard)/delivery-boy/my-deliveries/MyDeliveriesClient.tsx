"use client";

import { useState, useTransition, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import { StatsCard } from "@/components/ui/StatsCard";
import { formatCurrency } from "@/lib/utils";
import {
  Plus, Truck, Package, Wallet, Users, Hash, Search,
  CheckCircle2, XCircle, ChevronRight, ChevronLeft, User,
  Building2, Phone, MapPin, FileText, Cylinder, IndianRupee,
  Barcode, RotateCcw, Clock, CalendarDays, CreditCard,
  AlertCircle, Check, Camera, UploadCloud, Loader2, Eye, X,
  ClipboardCheck, Trash2,
} from "lucide-react";
import { createDeliveryRecord, createMultipleDeliveryRecords } from "@/app/actions/deliveries";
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
  "w-full px-3 py-2.5 rounded-lg text-[13px] border outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const inputSty = { borderColor: "#D4D4D8", background: "#FAFAFA", color: "#18181B" };
const labelCls = "block text-[12px] font-medium mb-1.5";
const labelSty = { color: "#52525B" };

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepIndicator({ step }: { step: 1 | 2 | 3 }) {
  const steps = ["Find Customer", "Delivery Details", "Review & Confirm"];
  return (
    <div className="flex items-center gap-0 mb-6">
      {steps.map((label, i) => {
        const num = i + 1;
        const done = step > num;
        const active = step === num;
        return (
          <div key={num} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold transition-all"
                style={done
                  ? { background: "#16A34A", color: "#fff" }
                  : active
                    ? { background: "#2563EB", color: "#fff" }
                    : { background: "#E4E4E7", color: "#A1A1AA" }}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : num}
              </div>
              <span
                className="text-[10px] font-medium whitespace-nowrap"
                style={{ color: active ? "#2563EB" : done ? "#16A34A" : "#A1A1AA" }}
              >
                {label}
              </span>
            </div>
            {i < 2 && (
              <div
                className="flex-1 h-0.5 mx-2 mb-4"
                style={{ background: step > num ? "#16A34A" : "#E4E4E7" }}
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
      className={`w-full text-left rounded-xl p-3.5 transition-all relative ${
        isExact ? "ring-2 ring-emerald-500 shadow-xs" : ""
      }`}
      style={{
        border: selected ? "2px solid #2563EB" : isExact ? "1px solid #10B981" : "1px solid #E4E4E7",
        background: selected ? "#EFF6FF" : isExact ? "#F0FDF4" : "#FAFAFA",
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <div className="flex items-start gap-3">
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-[13px] text-white flex-shrink-0"
          style={{ background: isDomestic ? "#2563EB" : "#7C3AED" }}
        >
          {c.name.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-[14px]" style={{ color: "#18181B" }}>
              {highlightQuery ? highlightMatch(c.name, highlightQuery) : c.name}
            </span>
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
              style={isDomestic
                ? { background: "#EFF6FF", color: "#2563EB" }
                : { background: "#F5F3FF", color: "#7C3AED" }}
            >
              {isDomestic ? <User className="w-2.5 h-2.5" /> : <Building2 className="w-2.5 h-2.5" />}
              {isDomestic ? "Regular" : "Commercial"}
            </span>
            {isExact && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                <Check className="w-2.5 h-2.5" /> Exact Match
              </span>
            )}
            {sourceBadge && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                {sourceBadge}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            <span className="flex items-center gap-1 text-[12px]" style={{ color: "#71717A" }}>
              <Phone className="w-3 h-3" />
              {highlightQuery ? highlightMatch(c.phone, highlightQuery) : c.phone}
            </span>
            {c.customerCode && (
              <span className="flex items-center gap-1 text-[12px] font-mono font-semibold" style={{ color: "#2563EB" }}>
                <Hash className="w-3 h-3" />
                {highlightQuery ? highlightMatch(c.customerCode, highlightQuery) : c.customerCode}
              </span>
            )}
            {!isDomestic && c.contactPerson && (
              <span className="flex items-center gap-1 text-[12px]" style={{ color: "#71717A" }}>
                <User className="w-3 h-3" />{c.contactPerson}
              </span>
            )}
            {!isDomestic && c.businessType && (
              <span className="flex items-center gap-1 text-[12px]" style={{ color: "#71717A" }}>
                <Building2 className="w-3 h-3" />{c.businessType}
              </span>
            )}
          </div>
          {c.address && (
            <div className="flex items-center gap-1 mt-0.5 text-[11px]" style={{ color: "#A1A1AA" }}>
              <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
              <span className="truncate">{c.address}</span>
            </div>
          )}
        </div>
        {selected ? (
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: "#2563EB" }} />
        ) : isExact ? (
          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-1 rounded-md hidden sm:inline-block">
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
        <div className="flex items-center gap-1 p-1 rounded-xl w-fit" style={{ background: "#F4F4F5" }}>
          <button
            type="button"
            onClick={() => setSearchMode("conn")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all"
            style={searchMode === "conn"
              ? { background: "#FFFFFF", color: "#18181B", boxShadow: "0 1px 3px rgba(0,0,0,0.1)" }
              : { color: "#71717A" }}
          >
            <Barcode className="w-3.5 h-3.5" /> Connection No.
          </button>
          <button
            type="button"
            onClick={() => setSearchMode("name")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all"
            style={searchMode === "name"
              ? { background: "#FFFFFF", color: "#18181B", boxShadow: "0 1px 3px rgba(0,0,0,0.1)" }
              : { color: "#71717A" }}
          >
            <Search className="w-3.5 h-3.5" /> Name / Phone
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeQuery && (
            <span className="text-[11px] font-medium text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Instant Search (0ms)
            </span>
          )}

          {/* Single vs Multiple Customer Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-xl" style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
            <button
              type="button"
              onClick={() => {
                onChangeMultiMode(false);
                if (selectedCustomers.length > 1) {
                  onChangeSelected([selectedCustomers[0]]);
                }
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all"
              style={!multiSelectMode
                ? { background: "#2563EB", color: "#FFFFFF", boxShadow: "0 1px 2px rgba(37,99,235,0.25)" }
                : { color: "#1D4ED8" }}
            >
              <User className="w-3 h-3" /> Single
            </button>
            <button
              type="button"
              onClick={() => onChangeMultiMode(true)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all"
              style={multiSelectMode
                ? { background: "#2563EB", color: "#FFFFFF", boxShadow: "0 1px 2px rgba(37,99,235,0.25)" }
                : { color: "#1D4ED8" }}
            >
              <Users className="w-3 h-3" />
              Multiple{selectedCustomers.length > 0 ? ` (${selectedCustomers.length})` : ""}
            </button>
          </div>
        </div>
      </div>

      {/* Multi-select Selected Customers Tray */}
      {multiSelectMode && (
        <div className="mb-4 rounded-xl p-3 border border-blue-200 bg-blue-50/70">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-blue-800 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              Selected Customers ({selectedCustomers.length})
            </span>
            {selectedCustomers.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeSelected([])}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-700"
              >
                Clear All
              </button>
            )}
          </div>
          {selectedCustomers.length === 0 ? (
            <p className="text-[11px] text-blue-700/80">
              Search and tap multiple customers below to add them to this delivery batch.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {selectedCustomers.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-zinc-800 border border-blue-200 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: c.type === "DOMESTIC" ? "#2563EB" : "#7C3AED" }} />
                  <span className="max-w-[140px] truncate">{c.name}</span>
                  {c.customerCode && (
                    <span className="text-[10px] font-mono text-blue-600">#{c.customerCode}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onChangeSelected(selectedCustomers.filter((sc) => sc.id !== c.id))}
                    className="text-zinc-400 hover:text-rose-600 transition-colors"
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
            <label className={labelCls} style={labelSty}>
              Enter Connection Number
              <span className="ml-1 text-[11px] font-normal" style={{ color: "#A1A1AA" }}>
                (or scan / type customer registration code)
              </span>
            </label>
            <div className="relative">
              <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#A1A1AA" }} />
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
                className={inputCls}
                style={{ ...inputSty, paddingLeft: "2.5rem", fontSize: "16px", letterSpacing: "0.05em" }}
              />
              {connNo && (
                <button
                  type="button"
                  onClick={() => {
                    setConnNo("");
                    if (!multiSelectMode) onChangeSelected([]);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                >
                  <XCircle className="w-4 h-4" style={{ color: "#A1A1AA" }} />
                </button>
              )}
            </div>
          </div>

          {/* Exact Match Banner with 1-click select/add */}
          {connExactMatch && (!selected || multiSelectMode) && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                <div>
                  <p className="text-[13px] font-bold text-emerald-900">
                    Exact Match Found: {connExactMatch.name}
                  </p>
                  <p className="text-[11px] text-emerald-700">
                    Code #{connExactMatch.customerCode} · {connExactMatch.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleCustomer(connExactMatch, true)}
                className="px-3 py-1.5 rounded-lg text-[12px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors whitespace-nowrap"
              >
                {multiSelectMode
                  ? (selectedIds.has(connExactMatch.id) ? "Remove ✓" : "+ Add Customer ↵")
                  : "Select Customer ↵"}
              </button>
            </div>
          )}

          {/* Live Searching Indicator */}
          {isSearchingServer && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs border border-blue-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              <span>Checking complete database in real time...</span>
            </div>
          )}

          {/* Results List */}
          {activeResults.length > 0 && (!selected || multiSelectMode) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                <span>
                  {totalMatches > 10 ? `Top 10 of ${totalMatches} Matches` : `${activeResults.length} Match${activeResults.length > 1 ? "es" : ""}`}
                </span>
                <span className="text-[10px] lowercase text-zinc-400">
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
            <div className="flex items-center gap-2 px-3 py-3 rounded-lg" style={{ background: "#FEF2F2", border: "1px solid #FCA5A5" }}>
              <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#DC2626" }} />
              <div>
                <p className="text-[12px] font-medium" style={{ color: "#DC2626" }}>No customer found</p>
                <p className="text-[11px]" style={{ color: "#DC2626" }}>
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
                  <CheckCircle2 className="w-4 h-4" style={{ color: "#16A34A" }} />
                  <span className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: "#16A34A" }}>
                    Customer Verified
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMultiMode(true);
                    setConnNo("");
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Another Customer
                </button>
              </div>
              <CustomerCard c={selected} selected />
              <button
                type="button"
                onClick={() => { onChangeSelected([]); setConnNo(""); }}
                className="mt-2 text-[12px] flex items-center gap-1"
                style={{ color: "#71717A" }}
              >
                <RotateCcw className="w-3 h-3" /> Search again
              </button>
            </div>
          )}

          {/* Empty Prompt */}
          {!selected && !connNo && (
            <div className="px-4 py-6 rounded-xl text-center" style={{ background: "#F8F8F8", border: "1px dashed #D4D4D8" }}>
              <Barcode className="w-8 h-8 mx-auto mb-2" style={{ color: "#D4D4D8" }} />
              <p className="text-[13px] font-medium" style={{ color: "#71717A" }}>
                {multiSelectMode ? "Enter or scan connection numbers to add customers" : "Enter or scan the connection number"}
              </p>
              <p className="text-[11px] mt-1" style={{ color: "#A1A1AA" }}>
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
            <label className={labelCls} style={labelSty}>
              Search by Name, Mobile, or Address
            </label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#A1A1AA" }} />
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
                className={inputCls}
                style={{ ...inputSty, paddingLeft: "2.5rem" }}
              />
              {nameQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setNameQuery("");
                    if (!multiSelectMode) onChangeSelected([]);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                >
                  <XCircle className="w-4 h-4" style={{ color: "#A1A1AA" }} />
                </button>
              )}
            </div>
          </div>

          {/* Exact Match Banner with 1-click select/add */}
          {nameExactMatch && (!selected || multiSelectMode) && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                <div>
                  <p className="text-[13px] font-bold text-emerald-900">
                    Exact Match Found: {nameExactMatch.name}
                  </p>
                  <p className="text-[11px] text-emerald-700">
                    Phone: {nameExactMatch.phone} {nameExactMatch.customerCode ? `· Code #${nameExactMatch.customerCode}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleCustomer(nameExactMatch, true)}
                className="px-3 py-1.5 rounded-lg text-[12px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors whitespace-nowrap"
              >
                {multiSelectMode
                  ? (selectedIds.has(nameExactMatch.id) ? "Remove ✓" : "+ Add Customer ↵")
                  : "Select Customer ↵"}
              </button>
            </div>
          )}

          {/* Live Searching Indicator */}
          {isSearchingServer && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs border border-blue-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              <span>Checking complete database in real time...</span>
            </div>
          )}

          {/* Selected Customer View (Single Mode) */}
          {selected && !multiSelectMode && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" style={{ color: "#16A34A" }} />
                  <span className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: "#16A34A" }}>
                    Customer Selected
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMultiMode(true);
                    setNameQuery("");
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Another Customer
                </button>
              </div>
              <CustomerCard c={selected} selected />
              <button
                type="button"
                onClick={() => { onChangeSelected([]); setNameQuery(""); }}
                className="mt-2 text-[12px] flex items-center gap-1"
                style={{ color: "#71717A" }}
              >
                <RotateCcw className="w-3 h-3" /> Search again
              </button>
            </div>
          )}

          {/* Results List */}
          {activeResults.length > 0 && (!selected || multiSelectMode) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                <span>
                  {totalMatches > 10 ? `Top 10 of ${totalMatches} Results` : `${activeResults.length} Result${activeResults.length > 1 ? "s" : ""}`}
                </span>
                <span className="text-[10px] lowercase text-zinc-400">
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
            <div className="flex items-center gap-2 px-3 py-3 rounded-lg" style={{ background: "#FEF2F2", border: "1px solid #FCA5A5" }}>
              <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#DC2626" }} />
              <p className="text-[12px]" style={{ color: "#DC2626" }}>No customers found matching &quot;{nameQuery}&quot;</p>
            </div>
          )}

          {/* Empty Prompt */}
          {!selected && !nameQuery && (
            <div className="px-4 py-6 rounded-xl text-center" style={{ background: "#F8F8F8", border: "1px dashed #D4D4D8" }}>
              <Search className="w-8 h-8 mx-auto mb-2" style={{ color: "#D4D4D8" }} />
              <p className="text-[13px] font-medium" style={{ color: "#71717A" }}>
                {multiSelectMode ? "Search by name, phone, or code to select multiple customers" : "Instant search by name, phone, or code"}
              </p>
              <p className="text-[11px] mt-1" style={{ color: "#A1A1AA" }}>Results appear in real time without any delay</p>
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
}) {
  const customer = customers[0];
  const isMulti = customers.length > 1;
  const selectedProduct = products.find((p) => p.id === form.productId);
  const baseRate = selectedProduct && selectedProduct.saleRate > 0 ? selectedProduct.saleRate : 0;
  const dQty = Number(form.deliveredQty) || 0;
  const extraCharge = Number(form.extraCharges) || 0;
  const productSubtotal = baseRate * dQty;
  const totalValue = productSubtotal + extraCharge;

  const isDomestic = customers.every((c) => c.type === "DOMESTIC");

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
        <div className="px-4 py-3 rounded-xl mb-5 space-y-2" style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full flex items-center justify-center bg-blue-600 text-white flex-shrink-0">
                <Users className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="font-semibold text-[13px] text-blue-950">
                  {customers.length} Customers Selected
                </p>
                <p className="text-[11px] text-blue-700">
                  Same delivery details below will be recorded for each selected customer
                </p>
              </div>
            </div>
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: "#2563EB" }} />
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
            {customers.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-zinc-800 border border-blue-200"
              >
                {c.name}
                {c.customerCode ? <span className="font-mono text-[10px] text-blue-600">#{c.customerCode}</span> : null}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-5" style={{ background: "#F0FDF4", border: "1px solid #BBF7D0" }}>
          <div className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[12px] text-white flex-shrink-0"
            style={{ background: isDomestic ? "#2563EB" : "#7C3AED" }}>
            {customer.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-[13px]" style={{ color: "#18181B" }}>{customer.name}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px]" style={{ color: "#71717A" }}>{customer.phone}</span>
              {customer.customerCode && (
                <span className="flex items-center gap-0.5 text-[11px] font-mono" style={{ color: "#2563EB" }}>
                  <Hash className="w-2.5 h-2.5" />{customer.customerCode}
                </span>
              )}
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                style={isDomestic
                  ? { background: "#EFF6FF", color: "#2563EB" }
                  : { background: "#F5F3FF", color: "#7C3AED" }}>
                {isDomestic ? "Regular" : "Commercial"}
              </span>
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: "#16A34A" }} />
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg mb-4" style={{ background: "#FEF2F2", border: "1px solid #FCA5A5" }}>
          <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#DC2626" }} />
          <span className="text-[12px]" style={{ color: "#DC2626" }}>{error}</span>
        </div>
      )}

      <div className="space-y-5">

        {/* ── STEP A: Date ─────────────────────────────────────────────── */}
        <div className="rounded-xl p-4" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wide mb-3" style={{ color: "#71717A" }}>① Delivery Date</p>
          <CalendarPicker value={form.date} onChange={(val) => onChange({ date: val })} />
        </div>

        {/* ── STEP B: Product ───────────────────────────────────────────── */}
        <div className="rounded-xl p-4" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "#71717A" }}>② Product / Cylinder</p>
            {hasVehicleLoadedProducts ? (
              <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 flex items-center gap-1">
                <Truck className="w-3 h-3 text-blue-600" />
                Loaded Cylinders Only
              </span>
            ) : hasAssignedProducts ? (
              <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200 flex items-center gap-1">
                <ClipboardCheck className="w-3 h-3 text-indigo-600" />
                Assigned Cylinders Only
              </span>
            ) : (
              <span className="text-[10px] text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-full border border-zinc-200">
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
            style={inputSty}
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
            <p className="text-[11px] mt-2 text-emerald-700 font-medium flex items-center gap-1">
              <Check className="w-3 h-3" /> Rate ₹{selectedProduct.saleRate} auto-filled into payment amount
            </p>
          )}
        </div>

        {/* ── STEP C: Cylinder Count ────────────────────────────────────── */}
        <div className="rounded-xl p-4 space-y-3" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "#71717A" }}>③ Cylinder Count</p>

          {/* COMMERCIAL: 5-column layout */}
          {!isDomestic ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {/* 1. Booking Cylinder (Default 1, fully editable) */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#4F46E5" }}>Booking Cylinder</label>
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
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none transition-colors focus:border-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#FFFFFF", color: "#4F46E5" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Cylinders ordered (default 1)</p>
              </div>

              {/* 2. Delivered */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#2563EB" }}>Delivered</label>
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
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none transition-colors focus:border-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#FFFFFF", color: "#2563EB" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Full cylinders given</p>
              </div>

              {/* 3. Empty Returned */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#16A34A" }}>Empty Returned</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.returnedQty}
                  onChange={(e) => {
                    const rVal = Number(e.target.value) || 0;
                    const dVal = Number(form.deliveredQty) || 0;
                    const ep   = Math.max(0, dVal - rVal);
                    onChange({ returnedQty: e.target.value, emptyPending: ep.toString() });
                  }}
                  className="w-full px-2 py-2 rounded-lg text-[15px] font-bold text-center border outline-none transition-colors focus:border-green-500"
                  style={{ borderColor: "#16A34A", background: "#FFFFFF", color: "#16A34A" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Empty cylinders collected (default 1)</p>
              </div>

              {/* 4. Empty Pending */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#7C3AED" }}>Empty Pending</label>
                <input
                  type="number" inputMode="numeric" disabled readOnly
                  value={form.emptyPending}
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none select-none cursor-not-allowed opacity-80 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#EDE9FE", color: "#7C3AED" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Not returned (auto)</p>
              </div>

              {/* 5. Not Delivered (Cancelled) */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#D97706" }}>Not Delivered</label>
                <input
                  type="number" inputMode="numeric" disabled readOnly
                  value={form.pendingQty}
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none select-none cursor-not-allowed opacity-80 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#FFFBEB", color: "#D97706" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Cancelled (auto)</p>
              </div>
            </div>
          ) : (
            /* DOMESTIC: 4-column layout */
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {/* 1. Booking Cylinder (Default 1, fully editable) */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#4F46E5" }}>Booking Cylinder</label>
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
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none transition-colors focus:border-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#FFFFFF", color: "#4F46E5" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Cylinders ordered (default 1)</p>
              </div>

              {/* 2. Delivered */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#2563EB" }}>Delivered</label>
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
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none transition-colors focus:border-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#FFFFFF", color: "#2563EB" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Full cylinders given</p>
              </div>

              {/* 3. Empty Returned */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#16A34A" }}>Empty Returned</label>
                <input
                  type="number" inputMode="numeric" min="0"
                  value={form.returnedQty}
                  onChange={(e) => onChange({ returnedQty: e.target.value })}
                  className="w-full px-2 py-2 rounded-lg text-[15px] font-bold text-center border outline-none transition-colors focus:border-green-500"
                  style={{ borderColor: "#16A34A", background: "#FFFFFF", color: "#16A34A" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Empty cylinders collected (default 1)</p>
              </div>

              {/* 4. Not Delivered (Cancelled) */}
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "#D97706" }}>Not Delivered</label>
                <input
                  type="number" inputMode="numeric" disabled readOnly
                  value={form.pendingQty}
                  className="w-full px-3 py-2 rounded-lg text-[15px] font-bold text-center border outline-none select-none cursor-not-allowed opacity-80 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ borderColor: "#D4D4D8", background: "#FFFBEB", color: "#D97706" }}
                />
                <p className="text-[10px] mt-1 text-center" style={{ color: "#A1A1AA" }}>Cancelled (auto)</p>
              </div>
            </div>
          )}
        </div>

        {/* ── STEP D: Additional / Delivery Charges ─────────────────────── */}
        <div className="rounded-xl p-4" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "#71717A" }}>
              ④ Additional / Extra Charges (Location Based)
            </p>
            <span className="text-[10px] text-zinc-500 bg-zinc-200/60 px-2 py-0.5 rounded-full font-medium">
              Optional · Distance / Floor Fee
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 mb-2.5">
            Extra charge according to customer location or distance (directly updates total collected price)
          </p>
          <div className="relative">
            <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#A1A1AA" }} />
            <input
              type="number" min="0" step="1"
              value={form.extraCharges}
              onChange={(e) => {
                const newExtra = e.target.value;
                const auto = calcAutoPayment(form.productId, products, form.deliveredQty, newExtra, form.paymentMode);
                onChange({ extraCharges: newExtra, ...auto });
              }}
              placeholder="0.00 (e.g. 20, 50)"
              className={inputCls}
              style={{ ...inputSty, paddingLeft: "2.25rem" }}
            />
          </div>
          {Number(form.extraCharges) > 0 && selectedProduct && (
            <div className="mt-2 text-[11px] text-blue-700 bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-200 flex items-center justify-between">
              <span>Cylinders (₹{selectedProduct.saleRate} × {form.deliveredQty || 0} = ₹{(selectedProduct.saleRate * (Number(form.deliveredQty) || 0)).toFixed(0)}) + Extra (₹{form.extraCharges})</span>
              <span className="font-bold">= Total ₹{totalValue.toFixed(0)}</span>
            </div>
          )}
        </div>

        {/* ── STEP D: Payment Method ────────────────────────────────────── */}
        <div className="rounded-xl p-4" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wide mb-3" style={{ color: "#71717A" }}>④ Payment Method</p>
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
                  })}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg border text-left transition-all"
                  style={{
                    borderColor: active ? "#2563EB" : "#E4E4E7",
                    background: active ? "#EFF6FF" : "#FFFFFF",
                    color: active ? "#1D4ED8" : "#52525B",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  <span className="text-[14px]">{icon}</span>
                  <span className="text-[12px]">{label}</span>
                  {active && (
                    <CheckCircle2 className="w-3.5 h-3.5 ml-auto" style={{ color: "#2563EB" }} />
                  )}
                </button>
              );
            })}
          </div>

          {/* Others — custom app name */}
          {form.paymentMode === "Others" && (
            <div className="mt-3">
              <label className="block text-[11px] font-medium mb-1" style={{ color: "#71717A" }}>Specify Payment App *</label>
              <input
                type="text"
                required
                value={form.otherPaymentApp || ""}
                onChange={(e) => onChange({ otherPaymentApp: e.target.value })}
                placeholder="Enter payment app name..."
                className="w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors focus:border-blue-500"
                style={{ borderColor: "#D4D4D8", background: "#FFFFFF", color: "#18181B" }}
              />
            </div>
          )}
        </div>

        {/* ── STEP E: Payment Amount ────────────────────────────────────── */}
        {form.paymentMode !== "" && (
          <div className="rounded-xl p-4 space-y-4" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
            <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "#71717A" }}>⑤ Payment Amount</p>

            {/* ── CREDIT — full udhari (COMMERCIAL only) ── */}
            {form.paymentMode === "CREDIT" && (
              <>
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg" style={{ background: "#FEF3C7", border: "1px solid #FDE68A" }}>
                  <span className="text-[13px]">⚠️</span>
                  <p className="text-[11px] font-medium" style={{ color: "#92400E" }}>
                    <strong>Credit / Udhari selected</strong> — this amount will be added to the customer&apos;s Credit Ledger. Leave blank to auto-use product rate × qty.
                  </p>
                </div>
                <div>
                  <label className={labelCls} style={labelSty}>Credit / Udhari Amount (₹)</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#D97706" }} />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.cashCollected}
                      onChange={(e) => onChange({ cashCollected: e.target.value })}
                      placeholder={totalValue > 0 ? `Auto: ₹${totalValue.toFixed(0)}` : "Enter amount..."}
                      className={inputCls}
                      style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#F59E0B", background: "#FFFBEB" }}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1" style={{ color: "#92400E" }}>
                      📋 Rate: ₹{selectedProduct!.saleRate} × {form.deliveredQty || 0} = ₹{totalValue.toFixed(0)} (used if left blank)
                    </p>
                  )}
                </div>
              </>
            )}

            {/* ── CASH / PhonePe / GPay / Paytm / Paybook / Others — single amount ── */}
            {["CASH", "PhonePe", "GPay", "Paytm", "Paybook", "Others"].includes(form.paymentMode) && (
              <div>
                <label className={labelCls} style={labelSty}>
                  {form.paymentMode === "Paybook" ? "Amount Paid with Booking (₹)" : "Amount Collected (₹)"}
                </label>
                <div className="relative">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#A1A1AA" }} />
                  <input
                    type="number" min="0" step="0.01"
                    value={form.cashCollected}
                    onChange={(e) => onChange({ cashCollected: e.target.value })}
                    placeholder="0.00"
                    className={inputCls}
                    style={{ ...inputSty, paddingLeft: "2.25rem" }}
                  />
                </div>
                {totalValue > 0 && (
                  <p className="text-[11px] mt-1" style={{ color: "#A1A1AA" }}>
                    Rate: ₹{selectedProduct!.saleRate} × {form.deliveredQty || 0} = ₹{totalValue.toFixed(0)}
                  </p>
                )}
              </div>
            )}

            {/* ── PARTIAL — DOMESTIC: Cash + Online ── */}
            {form.paymentMode === "PARTIAL" && isDomestic && (
              <>
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg" style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
                  <span className="text-[13px]">💳</span>
                  <p className="text-[11px] font-medium" style={{ color: "#1D4ED8" }}>
                    <strong>Partial Payment</strong> — enter the cash collected first, then select the online payment method and enter that amount.
                  </p>
                </div>

                {/* Cash amount */}
                <div>
                  <label className={labelCls} style={labelSty}>Cash Collected (₹)</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#16A34A" }} />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.cashCollected}
                      onChange={(e) => {
                        const cashVal = Number(e.target.value) || 0;
                        const onlineAuto = totalValue > 0 ? Math.max(0, totalValue - cashVal).toFixed(2) : "";
                        onChange({ cashCollected: e.target.value, creditAmount: onlineAuto });
                      }}
                      placeholder="Cash amount received"
                      className={inputCls}
                      style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#BBF7D0", background: "#F0FDF4" }}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1" style={{ color: "#A1A1AA" }}>
                      Total: ₹{totalValue.toFixed(0)}
                    </p>
                  )}
                </div>

                {/* Online payment mode selector */}
                <div>
                  <label className={labelCls} style={labelSty}>Online Payment Via *</label>
                  <div className="grid grid-cols-2 gap-2">
                    {onlineModes.map(({ val, label }) => {
                      const active = form.partialCollectionMode === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onChange({ partialCollectionMode: val, partialCollectionOther: "" })}
                          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-medium transition-all"
                          style={{
                            borderColor: active ? "#2563EB" : "#E4E4E7",
                            background: active ? "#EFF6FF" : "#FFFFFF",
                            color: active ? "#1D4ED8" : "#52525B",
                          }}
                        >
                          {active && <CheckCircle2 className="w-3 h-3" style={{ color: "#2563EB" }} />}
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
                        className="w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors focus:border-blue-500"
                        style={{ borderColor: "#FCA5A5", background: "#FFF", color: "#18181B" }}
                      />
                    </div>
                  )}
                </div>

                {/* Online amount */}
                <div>
                  <label className={labelCls} style={labelSty}>Online Amount (₹)</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#7C3AED" }} />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.creditAmount}
                      onChange={(e) => onChange({ creditAmount: e.target.value })}
                      placeholder="Online amount received"
                      className={inputCls}
                      style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#DDD6FE", background: "#F5F3FF" }}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1" style={{ color: "#A1A1AA" }}>
                      Total: ₹{totalValue.toFixed(0)} — Cash: ₹{Number(form.cashCollected || 0).toFixed(0)} = Online: ₹{Math.max(0, totalValue - Number(form.cashCollected || 0)).toFixed(0)}
                    </p>
                  )}
                </div>

                {/* Pending / Unpaid Balance if partial cash+online is less than total */}
                {(Number(form.pendingQty) > 0 || (totalValue > 0 && (Number(form.cashCollected || 0) + Number(form.creditAmount || 0)) < totalValue) || Number(form.pendingAmount || 0) > 0) && (
                  <div>
                    <label className={labelCls} style={labelSty}>Pending Payment Due Later (₹) (Optional)</label>
                    <div className="relative">
                      <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#D97706" }} />
                      <input
                        type="number" min="0" step="0.01"
                        value={form.pendingAmount}
                        onChange={(e) => onChange({ pendingAmount: e.target.value })}
                        placeholder={totalValue > 0 ? `Remaining: ₹${Math.max(0, totalValue - Number(form.cashCollected || 0) - Number(form.creditAmount || 0)).toFixed(0)}` : "0"}
                        className={inputCls}
                        style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#FDE68A", background: "#FFFBEB" }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ── PARTIAL — COMMERCIAL: Collection mode + Cash + Credit/Udhari ── */}
            {form.paymentMode === "PARTIAL" && !isDomestic && (
              <>
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg" style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
                  <span className="text-[13px]">💳</span>
                  <p className="text-[11px] font-medium" style={{ color: "#1D4ED8" }}>
                    <strong>Partial Payment</strong> — select how the cash was collected, enter the cash amount, then enter the remaining credit/udhari.
                  </p>
                </div>

                {/* Cash collection method */}
                <div>
                  <label className={labelCls} style={labelSty}>Cash Collected Via *</label>
                  <div className="grid grid-cols-3 gap-2">
                    {collectionModes.map(({ val, label }) => {
                      const active = form.partialCollectionMode === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onChange({ partialCollectionMode: val, partialCollectionOther: "" })}
                          className="px-3 py-2 rounded-lg border text-center text-[12px] font-medium transition-all"
                          style={{
                            borderColor: active ? "#2563EB" : "#E4E4E7",
                            background: active ? "#EFF6FF" : "#FFFFFF",
                            color: active ? "#1D4ED8" : "#52525B",
                          }}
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
                        className="w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors focus:border-blue-500"
                        style={{ borderColor: "#FCA5A5", background: "#FFF", color: "#18181B" }}
                      />
                    </div>
                  )}
                </div>

                {/* Cash collected */}
                <div>
                  <label className={labelCls} style={labelSty}>Cash Collected (₹) *</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#16A34A" }} />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.cashCollected}
                      onChange={(e) => {
                        const cashVal = Number(e.target.value) || 0;
                        const udhariAuto = totalValue > 0 ? Math.max(0, totalValue - cashVal).toFixed(2) : "";
                        onChange({ cashCollected: e.target.value, creditAmount: udhariAuto });
                      }}
                      placeholder="Amount received now"
                      className={inputCls}
                      style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#BBF7D0", background: "#F0FDF4" }}
                    />
                  </div>
                </div>

                {/* Credit / udhari amount */}
                <div>
                  <label className={labelCls} style={labelSty}>Credit / Udhari Amount (₹) *</label>
                  <div className="relative">
                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#D97706" }} />
                    <input
                      type="number" min="0" step="0.01"
                      value={form.creditAmount}
                      onChange={(e) => onChange({ creditAmount: e.target.value })}
                      placeholder="Remaining amount on credit"
                      className={inputCls}
                      style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#FDE68A", background: "#FFFBEB" }}
                    />
                  </div>
                  {totalValue > 0 && (
                    <p className="text-[11px] mt-1" style={{ color: "#92400E" }}>
                      Total: ₹{totalValue.toFixed(0)} — Cash: ₹{Number(form.cashCollected || 0).toFixed(0)} = Udhari: ₹{Math.max(0, totalValue - Number(form.cashCollected || 0)).toFixed(0)}
                    </p>
                  )}
                </div>
              </>
            )}
            {/* ── Pending payment field when delivery has pending cylinders or shortfall ── */}
            {(Number(form.pendingQty) > 0 || Number(form.pendingAmount) > 0) && form.paymentMode !== "PARTIAL" && (
              <div>
                <label className={labelCls} style={labelSty}>Pending Payment Due Later (₹) (Optional)</label>
                <div className="relative">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#D97706" }} />
                  <input
                    type="number" min="0" step="0.01"
                    value={form.pendingAmount}
                    onChange={(e) => onChange({ pendingAmount: e.target.value })}
                    placeholder="Pending customer balance if not yet collected"
                    className={inputCls}
                    style={{ ...inputSty, paddingLeft: "2.25rem", borderColor: "#FDE68A", background: "#FFFBEB" }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP F: Notes ─────────────────────────────────────────────── */}
        <div className="rounded-xl p-4" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <p className="text-[11px] font-semibold uppercase tracking-wide mb-3" style={{ color: "#71717A" }}>⑥ Notes (Optional)</p>
          <div className="relative">
            <FileText className="absolute left-3 top-3 w-3.5 h-3.5" style={{ color: "#A1A1AA" }} />
            <textarea
              value={form.notes}
              onChange={(e) => onChange({ notes: e.target.value })}
              placeholder="Any remarks, issues, customer requests..."
              rows={2}
              className={inputCls}
              style={{ ...inputSty, paddingLeft: "2.25rem", resize: "none" }}
            />
          </div>
        </div>

        {/* ── STEP G: Delivery Proof Photos (with Geo-tag) ─────────────── */}
        <div className="rounded-xl p-4 space-y-3" style={{ background: "#F8F8F8", border: "1px solid #E4E4E7" }}>
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "#71717A" }}>
              ⑦ Delivery Proof Photos (Optional)
            </p>
            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-emerald-600" />
              Geo-tag & IST Timestamp Stamped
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
        className="rounded-xl border-2 transition-all p-3 space-y-2.5"
        style={{
          borderColor: value ? "#16A34A" : required && !displayUrl ? "#FCA5A5" : "#D4D4D8",
          background: value ? "#F0FDF4" : "#FAFAFA",
        }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-bold" style={{ color: "#18181B" }}>
            {label} {required && <span style={{ color: "#DC2626" }}>*</span>}
          </span>
          {uploading ? (
            <span
              className="text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1"
              style={{ background: "#DBEAFE", color: "#1D4ED8" }}
            >
              <Loader2 className="w-3 h-3 animate-spin" /> Uploading...
            </span>
          ) : value ? (
            <span
              className="text-[10px] font-bold px-2 py-0.5 rounded-full"
              style={{ background: "#DCFCE7", color: "#16A34A" }}
            >
              ✅ Uploaded
            </span>
          ) : required ? (
            <span className="text-[10px] font-semibold" style={{ color: "#DC2626" }}>Required</span>
          ) : (
            <span className="text-[10px]" style={{ color: "#A1A1AA" }}>Optional</span>
          )}
        </div>

        {/* Preview thumbnail with instant display */}
        {displayUrl && (
          <div
            className="relative rounded-lg overflow-hidden border border-zinc-200 group"
            style={{ aspectRatio: "16/9", background: "#09090B" }}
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
                className="absolute bottom-1.5 right-1.5 bg-black/75 hover:bg-black text-white text-[10px] font-medium px-2 py-1 rounded-md flex items-center gap-1 shadow-xs transition-opacity"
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
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg transition-all"
          style={{
            background: uploading ? "#F4F4F5" : value || displayUrl ? "#DCFCE7" : "#EFF6FF",
            color: uploading ? "#A1A1AA" : value || displayUrl ? "#16A34A" : "#2563EB",
            border: `1px solid ${uploading ? "#D4D4D8" : value || displayUrl ? "#86EFAC" : "#93C5FD"}`,
            fontSize: "12px",
            fontWeight: 600,
            cursor: uploading ? "not-allowed" : "pointer",
          }}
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
    form.notes ? { label: "Notes", value: form.notes } : null,
  ].filter(Boolean);

  return (
    <div>
      <StepIndicator step={3} />

      <div className="flex items-center gap-2 mb-4">
        <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "#F0FDF4" }}>
          <CheckCircle2 className="w-5 h-5" style={{ color: "#16A34A" }} />
        </div>
        <div>
          <p className="text-[14px] font-semibold" style={{ color: "#18181B" }}>Delivery Summary</p>
          <p className="text-[11px]" style={{ color: "#71717A" }}>Please review before submitting</p>
        </div>
      </div>

      <div className="rounded-xl overflow-hidden" style={{ border: "1px solid #E4E4E7" }}>
        {rows.map((row, i) => (
          <div
            key={i}
            className="flex items-start gap-3 px-4 py-2.5"
            style={{ background: i % 2 === 0 ? "#FAFAFA" : "#FFFFFF", borderBottom: "1px solid #F4F4F5" }}
          >
            <span className="text-[12px] w-28 flex-shrink-0 pt-0.5" style={{ color: "#71717A" }}>{row!.label}</span>
            <span
              className={`text-[13px] font-medium flex-1 ${(row as { mono?: boolean }).mono ? "font-mono" : ""}`}
              style={{
                color: (row as { highlight?: boolean }).highlight
                  ? "#2563EB"
                  : (row as { warn?: boolean }).warn
                    ? "#D97706"
                    : "#18181B",
              }}
            >
              {row!.value}
            </span>
          </div>
        ))}
      </div>

      {/* Proof Photo Thumbnails preview */}
      <div className="mt-4 p-3 rounded-xl bg-gray-50 border border-gray-200">
        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">📸 Delivery Proof Photos (Optional)</p>
        {(proofPhotos.paymentReceiptUrl || proofPhotos.customerCardUrl || proofPhotos.additionalImageUrl) ? (
          <div className="grid grid-cols-3 gap-2">
            {proofPhotos.paymentReceiptUrl && (
              <div
                className="rounded-lg overflow-hidden border border-gray-300 relative aspect-video bg-black cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setSelectedReviewPhoto({ url: proofPhotos.paymentReceiptUrl!, label: "Payment Receipt" })}
              >
                <img src={getPhotoDisplayUrl(proofPhotos.paymentReceiptUrl)} alt="Receipt" className="w-full h-full object-contain" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] font-medium text-center py-0.5">Receipt</span>
              </div>
            )}
            {proofPhotos.customerCardUrl && (
              <div
                className="rounded-lg overflow-hidden border border-gray-300 relative aspect-video bg-black cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setSelectedReviewPhoto({ url: proofPhotos.customerCardUrl!, label: "Customer Card Entry" })}
              >
                <img src={getPhotoDisplayUrl(proofPhotos.customerCardUrl)} alt="Card" className="w-full h-full object-contain" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] font-medium text-center py-0.5">Customer Card</span>
              </div>
            )}
            {proofPhotos.additionalImageUrl && (
              <div
                className="rounded-lg overflow-hidden border border-gray-300 relative aspect-video bg-black cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setSelectedReviewPhoto({ url: proofPhotos.additionalImageUrl!, label: "Extra Photo" })}
              >
                <img src={getPhotoDisplayUrl(proofPhotos.additionalImageUrl)} alt="Extra" className="w-full h-full object-contain" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] font-medium text-center py-0.5">Extra Photo</span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-gray-400 italic">No photos attached (optional)</p>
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
    <>
      {/* Vehicle banner */}
      {assignedVehicle && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-5"
          style={{ background: "#18181B", border: "1px solid #27272A" }}>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: "rgba(37,99,235,0.25)" }}>
            <Truck className="w-4 h-4" style={{ color: "#60A5FA" }} />
          </div>
          <div className="flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: "#52525B" }}>
              Assigned Vehicle
            </p>
            <p className="text-[14px] font-bold font-mono" style={{ color: "#FFFFFF" }}>
              {assignedVehicle.vehicleNo}
              <span className="ml-2 font-normal text-[12px] font-sans" style={{ color: "#A1A1AA" }}>
                {assignedVehicle.vehicleName} · {assignedVehicle.vehicleType}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatsCard
          title="Delivered Today"
          value={todayCylinders}
          subtitle="Cylinders"
          icon={<Package className="w-4 h-4" />}
          color="blue"
        />
        <StatsCard
          title="Collected (Cash + Online)"
          value={formatCurrency(todayTotals.cash + todayTotals.online)}
          subtitle={`Cash: ${formatCurrency(todayTotals.cash)} | Online: ${formatCurrency(todayTotals.online)}`}
          icon={<Wallet className="w-4 h-4" />}
          color="green"
        />
        <StatsCard
          title="Pending"
          value={todayPending}
          subtitle="Need follow-up"
          icon={<Clock className="w-4 h-4" />}
          color={todayPending > 0 ? "orange" : "green"}
        />
        <StatsCard
          title="Customers"
          value={todayCustomers}
          subtitle="Visited today"
          icon={<Users className="w-4 h-4" />}
          color="purple"
        />
      </div>

      {/* Step 1 Flow (Optional): Daily Count Request Screen shown first if not submitted/skipped today */}
      {showOptionalCountScreen ? (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden mb-6">
          <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold">Daily Delivery Count Request</h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/20 text-white border border-white/25">
                    Optional
                  </span>
                </div>
                <p className="text-xs text-blue-100 mt-0.5">
                  {assignedVehicle
                    ? `Vehicle: ${assignedVehicle.vehicleNo} (${assignedVehicle.vehicleName})`
                    : "Request today's cylinder load for Godown approval & filling"}
                </p>
              </div>
            </div>

            <Link
              href="/delivery-boy/delivery-count"
              className="text-xs font-semibold text-blue-100 hover:text-white underline underline-offset-2 self-start sm:self-auto"
            >
              View Past Requests
            </Link>
          </div>

          <form onSubmit={handleCountSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Date for Delivery Load <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={countDate}
                onChange={(e) => setCountDate(e.target.value)}
                className="w-full sm:w-64 text-sm px-3 py-2 border border-zinc-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-zinc-700">
                  Products &amp; Cylinder Count
                </label>
                <button
                  type="button"
                  onClick={handleAddCountItem}
                  className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-semibold"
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
                      className="flex-1 text-sm px-3 py-2 border border-zinc-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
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
                        className="w-full text-sm px-3 py-2 border border-zinc-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none text-right pr-8"
                      />
                      <span className="absolute right-2.5 top-2.5 text-xs text-zinc-400">cyl</span>
                    </div>

                    {countItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCountItem(idx)}
                        className="p-2 text-zinc-400 hover:text-rose-600 rounded-lg hover:bg-zinc-100 transition"
                        title="Remove row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="mt-2 text-right text-xs font-semibold text-zinc-600">
                Total Requested:{" "}
                <span className="text-blue-600 text-sm font-bold">
                  {countItems.reduce((sum, it) => sum + (Number(it.requestedQty) || 0), 0)} cylinders
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Notes or Special Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={countNotes}
                onChange={(e) => setCountNotes(e.target.value)}
                placeholder="e.g. Extra cylinders for commercial route..."
                className="w-full text-sm px-3 py-2 border border-zinc-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            {countFormError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {countFormError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={countSubmitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition shadow-sm disabled:opacity-50"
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
          <div className="mx-5 mb-5 p-4 rounded-xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <p className="font-semibold">Daily count request is optional (not compulsory)</p>
                <p className="text-amber-800 mt-0.5 leading-relaxed">
                  You do not need to submit a daily count request to log customer deliveries. Submit the request above only if you need Godown loading/fuel approval, or click <strong>Cancel</strong> to skip and start recording deliveries directly.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelCountScreen}
              disabled={countSubmitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-800 bg-white hover:bg-zinc-100 border border-zinc-300 rounded-xl transition shadow-xs shrink-0 self-start sm:self-center"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        </div>
      ) : (
      <>
      {/* Synchronized Workflow Banner: Vehicle loading & optional request status (never locks deliveries) */}
      {!isDeparted ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl mb-5 border bg-blue-50/70 border-blue-200 text-blue-950">
          <div className="flex items-start gap-3">
            <ClipboardCheck className="w-5 h-5 flex-shrink-0 mt-0.5 text-blue-600" />
            <div className="text-[13px]">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold">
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
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  Deliveries Unlocked
                </span>
              </div>
              <p className="mt-0.5 text-blue-800 text-xs">
                {!hasVehicleAssigned ? (
                  "No vehicle is assigned yet, but you can still record customer deliveries directly below."
                ) : !todayCountRequest ? (
                  <>
                    You can record deliveries directly below without submitting a daily count request, or optionally submit a load request for Godown filling.
                  </>
                ) : todayCountRequest.status === "PENDING" ? (
                  <>
                    Your optional load request (<strong>{todayCountRequest.totalRequested} cylinders</strong>) is awaiting Admin/Manager approval. You can still record deliveries below.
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
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold shadow-xs shrink-0 self-start sm:self-auto"
            >
              Request Today&apos;s Load (Optional)
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Link
              href="/delivery-boy/delivery-count"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold shadow-xs shrink-0 self-start sm:self-auto"
            >
              View Request Status
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      ) : (
        /* Vehicle Loaded Live Stock Tracker */
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-3.5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-zinc-900 flex items-center gap-2">
                Vehicle Dispatched: {assignedVehicle.vehicleNo}
                <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                  <Check className="w-2.5 h-2.5" /> Ready for Deliveries
                </span>
              </p>
              <div className="flex items-center gap-3 text-xs mt-0.5 text-zinc-600">
                <span>
                  Loaded: <strong className="text-blue-700">{todayTrip?.cylindersLoaded ?? todayCountRequest?.totalLoaded ?? 0} cyl</strong>
                </span>
                <span>•</span>
                <span>
                  Delivered: <strong className="text-emerald-700">{todayCylinders} cyl</strong>
                </span>
                <span>•</span>
                <span>
                  Remaining:{" "}
                  <strong className="text-amber-700">
                    {Math.max(0, (todayTrip?.cylindersLoaded ?? todayCountRequest?.totalLoaded ?? 0) - todayCylinders)} cyl
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <Link
            href="/delivery-boy/delivery-count"
            className="text-xs text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-1"
          >
            Load Details <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
      )}

      {/* Today header + Add button */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-[14px] font-semibold" style={{ color: "#18181B" }}>
            Today — {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
          <p className="text-[12px]" style={{ color: "#A1A1AA" }}>
            {todayDeliveries.length} delivery record{todayDeliveries.length !== 1 ? "s" : ""}
          </p>
        </div>
        <button
          onClick={openWizard}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-medium text-white transition-opacity hover:opacity-90"
          style={{ background: "#2563EB" }}
        >
          <Plus className="w-4 h-4" /> Add Delivery
        </button>
      </div>

      {/* Today's deliveries */}
      {todayDeliveries.length === 0 ? (
        <div className="rounded-xl py-14 flex flex-col items-center justify-center"
          style={{ background: "#FAFAFA", border: "1px dashed #D4D4D8" }}>
          <Truck className="w-10 h-10 mb-3" style={{ color: "#D4D4D8" }} />
          <p className="text-[14px] font-medium" style={{ color: "#71717A" }}>No deliveries recorded today</p>
          <p className="text-[12px] mt-1 mb-4" style={{ color: "#A1A1AA" }}>
            Tap &apos;Add Delivery&apos; and use the connection number to find a customer
          </p>
          <button 
            onClick={openWizard}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-medium text-white"
            style={{ background: "#2563EB" }}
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
        <div className="mt-6">
          <button
            onClick={() => setHistoryExpanded((v) => !v)}
            className="flex items-center gap-2 text-[13px] font-medium mb-3 w-full text-left"
            style={{ color: "#52525B" }}
          >
            <CalendarDays className="w-4 h-4" style={{ color: "#A1A1AA" }} />
            Last 7 Days History
            <span className="ml-auto text-[11px]" style={{ color: "#A1A1AA" }}>
              {historyExpanded ? "Hide ▲" : "Show ▼"}
            </span>
          </button>
          {historyExpanded && (
            <div className="space-y-4">
              {Object.entries(pastByDate).map(([date, recs]) => (
                <div key={date}>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-[12px] font-semibold" style={{ color: "#52525B" }}>{date}</span>
                    <div className="flex-1 h-px" style={{ background: "#E4E4E7" }} />
                    <span className="text-[11px]" style={{ color: "#A1A1AA" }}>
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
                <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg"
                  style={{ background: "#FEF2F2", border: "1px solid #FCA5A5" }}>
                  <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#DC2626" }} />
                  <span className="text-[12px]" style={{ color: "#DC2626" }}>{formError}</span>
                </div>
              )}
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setWizardOpen(false)}
                  className="flex-1 py-2.5 rounded-lg text-[13px] font-medium border"
                  style={{ borderColor: "#D4D4D8", color: "#52525B" }}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={goStep2}
                  disabled={selectedCustomers.length === 0}
                  className="flex-2 flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg text-[13px] font-medium text-white disabled:opacity-40 transition-opacity"
                  style={{ background: "#2563EB", flex: 2 }}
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
                onChange={(f) => setForm((prev) => ({ ...prev, ...f }))}
                error={formError}
                proofPhotos={proofPhotos}
                photoUploading={photoUploading}
                onUploadPhoto={uploadProofPhoto}
                location={location}
                hasVehicleLoadedProducts={hasVehicleLoadedProducts}
                hasAssignedProducts={hasAssignedProducts}
                loadedCountMap={loadedProductMap}
                assignedCountMap={assignedProductMap}
              />
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => { setStep(1); setFormError(""); }}
                  className="flex items-center gap-1 py-2.5 px-4 rounded-lg text-[13px] font-medium border"
                  style={{ borderColor: "#D4D4D8", color: "#52525B" }}>
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={goStep3}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-[13px] font-medium text-white"
                  style={{ background: "#2563EB" }}>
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
                <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg"
                  style={{ background: "#FEF2F2", border: "1px solid #FCA5A5" }}>
                  <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#DC2626" }} />
                  <span className="text-[12px]" style={{ color: "#DC2626" }}>{formError}</span>
                </div>
              )}
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => { setStep(2); setFormError(""); }}
                  className="flex items-center gap-1 py-2.5 px-4 rounded-lg text-[13px] font-medium border"
                  style={{ borderColor: "#D4D4D8", color: "#52525B" }}>
                  <ChevronLeft className="w-4 h-4" /> Edit
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-[13px] font-semibold text-white disabled:opacity-60 transition-opacity"
                  style={{ background: "#16A34A" }}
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
    </>
  );
}

// ─── Payment mode badge helper ────────────────────────────────────────────────

function PaymentBadge({ mode }: { mode: string }) {
  const cfg: Record<string, { label: string; bg: string; color: string }> = {
    CASH: { label: "Cash", bg: "#F0FDF4", color: "#16A34A" },
    CREDIT: { label: "Udhari", bg: "#FEF3C7", color: "#B45309" },
    PARTIAL: { label: "Partial", bg: "#EFF6FF", color: "#1D4ED8" },
    PhonePe: { label: "PhonePe", bg: "#F5F3FF", color: "#7C3AED" },
    GPay: { label: "GPay", bg: "#F0FDF4", color: "#059669" },
    Paytm: { label: "Paytm", bg: "#EFF6FF", color: "#2563EB" },
    Paybook: { label: "Paybook", bg: "#ECFDF5", color: "#047857" },
  };
  const c = cfg[mode] ?? { label: mode, bg: "#F4F4F5", color: "#52525B" };
  return (
    <span
      className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
      style={{ background: c.bg, color: c.color }}
    >
      {c.label}
    </span>
  );
}

// ─── Delivery table ───────────────────────────────────────────────────────────

function DeliveryTable({ deliveries, compact = false }: { deliveries: DeliveryRecord[]; compact?: boolean }) {
  return (
    <div className="rounded-xl overflow-hidden" style={{ border: "1px solid #E4E4E7" }}>
      {/* Mobile Vertical Cards (< 768px) */}
      <div className="block md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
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
                  <p className="font-semibold text-[13px] text-zinc-900 dark:text-zinc-100 truncate">{d.customer.name}</p>
                  <p className="text-[11px] text-zinc-400">
                    {d.customer.phone}{d.customer.customerCode ? ` · #${d.customer.customerCode}` : ""}
                  </p>
                </div>
                <PaymentBadge mode={d.paymentMode || "CASH"} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <p className="text-[10px] uppercase text-zinc-400">Product</p>
                  <p className="text-zinc-700 dark:text-zinc-300 truncate">{d.product.name}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-zinc-400">Del / Ret / Pen</p>
                  <p className="font-bold text-blue-600">{d.deliveredQty} / {d.returnedQty || 0} / {d.pendingQty || 0}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-zinc-400">Amount</p>
                  <p className="font-semibold text-emerald-600">
                    {cashVal > 0 ? formatCurrency(cashVal) : onlineVal > 0 ? formatCurrency(onlineVal) : creditVal > 0 ? `${formatCurrency(creditVal)} (Cr)` : "—"}
                  </p>
                </div>
              </div>
              {!compact && <p className="text-[10px] text-zinc-400">{fmtTime(d.createdAt)}</p>}
            </div>
          );
        })}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr style={{ background: "#F8F8F8", borderBottom: "1px solid #E4E4E7" }}>
              <th className="px-4 py-2.5 text-left font-medium" style={{ color: "#71717A" }}>Customer</th>
              <th className="px-4 py-2.5 text-left font-medium" style={{ color: "#71717A" }}>Product</th>
              <th className="px-4 py-2.5 text-center font-medium" style={{ color: "#71717A" }}>Delivered</th>
              <th className="px-4 py-2.5 text-center font-medium" style={{ color: "#71717A" }}>Returned</th>
              <th className="px-4 py-2.5 text-center font-medium" style={{ color: "#71717A" }}>Pending</th>
              <th className="px-4 py-2.5 text-right font-medium" style={{ color: "#71717A" }}>Cash</th>
              <th className="px-4 py-2.5 text-right font-medium" style={{ color: "#71717A" }}>Online</th>
              <th className="px-4 py-2.5 text-right font-medium" style={{ color: "#71717A" }}>Udhari</th>
              <th className="px-4 py-2.5 text-center font-medium" style={{ color: "#71717A" }}>Mode</th>
              {!compact && <th className="px-4 py-2.5 text-center font-medium" style={{ color: "#71717A" }}>Time</th>}
            </tr>
          </thead>
          <tbody>
            {deliveries.map((d, i) => {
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
                <tr key={d.id}
                  style={{ background: i % 2 === 0 ? "#FFFFFF" : "#FAFAFA", borderBottom: "1px solid #F4F4F5" }}>
                  <td className="px-4 py-3">
                    <p className="font-medium" style={{ color: "#18181B" }}>{d.customer.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-[11px]" style={{ color: "#A1A1AA" }}>{d.customer.phone}</span>
                      {d.customer.customerCode && (
                        <span className="flex items-center gap-0.5 text-[11px] font-mono" style={{ color: "#2563EB" }}>
                          <Hash className="w-2.5 h-2.5" />{d.customer.customerCode}
                        </span>
                      )}
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                        style={d.customer.type === "DOMESTIC"
                          ? { background: "#EFF6FF", color: "#2563EB" }
                          : { background: "#F5F3FF", color: "#7C3AED" }}
                      >
                        {d.customer.type === "DOMESTIC" ? "Regular" : "Commercial"}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[12px]" style={{ color: "#52525B" }}>{d.product.name}</td>
                  <td className="px-4 py-3 text-center font-bold" style={{ color: "#2563EB" }}>{d.deliveredQty}</td>
                  <td className="px-4 py-3 text-center" style={{ color: "#52525B" }}>{d.returnedQty || "—"}</td>
                  <td className="px-4 py-3 text-center font-medium"
                    style={{ color: d.pendingQty > 0 ? "#D97706" : "#A1A1AA" }}>
                    {d.pendingQty > 0 ? d.pendingQty : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold" style={{ color: cashVal > 0 ? "#16A34A" : "#A1A1AA" }}>
                    {cashVal > 0 ? formatCurrency(cashVal) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold" style={{ color: onlineVal > 0 ? "#7C3AED" : "#A1A1AA" }}>
                    {onlineVal > 0 ? formatCurrency(onlineVal) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold" style={{ color: creditVal > 0 ? "#B45309" : "#A1A1AA" }}>
                    {creditVal > 0 ? formatCurrency(creditVal) : "—"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <PaymentBadge mode={d.paymentMode || "CASH"} />
                  </td>
                  {!compact && (
                    <td className="px-4 py-3 text-center text-[11px]" style={{ color: "#A1A1AA" }}>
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
                <tr style={{ background: "#F8F8F8", borderTop: "1px solid #E4E4E7" }}>
                  <td colSpan={2} className="px-4 py-2.5 text-[12px] font-semibold" style={{ color: "#52525B" }}>
                    Total ({deliveries.length} records)
                  </td>
                  <td className="px-4 py-2.5 text-center text-[12px] font-bold" style={{ color: "#2563EB" }}>
                    {deliveries.reduce((a, d) => a + d.deliveredQty, 0)}
                  </td>
                  <td className="px-4 py-2.5 text-center text-[12px]" style={{ color: "#52525B" }}>
                    {deliveries.reduce((a, d) => a + d.returnedQty, 0)}
                  </td>
                  <td className="px-4 py-2.5 text-center text-[12px] font-medium" style={{ color: "#D97706" }}>
                    {deliveries.reduce((a, d) => a + d.pendingQty, 0) || "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-[12px] font-bold" style={{ color: "#16A34A" }}>
                    {totals.cash > 0 ? formatCurrency(totals.cash) : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-[12px] font-bold" style={{ color: "#7C3AED" }}>
                    {totals.online > 0 ? formatCurrency(totals.online) : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-[12px] font-bold" style={{ color: "#B45309" }}>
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
