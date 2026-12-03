"use client";

export type NativeLocationResult =
  | { ok: true; lat: number; lng: number; accuracy: number | null }
  | {
      ok: false;
      status: "denied" | "unavailable" | "timeout" | "unsupported" | "insecure";
      error: string;
      hint: string | null;
    };

interface NativeWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
  };
  GasAgencyLocation?: {
    isLocationEnabled?: () => boolean;
    requestLocationEnable?: () => boolean;
  };
}

function isNativeCapacitorApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as NativeWindow;
  return Boolean(w.Capacitor?.isNativePlatform?.());
}

/**
 * Prompts Android to turn on Location / GPS (via Google Play Services 1-tap Turn On dialog
 * or Android Location Settings fallback) when permission is granted but Location toggle is OFF.
 */
export async function promptNativeLocationTurnOn(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const w = window as NativeWindow;
  const bridge = w.GasAgencyLocation;
  if (!bridge?.requestLocationEnable) return false;

  try {
    if (bridge.isLocationEnabled?.()) return true;
  } catch {
    // Continue to prompt
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const done = (enabled: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("gasagency:location-ready", onReady);
      clearTimeout(timer);
      resolve(enabled);
    };

    const onReady = (ev: Event) => {
      const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail;
      done(Boolean(detail?.enabled ?? bridge.isLocationEnabled?.()));
    };

    const timer = setTimeout(() => {
      done(Boolean(bridge.isLocationEnabled?.()));
    }, 25000);

    window.addEventListener("gasagency:location-ready", onReady);
    try {
      const alreadyOn = bridge.requestLocationEnable?.();
      if (alreadyOn) done(true);
    } catch {
      done(false);
    }
  });
}

function isLocationOffError(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? "");
  const msg = String((err as { message?: unknown })?.message ?? "").toLowerCase();
  return (
    code.includes("GLOC-0007") ||
    code.includes("GLOC-0008") ||
    code.includes("GLOC-0010") ||
    code === "LOCATION_DISABLED" ||
    code === "LOCATION_SETTINGS_ERROR" ||
    code === "NETWORK_LOCATION_DISABLED_ERROR" ||
    msg.includes("location services") ||
    msg.includes("disabled") ||
    msg.includes("turn on")
  );
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? "");
  const msg = String((err as { message?: unknown })?.message ?? "").toLowerCase();
  return (
    code.includes("GLOC-0003") ||
    code === "LOCATION_PERMISSIONS_DENIED" ||
    msg.includes("permission") ||
    msg.includes("denied")
  );
}

/**
 * Captures GPS location seamlessly on both Capacitor Android APK and Web Browsers.
 * Inside Android APK:
 *  1. Requests runtime location permission.
 *  2. If permission is granted and GPS/Location toggle is OFF, triggers Google Play Services'
 *     in-app "Turn on device location" dialog (via @capacitor/geolocation + GasAgencyLocation)
 *     and automatically retries capturing coordinates once enabled.
 */
export async function captureDeviceLocation(options?: {
  timeout?: number;
  highAccuracy?: boolean;
}): Promise<NativeLocationResult> {
  const timeout = options?.timeout ?? 12000;
  const highAccuracy = options?.highAccuracy ?? true;

  if (typeof window === "undefined") {
    return {
      ok: false,
      status: "unsupported",
      error: "Location is not available in this environment.",
      hint: null,
    };
  }

  // ── 1. Native Capacitor Android / iOS Path ──────────────────────────────
  if (isNativeCapacitorApp()) {
    try {
      const { Geolocation } = await import("@capacitor/geolocation");

      // Check/request runtime permission via getCurrentPosition (handles permission + Play Services dialog)
      const tryNativePosition = () =>
        Geolocation.getCurrentPosition({
          enableHighAccuracy: highAccuracy,
          timeout,
          maximumAge: 0,
          enableLocationFallback: true,
        } as Parameters<typeof Geolocation.getCurrentPosition>[0]);

      try {
        const pos = await tryNativePosition();
        return {
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: typeof pos.coords.accuracy === "number" ? pos.coords.accuracy : null,
        };
      } catch (firstErr) {
        if (isPermissionDeniedError(firstErr)) {
          return {
            ok: false,
            status: "denied",
            error: "Location permission was denied.",
            hint: "Allow Location permission in App Settings → Permissions → Location, then tap Retry.",
          };
        }

        // If location services were OFF (or fallback failed), invoke native "Turn on Location" prompt & retry
        if (isLocationOffError(firstErr)) {
          const turnedOn = await promptNativeLocationTurnOn();
          if (turnedOn) {
            try {
              const retryPos = await tryNativePosition();
              return {
                ok: true,
                lat: retryPos.coords.latitude,
                lng: retryPos.coords.longitude,
                accuracy:
                  typeof retryPos.coords.accuracy === "number" ? retryPos.coords.accuracy : null,
              };
            } catch (retryErr) {
              if (!isPermissionDeniedError(retryErr)) {
                return {
                  ok: false,
                  status: "timeout",
                  error: "Location enabled, waiting for GPS signal.",
                  hint: "Move near a window or open area and tap 'Retry' to lock your GPS coordinates.",
                };
              }
            }
          }
          return {
            ok: false,
            status: "unavailable",
            error: "Device Location (GPS) is turned off.",
            hint: "Please tap 'Turn on' when prompted or enable Location from your phone's quick settings, then tap Retry.",
          };
        }

        return {
          ok: false,
          status: "timeout",
          error: "Could not lock GPS coordinates in time.",
          hint: "Make sure device Location is ON, move to an open area, and tap 'Retry'.",
        };
      }
    } catch {
      // Fall through to standard Web Geolocation if plugin import unexpectedly fails
    }
  }

  // ── 2. Standard Web Browser Path ────────────────────────────────────────
  if (!navigator.geolocation) {
    return {
      ok: false,
      status: "unsupported",
      error: "Your browser does not support location services.",
      hint: "Please use a modern browser like Chrome, Firefox or Safari.",
    };
  }

  const isSecure =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname.endsWith(".localhost") ||
    window.location.hostname === "127.0.0.1";

  if (!isSecure) {
    return {
      ok: false,
      status: "insecure",
      error: "Location access is blocked on non-secure (HTTP) connections.",
      hint: "Please access this app via HTTPS.",
    };
  }

  return new Promise<NativeLocationResult>((resolve) => {
    let bestPos: GeolocationPosition | null = null;
    let watchId: number | null = null;
    let settled = false;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const finish = (res: NativeLocationResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timerId);
      cleanup();
      resolve(res);
    };

    const timerId = setTimeout(() => {
      if (bestPos) {
        finish({
          ok: true,
          lat: bestPos.coords.latitude,
          lng: bestPos.coords.longitude,
          accuracy: bestPos.coords.accuracy,
        });
      } else {
        finish({
          ok: false,
          status: "timeout",
          error: "Location request timed out.",
          hint: "GPS signal is weak. Make sure device Location is ON and tap 'Retry'.",
        });
      }
    }, timeout);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) {
          bestPos = pos;
        }
        if (pos.coords.accuracy <= 20) {
          finish({
            ok: true,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        }
      },
      (err) => {
        if (bestPos) {
          finish({
            ok: true,
            lat: bestPos.coords.latitude,
            lng: bestPos.coords.longitude,
            accuracy: bestPos.coords.accuracy,
          });
          return;
        }
        if (err.code === err.PERMISSION_DENIED) {
          finish({
            ok: false,
            status: "denied",
            error: "Location permission was denied.",
            hint: "Tap the 🔒 lock / 🎛️ tune icon next to the website URL → Location → set to 'Allow'. Then tap 'Retry'.",
          });
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          finish({
            ok: false,
            status: "unavailable",
            error: "Your device could not determine its location.",
            hint: "Turn ON GPS / Location Services in your phone's quick settings, then tap 'Retry'.",
          });
        } else if (err.code === err.TIMEOUT) {
          finish({
            ok: false,
            status: "timeout",
            error: "Location request timed out.",
            hint: "Your GPS signal is weak. Move to an open area or near a window and tap 'Retry'.",
          });
        } else {
          finish({
            ok: false,
            status: "denied",
            error: `Location error: ${err.message}`,
            hint: "Please check your browser and device location settings, then retry.",
          });
        }
      },
      { enableHighAccuracy: highAccuracy, timeout, maximumAge: 0 }
    );
  });
}

