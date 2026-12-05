"use client";

/**
 * Clears browser Cache Storage and notifies any active service worker to drop
 * cached assets (called on logout and session expiry, V31).
 */
export async function clearServiceWorkerCaches(): Promise<void> {
  try {
    if (typeof window === "undefined") return;
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "CLEAR_CACHE" });
    }
  } catch {
    // Best-effort cleanup
  }
}

