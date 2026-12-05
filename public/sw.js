// Service Worker for Gas Agency PWA
// V31: Cache static assets only — NEVER cache authenticated HTML pages or RSC payloads.
const CACHE_NAME = "gas-agency-static-v3";
const STATIC_ASSETS = [
  "/manifest.json",
  "/offline",
];

function isCacheable(request) {
  const url = new URL(request.url);
  return url.protocol === "http:" || url.protocol === "https:";
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.json" ||
    pathname === "/offline"
  );
}

function isResponseCacheable(response) {
  if (!response || !response.ok) return false;
  const cc = (response.headers.get("Cache-Control") || "").toLowerCase();
  if (cc.includes("private") || cc.includes("no-store")) return false;
  return true;
}

// Install — cache only static shell assets
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// Activate — delete all previous caches (including old page caches)
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Allow clients to explicitly clear all caches on logout / session expiry
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_CACHE") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

// Fetch — cache static assets only; never cache dashboard pages or RSC payloads
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    url.origin !== self.location.origin ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    !isCacheable(request)
  ) {
    return;
  }

  // Static assets only
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (isResponseCacheable(response)) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
      )
    );
    return;
  }

  // Document navigation: network-only with offline fallback (never cached)
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline"))
    );
  }
});
