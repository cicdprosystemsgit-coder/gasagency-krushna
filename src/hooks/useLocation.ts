"use client";

import { useState, useCallback, useRef } from "react";
import { captureDeviceLocation } from "@/lib/native-location";

export type LocationStatus = "idle" | "loading" | "success" | "denied" | "unavailable" | "timeout" | "unsupported" | "insecure";

export interface LocationState {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  status: LocationStatus;
  /** Human-readable error message, null when no error */
  error: string | null;
  /** Step-by-step fix hint shown to user */
  hint: string | null;
}

const INITIAL_STATE: LocationState = {
  lat: null,
  lng: null,
  accuracy: null,
  status: "idle",
  error: null,
  hint: null,
};

/**
 * Universal GPS/Location hook
 * - Uses Capacitor native Geolocation + auto-enable Location prompt inside Android APK
 * - Falls back to browser navigator.geolocation on HTTPS web browsers
 * - Location is OPTIONAL; never blocks form submission
 */
export function useLocation(options?: { timeout?: number; highAccuracy?: boolean }) {
  const timeout = options?.timeout ?? 12000;
  const highAccuracy = options?.highAccuracy ?? true;

  const [location, setLocation] = useState<LocationState>(INITIAL_STATE);
  const requestSeqRef = useRef(0);

  const captureLocation = useCallback(() => {
    const seq = ++requestSeqRef.current;

    setLocation((prev) => ({
      ...prev,
      status: "loading",
      error: null,
      hint: null,
    }));

    captureDeviceLocation({ timeout, highAccuracy }).then((res) => {
      if (seq !== requestSeqRef.current) return;
      if (res.ok) {
        setLocation({
          lat: res.lat,
          lng: res.lng,
          accuracy: res.accuracy,
          status: "success",
          error: null,
          hint: null,
        });
      } else {
        setLocation({
          lat: null,
          lng: null,
          accuracy: null,
          status: res.status,
          error: res.error,
          hint: res.hint,
        });
      }
    });
  }, [timeout, highAccuracy]);

  const resetLocation = useCallback(() => {
    requestSeqRef.current++;
    setLocation(INITIAL_STATE);
  }, []);

  return {
    location,
    captureLocation,
    resetLocation,
    /** Convenience boolean */
    isLoading: location.status === "loading",
    /** Convenience boolean */
    hasCaptured: location.status === "success",
    /** Convenience boolean */
    hasError:
      location.status !== "idle" &&
      location.status !== "loading" &&
      location.status !== "success",
  };
}
