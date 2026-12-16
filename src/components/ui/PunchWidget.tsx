"use client";

import { useState, useEffect, useTransition } from "react";
import { Clock, AlertCircle, CheckCircle2, Navigation, LogIn, LogOut } from "lucide-react";
import { punchIn, punchOut, getMyTodayAttendance } from "@/app/actions/attendance";
import { captureDeviceLocation } from "@/lib/native-location";

type AttendanceRecord = {
  id: string;
  punchIn: Date | string | null;
  punchOut: Date | string | null;
  status: string;
} | null;

export function PunchWidget({ variant = "card" }: { variant?: "card" | "bar" }) {
  const [attendance, setAttendance] = useState<AttendanceRecord>(null);
  const [time, setTime] = useState<string>("");
  const [dateStr, setDateStr] = useState<string>("");
  const [isPending, startTransition] = useTransition();
  const [locationStatus, setLocationStatus] = useState<"idle" | "getting" | "success" | "denied">("idle");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    startTransition(async () => {
      const result = await getMyTodayAttendance();
      if (result.attendance) {
        setAttendance(result.attendance as AttendanceRecord);
      }
    });
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setDateStr(now.toLocaleDateString("en-IN", { weekday: "short", month: "short", day: "numeric", year: "numeric" }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const OFFICE_LAT = 19.0760;
  const OFFICE_LNG = 72.8777;
  const GEOFENCE_RADIUS_M = 150;

  const [distance, setDistance] = useState<number | null>(null);

  const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  };

  const getCoordinates = async (): Promise<{ lat: number; lng: number } | null> => {
    setLocationStatus("getting");
    setErrorMsg(null);
    const res = await captureDeviceLocation({ timeout: 15000, highAccuracy: true });
    if (res.ok) {
      const newCoords = { lat: res.lat, lng: res.lng };
      setCoords(newCoords);
      const dist = getDistance(newCoords.lat, newCoords.lng, OFFICE_LAT, OFFICE_LNG);
      setDistance(dist);
      setLocationStatus("success");
      return newCoords;
    }
    setLocationStatus("denied");
    setErrorMsg(res.hint ? `${res.error} ${res.hint}` : res.error);
    return null;
  };

  const handlePunchIn = async () => {
    setErrorMsg(null);
    const location = await getCoordinates();
    startTransition(async () => {
      const res = await punchIn(location?.lat, location?.lng);
      if (res.error) {
        setErrorMsg(res.error);
      } else if (res.attendance) {
        setAttendance(res.attendance as AttendanceRecord);
      }
    });
  };

  const handlePunchOut = async () => {
    setErrorMsg(null);
    const location = await getCoordinates();
    startTransition(async () => {
      const res = await punchOut(location?.lat, location?.lng);
      if (res.error) {
        setErrorMsg(res.error);
      } else if (res.attendance) {
        setAttendance(res.attendance as AttendanceRecord);
      }
    });
  };

  const hasPunchedIn = !!attendance?.punchIn;
  const hasPunchedOut = !!attendance?.punchOut;

  const punchInFormatted = hasPunchedIn
    ? new Date(attendance!.punchIn!).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
    : null;
  const punchOutFormatted = hasPunchedOut
    ? new Date(attendance!.punchOut!).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
    : null;

  if (variant === "bar") {
    return (
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Left: Identity + Status + Time Badges */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                Attendance Desk
              </span>
            </div>

            <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
              {time || "--:--:--"}
            </span>

            {dateStr && (
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden md:inline">
                {dateStr}
              </span>
            )}

            {!hasPunchedIn ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                Unpunched (Pending Punch In)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Present Today
              </span>
            )}

            {punchInFormatted && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                In <strong className="text-slate-800 dark:text-slate-200">{punchInFormatted}</strong>
                {punchOutFormatted ? (
                  <>
                    {" "}· Out <strong className="text-slate-800 dark:text-slate-200">{punchOutFormatted}</strong>
                  </>
                ) : null}
              </span>
            )}

            {locationStatus === "getting" && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <Navigation className="w-3 h-3 animate-spin" /> Locating GPS...
              </span>
            )}
            {locationStatus === "success" && coords && (
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 font-mono">
                <CheckCircle2 className="w-3 h-3" /> {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            )}
          </div>

          {/* Right: Action Button */}
          <div className="flex items-center gap-2 shrink-0">
            {!hasPunchedIn ? (
              <button
                type="button"
                suppressHydrationWarning
                onClick={handlePunchIn}
                disabled={isPending}
                className="w-full sm:w-auto h-8 px-3.5 rounded-md font-semibold text-white bg-blue-600 hover:bg-blue-700 active:scale-[0.99] transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5 text-xs cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {isPending ? "Punching In..." : "Punch In"}
              </button>
            ) : !hasPunchedOut ? (
              <button
                type="button"
                suppressHydrationWarning
                onClick={handlePunchOut}
                disabled={isPending}
                className="w-full sm:w-auto h-8 px-3.5 rounded-md font-semibold text-white bg-rose-600 hover:bg-rose-700 active:scale-[0.99] transition disabled:opacity-50 inline-flex items-center justify-center gap-1.5 text-xs cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isPending ? "Punching Out..." : "Punch Out"}
              </button>
            ) : (
              <div className="h-8 px-3 rounded-md font-medium bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 text-xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Attendance Done</span>
              </div>
            )}
          </div>
        </div>

        {(errorMsg || (distance !== null && distance > GEOFENCE_RADIUS_M)) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {errorMsg && (
              <span className="px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                {errorMsg}
              </span>
            )}
            {distance !== null && distance > GEOFENCE_RADIUS_M && (
              <span className="px-2.5 py-1 rounded bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                Geofence Alert: You are {distance}m away from office.
              </span>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="rounded-lg p-4 sm:p-5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] relative overflow-hidden w-full">
      <div className="flex flex-col items-center text-center">
        <div className="flex items-center justify-between w-full mb-3 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <Clock className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold">Attendance Desk</span>
          </div>
          <span className="text-xs font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
            {time || "--:--:--"}
          </span>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
          {dateStr || "Loading..."}
        </p>

        <div className="mb-3.5">
          {!hasPunchedIn ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              Unpunched (Pending Punch In)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Present Today
            </span>
          )}
        </div>

        {(locationStatus !== "idle" || coords) && (
          <div className="flex items-center gap-1.5 justify-center mb-3.5 text-[10px] font-semibold">
            {locationStatus === "getting" && (
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Navigation className="w-3 h-3 animate-spin" /> Fetching GPS coordinates...
              </span>
            )}
            {locationStatus === "success" && (
              <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-mono">
                <CheckCircle2 className="w-3 h-3" /> GPS ({coords?.lat.toFixed(4)}, {coords?.lng.toFixed(4)})
              </span>
            )}
            {locationStatus === "denied" && (
              <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> GPS Denied. Using fallback location.
              </span>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="mb-3.5 w-full p-2 rounded-md text-[11px] font-medium bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
            {errorMsg}
          </div>
        )}

        {distance !== null && distance > GEOFENCE_RADIUS_M && (
          <div className="mb-3.5 w-full p-2.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 flex items-start gap-1.5 text-left">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Geofence Alert:</span> You are {distance}m away from the office.
            </div>
          </div>
        )}

        <div className="flex gap-3 w-full">
          {!hasPunchedIn ? (
            <button
              type="button"
              suppressHydrationWarning
              onClick={handlePunchIn}
              disabled={isPending}
              className="flex-1 h-9 px-4 rounded-md font-semibold text-white bg-blue-600 hover:bg-blue-700 active:scale-[0.99] transition disabled:opacity-50 flex items-center justify-center gap-1.5 text-xs cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              {isPending ? "Punching In..." : "Punch In"}
            </button>
          ) : !hasPunchedOut ? (
            <button
              type="button"
              suppressHydrationWarning
              onClick={handlePunchOut}
              disabled={isPending}
              className="flex-1 h-9 px-4 rounded-md font-semibold text-white bg-rose-600 hover:bg-rose-700 active:scale-[0.99] transition disabled:opacity-50 flex items-center justify-center gap-1.5 text-xs cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {isPending ? "Punching Out..." : "Punch Out"}
            </button>
          ) : (
            <div className="w-full h-9 px-4 rounded-md font-semibold bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1.5 text-xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Attendance Done for Today
            </div>
          )}
        </div>

        {hasPunchedIn && (
          <div className="w-full mt-3.5 text-left text-[11px] bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 rounded-md p-2.5 space-y-1 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <div className="flex justify-between">
              <span className="font-sans">Punch In:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{punchInFormatted}</span>
            </div>
            {hasPunchedOut && (
              <div className="flex justify-between">
                <span className="font-sans">Punch Out:</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{punchOutFormatted}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
