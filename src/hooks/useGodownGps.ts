"use client";

import { useState, useCallback, useRef } from "react";
import { captureDeviceLocation } from "@/lib/native-location";

export interface GpsState {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  loading: boolean;
  error: string | null;
  hint: string | null;
}

/**
 * useGodownGps — GPS hook for Godown operations.
 * Location is OPTIONAL. Never blocks form submission.
 * Uses native Capacitor Geolocation + auto-enable Location dialog inside Android APK.
 */
export function useGodownGps() {
  const [gps, setGps] = useState<GpsState>({
    lat: null,
    lng: null,
    accuracy: null,
    loading: false,
    error: null,
    hint: null,
  });
  const seqRef = useRef(0);

  const captureGps = useCallback(() => {
    const seq = ++seqRef.current;
    setGps((prev) => ({ ...prev, loading: true, error: null, hint: null }));

    captureDeviceLocation({ timeout: 10000, highAccuracy: true }).then((res) => {
      if (seq !== seqRef.current) return;
      if (res.ok) {
        setGps({
          lat: res.lat,
          lng: res.lng,
          accuracy: res.accuracy,
          loading: false,
          error: null,
          hint: null,
        });
      } else {
        setGps((prev) => ({
          ...prev,
          error: res.error,
          hint: res.hint,
          loading: false,
        }));
      }
    });
  }, []);

  const resetGps = useCallback(() => {
    seqRef.current++;
    setGps({ lat: null, lng: null, accuracy: null, loading: false, error: null, hint: null });
  }, []);

  return { gps, captureGps, resetGps };
}
