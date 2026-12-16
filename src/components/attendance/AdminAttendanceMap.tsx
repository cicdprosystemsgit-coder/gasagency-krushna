"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Map, AdvancedMarker, InfoWindow, useMap } from "@vis.gl/react-google-maps";
import {
  Clock, MapPin, User, Search, RefreshCw, Eye, EyeOff,
  Navigation, Layers, AlertCircle, Wifi, WifiOff, ChevronRight,
} from "lucide-react";
import { GoogleMapsProvider } from "@/components/providers/GoogleMapsProvider";

// ── Color helpers ─────────────────────────────────────────────────────────────

const ROLE_COLORS: Record<string, { bg: string; text: string }> = {
  MANAGER: { bg: "#8b5cf6", text: "#f5f3ff" },
  STAFF: { bg: "#3b82f6", text: "#eff6ff" },
  DELIVERY_BOY: { bg: "#f97316", text: "#fff7ed" },
  GODOWN_KEEPER: { bg: "#10b981", text: "#ecfdf5" },
  CASHIER: { bg: "#ec4899", text: "#fdf2f8" },
  ADMIN: { bg: "#64748b", text: "#f8fafc" },
};

const STATUS_LABEL: Record<string, string> = {
  PRESENT: "Present", ABSENT: "Absent", HALF_DAY: "Half Day", ON_LEAVE: "On Leave",
};

// Custom Marker styling in Google Maps (uses pure HTML/React children inside AdvancedMarker)
function MarkerPin({ color, label, selected }: { color: string; label: string; selected: boolean }) {
  const sz = selected ? 38 : 30;
  return (
    <div
      style={{
        background: color,
        width: `${sz}px`,
        height: `${sz}px`,
        borderRadius: "50%",
        border: "3px solid white",
        boxShadow: selected
          ? `0 0 0 3px white, 0 0 0 5px ${color}, 0 2px 8px rgba(0,0,0,.25)`
          : "0 2px 8px rgba(0,0,0,.25)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "white",
        fontSize: "11px",
        fontWeight: "bold",
        transition: "all 0.2s ease-in-out",
        transform: "translate(-50%, -50%)", // Center on coordinate
      }}
    >
      {label}
    </div>
  );
}

// Custom Polyline helper component for Google Maps
function MapPolyline({ paths, options }: { paths: { lat: number; lng: number }[]; options?: google.maps.PolylineOptions }) {
  const map = useMap();
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map) return;

    polylineRef.current = new google.maps.Polyline({
      path: paths,
      map,
      ...options,
    });

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
      }
    };
  }, [map, paths, options]);

  return null;
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface LocationRecord {
  id: string; name: string; role: string; status: string;
  punchIn: Date | string | null; punchOut: Date | string | null;
  punchInLat: number | null; punchInLng: number | null;
  punchOutLat: number | null; punchOutLng: number | null;
}

interface Props {
  data: LocationRecord[];
  layer: "punchIn" | "punchOut" | "both";
  selectedDate?: string; // YYYY-MM-DD, used for polling
}

// ── Map auto-bounds ───────────────────────────────────────────────────────────

function AutoBounds({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (map && pts.length > 0 && !done.current) {
      const bounds = new google.maps.LatLngBounds();
      pts.forEach(([lat, lng]) => {
        bounds.extend({ lat, lng });
      });
      map.fitBounds(bounds);
      done.current = true;
    }
  }, [pts, map]);
  return null;
}

// ── POLL_MS: how often we fetch fresh data (30 s) ────────────────────────────
const POLL_MS = 30_000;

// ── Main Content component ────────────────────────────────────────────────────

function AdminAttendanceMapContent({ data: initialData, layer, selectedDate }: Props) {
  const [isClient, setIsClient] = useState(false);
  const [liveData, setLiveData] = useState<LocationRecord[]>(initialData);
  const [lastFetch, setLastFetch] = useState<Date>(new Date());
  const [polling, setPolling] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [countdown, setCountdown] = useState(POLL_MS / 1000);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showLegend, setShowLegend] = useState(false);

  useEffect(() => { setIsClient(true); }, []);

  // ── Fetch from API ──────────────────────────────────────────────────────────
  const fetchLive = useCallback(async () => {
    try {
      const qs = selectedDate ? `?date=${selectedDate}` : "";
      const res = await fetch(`/api/admin/attendance-live${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error("non-ok");
      const json = await res.json();
      setLiveData(json.data ?? []);
      setLastFetch(new Date());
      setFetchError(false);
      setCountdown(POLL_MS / 1000);
    } catch {
      setFetchError(true);
    }
  }, [selectedDate]);

  // ── Auto-poll every POLL_MS ─────────────────────────────────────────────────
  useEffect(() => {
    if (!isClient || !polling) return;
    fetchLive(); // immediate first fetch
    const interval = setInterval(fetchLive, POLL_MS);
    return () => clearInterval(interval);
  }, [isClient, polling, fetchLive]);

  // ── Countdown ticker ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!polling) return;
    const t = setInterval(() => setCountdown((c) => (c <= 1 ? POLL_MS / 1000 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [polling]);

  // ── Derived data ─────────────────────────────────────────────────────────────
  const allRoles = Array.from(new Set(liveData.map((d) => d.role))).sort();
  const allStatuses = Array.from(new Set(liveData.map((d) => d.status))).sort();

  const filtered = liveData.filter((r) => {
    if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (roleFilter !== "ALL" && r.role !== roleFilter) return false;
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    return true;
  });

  const withGPS = filtered.filter((r) => r.punchInLat || r.punchOutLat);
  const withoutGPS = filtered.filter((r) => !r.punchInLat && !r.punchOutLat && r.status !== "ABSENT");

  type Pin = {
    id: string; empId: string; name: string; role: string;
    type: "▶" | "■"; time: string; lat: number; lng: number; color: string;
  };

  const pins: Pin[] = [];
  filtered.forEach((r) => {
    const color = ROLE_COLORS[r.role]?.bg ?? "#6b7280";
    const selected = r.id === selectedId;
    if ((layer === "punchIn" || layer === "both") && r.punchInLat && r.punchInLng) {
      pins.push({
        id: `${r.id}-in`, empId: r.id, name: r.name, role: r.role, type: "▶",
        time: r.punchIn ? new Date(r.punchIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "--",
        lat: r.punchInLat, lng: r.punchInLng, color: selected ? "#2563eb" : color
      });
    }
    if ((layer === "punchOut" || layer === "both") && r.punchOutLat && r.punchOutLng) {
      pins.push({
        id: `${r.id}-out`, empId: r.id, name: r.name, role: r.role, type: "■",
        time: r.punchOut ? new Date(r.punchOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "--",
        lat: r.punchOutLat, lng: r.punchOutLng, color: selected ? "#dc2626" : "#dc2626"
      });
    }
  });

  const selEmp = filtered.find((r) => r.id === selectedId);
  
  const routeLinePaths =
    selEmp?.punchInLat && selEmp.punchInLng && selEmp.punchOutLat && selEmp.punchOutLng
      ? [
          { lat: selEmp.punchInLat, lng: selEmp.punchInLng },
          { lat: selEmp.punchOutLat, lng: selEmp.punchOutLng }
        ]
      : [];

  const bounds = pins.map((p) => [p.lat, p.lng] as [number, number]);

  const activePin = pins.find((p) => p.empId === selectedId);

  if (!isClient) {
    return (
      <div className="h-[520px] w-full rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
        Loading map...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">

      {/* ── Live Status Bar ───────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-3 sm:px-4 sm:py-2.5 flex flex-col lg:flex-row lg:flex-wrap lg:items-center gap-2.5 sm:gap-3">
        {/* Search */}
        <div className="relative w-full lg:flex-1 lg:min-w-[160px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input type="text" placeholder="Search employee…" value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-7 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600" />
        </div>

        {/* Role & Status filters */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full sm:w-auto py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold">
            <option value="ALL">All Roles</option>
            {allRoles.map((r) => <option key={r} value={r}>{r.replace(/_/g, " ")}</option>)}
          </select>

          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-auto py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-md text-xs bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold">
            <option value="ALL">All Statuses</option>
            {allStatuses.map((s) => <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>)}
          </select>
        </div>

        {/* Action toggles */}
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => setShowSidebar((v) => !v)}
            className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 py-1.5 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap">
            {showSidebar ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showSidebar ? "Hide" : "Show"} List
          </button>

          <button type="button" onClick={() => setPolling((v) => !v)}
            className={`flex-1 sm:flex-initial justify-center flex items-center gap-1.5 py-1.5 px-3 rounded-md border text-xs font-semibold font-mono tabular-nums transition whitespace-nowrap ${polling ? "border-emerald-300 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900"
              }`}>
            {polling ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {polling ? `Live (${countdown}s)` : "Paused"}
          </button>

          <button type="button" onClick={fetchLive}
            className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 py-1.5 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {/* Stats */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-x-3 gap-y-1 lg:ml-auto text-[11px] font-semibold font-mono tabular-nums pt-1 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800">
          {fetchError ? (
            <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1 font-sans"><AlertCircle className="w-3 h-3" /> Fetch failed</span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500">
              Updated {lastFetch.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          )}
          <div className="flex items-center gap-2.5">
            <span className="text-blue-600 dark:text-blue-400 flex items-center gap-1"><MapPin className="w-3 h-3" />{withGPS.length} on map</span>
            {withoutGPS.length > 0 && (
              <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1"><AlertCircle className="w-3 h-3" />{withoutGPS.length} no GPS</span>
            )}
          </div>
        </div>
      </div>

      {/* ── Main Panel (Map on top on mobile, side-by-side on lg+) ────────── */}
      <div className="flex flex-col lg:flex-row gap-4">

        {/* Sidebar (below map on mobile, left panel on desktop) */}
        {showSidebar && (
          <div className="order-2 lg:order-1 w-full lg:w-72 shrink-0 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col max-h-[340px] lg:max-h-[560px]">
            <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Employees ({filtered.length})
              </span>
              {selectedId && (
                <button type="button" onClick={() => setSelectedId(null)}
                  className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline">Clear</button>
              )}
            </div>
            <div className="overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-400 dark:text-slate-500 italic">No employees match filters</div>
              )}
              {filtered.map((emp) => {
                const hasGPS = !!(emp.punchInLat || emp.punchOutLat);
                const rc = ROLE_COLORS[emp.role] ?? { bg: "#64748b", text: "#fff" };
                const isSel = selectedId === emp.id;
                return (
                  <button type="button" key={emp.id} onClick={() => setSelectedId(isSel ? null : emp.id)}
                    className={`w-full flex items-start gap-2.5 px-3 py-2.5 text-left transition-all hover:bg-blue-50/70 dark:hover:bg-blue-950/30 ${isSel ? "bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-600" : ""}`}>
                    <div className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold mt-0.5"
                      style={{ background: rc.bg, color: rc.text }}>
                      {emp.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{emp.name}</span>
                        <ChevronRight className={`w-3 h-3 shrink-0 transition-transform ${isSel ? "rotate-90 text-blue-600 dark:text-blue-400" : "text-slate-300 dark:text-slate-600"}`} />
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                          style={{ background: rc.bg + "22", color: rc.bg }}>
                          {emp.role.replace(/_/g, " ")}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {STATUS_LABEL[emp.status] ?? emp.status}
                        </span>
                        {hasGPS
                          ? <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-0.5"><MapPin className="w-2.5 h-2.5" />GPS</span>
                          : <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 flex items-center gap-0.5"><Navigation className="w-2.5 h-2.5" />No GPS</span>
                        }
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[9px] font-mono tabular-nums">
                        {emp.punchIn && <span className="text-emerald-600 dark:text-emerald-400 font-bold">▶ {new Date(emp.punchIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>}
                        {emp.punchOut && <span className="text-rose-500 dark:text-rose-400 font-bold">■ {new Date(emp.punchOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>}
                        {!emp.punchIn && !emp.punchOut && <span className="text-slate-400 dark:text-slate-500">— No record</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {withoutGPS.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800 px-3 py-2 bg-amber-50 dark:bg-amber-950/40">
                <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1 font-mono tabular-nums">
                  <AlertCircle className="w-3 h-3" />
                  {withoutGPS.length} punched in without GPS
                </p>
                <p className="text-[9px] text-amber-600 dark:text-amber-400 mt-0.5 truncate">{withoutGPS.map((e) => e.name).join(", ")}</p>
              </div>
            )}
          </div>
        )}

        {/* Map (full width on top on mobile, right panel on desktop) */}
        <div className="order-1 lg:order-2 w-full flex-none lg:flex-1 relative rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden h-[380px] min-h-[380px] sm:h-[460px] sm:min-h-[460px] lg:h-[560px] lg:min-h-[560px]">
          {/* Live pulse badge */}
          {polling && (
            <div className="absolute top-3 left-3 z-[20] flex items-center gap-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-md px-2.5 py-1 border border-emerald-300 dark:border-emerald-800/60 shadow text-[10px] sm:text-[11px] font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              LIVE · {countdown}s
            </div>
          )}

          <Map
            defaultCenter={{ lat: 20.5937, lng: 78.9629 }}
            defaultZoom={5}
            style={{ height: "100%", width: "100%", minHeight: "380px" }}
            mapId="DEMO_MAP_ID"
          >
            {routeLinePaths.length === 2 && (
              <MapPolyline
                paths={routeLinePaths}
                options={{
                  strokeColor: "#2563eb",
                  strokeWeight: 2,
                  strokeOpacity: 0.8,
                  // Dashed line style
                  icons: [{
                    icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 2 },
                    offset: "0",
                    repeat: "10px"
                  }]
                }}
              />
            )}

            {pins.map((pin) => (
              <AdvancedMarker
                key={pin.id}
                position={{ lat: pin.lat, lng: pin.lng }}
                onClick={() => setSelectedId(pin.empId)}
              >
                <MarkerPin
                  color={pin.color}
                  label={pin.type}
                  selected={pin.empId === selectedId}
                />
              </AdvancedMarker>
            ))}

            {activePin && (
              <InfoWindow
                position={{ lat: activePin.lat, lng: activePin.lng }}
                onCloseClick={() => setSelectedId(null)}
              >
                <div className="p-1 min-w-[170px] space-y-1.5 text-slate-900">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 text-sm">
                    <User className="w-4 h-4 text-slate-400" />{activePin.name}
                  </div>
                  <div className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                    {activePin.role.replace(/_/g, " ")}
                  </div>
                  <div className="border-t pt-1 flex items-center justify-between text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      {activePin.type === "▶" ? "Punch In" : "Punch Out"}
                    </span>
                    <span className="font-bold font-mono tabular-nums text-slate-900">{activePin.time}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                    {activePin.lat.toFixed(5)}, {activePin.lng.toFixed(5)}
                  </div>
                  <a href={`https://www.google.com/maps?q=${activePin.lat},${activePin.lng}`}
                    target="_blank" rel="noreferrer"
                    className="block text-[10px] font-bold text-blue-600 hover:underline">
                    Open in Google Maps ↗
                  </a>
                </div>
              </InfoWindow>
            )}

            {bounds.length > 0 && <AutoBounds pts={bounds} />}
          </Map>

          {/* Legend (collapsible pill on mobile, expanded on desktop) */}
          <div className="absolute bottom-3 left-3 sm:left-auto sm:right-4 sm:bottom-4 z-[20]">
            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              className="sm:hidden inline-flex items-center gap-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-md px-3 py-1.5 shadow border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {showLegend ? "Hide Legend" : "Legend"}
            </button>
            <div className={`${showLegend ? "block mt-1.5" : "hidden"} sm:block bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-lg px-3 py-2 shadow border border-slate-200 dark:border-slate-700 text-[10px] font-semibold space-y-1`}>
              <div className="hidden sm:flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-extrabold uppercase tracking-wider mb-1">
                <Layers className="w-3 h-3" /> Legend
              </div>
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Punch In</div>
              <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Punch Out</div>
              {Object.entries(ROLE_COLORS).map(([role, c]) => (
                <div key={role} className="flex items-center gap-1.5" style={{ color: c.bg }}>
                  <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: c.bg }} />
                  {role.replace(/_/g, " ")}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Selected Employee Card ─────────────────────────────────────── */}
      {selEmp && (
        <div className="bg-white dark:bg-[#0F172A] border border-blue-200 dark:border-blue-800/60 rounded-lg p-4 flex flex-wrap gap-6 items-start">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-extrabold"
              style={{ background: ROLE_COLORS[selEmp.role]?.bg ?? "#6b7280", color: ROLE_COLORS[selEmp.role]?.text ?? "#fff" }}>
              {selEmp.name.charAt(0)}
            </div>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">{selEmp.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">{selEmp.role.replace(/_/g, " ")}</p>
              <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-md mt-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {STATUS_LABEL[selEmp.status] ?? selEmp.status}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
            {[
              {
                label: "Punch In", color: "#22c55e",
                value: selEmp.punchIn ? new Date(selEmp.punchIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—",
                sub: selEmp.punchInLat ? `${selEmp.punchInLat?.toFixed(4)}, ${selEmp.punchInLng?.toFixed(4)}` : "No GPS"
              },
              {
                label: "Punch Out", color: "#ef4444",
                value: selEmp.punchOut ? new Date(selEmp.punchOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—",
                sub: selEmp.punchOutLat ? `${selEmp.punchOutLat?.toFixed(4)}, ${selEmp.punchOutLng?.toFixed(4)}` : "No GPS"
              },
              {
                label: "Duration", color: "#3b82f6",
                value: selEmp.punchIn && selEmp.punchOut
                  ? (() => { const m = Math.floor((new Date(selEmp.punchOut!).getTime() - new Date(selEmp.punchIn!).getTime()) / 60000); return `${Math.floor(m / 60)}h ${m % 60}m`; })()
                  : "—",
                sub: selEmp.punchIn && !selEmp.punchOut ? "Still working" : ""
              },
              {
                label: "Route", color: "#8b5cf6",
                value: routeLinePaths.length === 2 ? "Shown on map" : "N/A",
                sub: routeLinePaths.length === 2 ? "Blue dashed line" : "Need both punches"
              },
            ].map((item) => (
              <div key={item.label} className="space-y-0.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">{item.label}</p>
                <p className="text-sm font-bold" style={{ color: item.color }}>{item.value}</p>
                {item.sub && <p className="text-[9px] text-zinc-400 font-mono">{item.sub}</p>}
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            {selEmp.punchInLat && (
              <a href={`https://www.google.com/maps?q=${selEmp.punchInLat},${selEmp.punchInLng}`}
                target="_blank" rel="noreferrer"
                className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1">
                <MapPin className="w-3 h-3" /> View Punch In ↗
              </a>
            )}
            {selEmp.punchOutLat && (
              <a href={`https://www.google.com/maps?q=${selEmp.punchOutLat},${selEmp.punchOutLng}`}
                target="_blank" rel="noreferrer"
                className="text-[11px] font-bold text-red-500 hover:underline flex items-center gap-1">
                <MapPin className="w-3 h-3" /> View Punch Out ↗
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminAttendanceMap(props: Props) {
  return (
    <GoogleMapsProvider>
      <AdminAttendanceMapContent {...props} />
    </GoogleMapsProvider>
  );
}
