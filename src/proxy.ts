import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyAccessTokenEdge } from "@/lib/auth-edge";
import { buildRedirectUrl, getRequestOrigin, safeRedirectPath } from "@/lib/redirect-utils";

// ─── Config ───────────────────────────────────────────────────────────────────

const SESSION_SECS = 6 * 60 * 60; // 6-hour inactivity sliding window
const IS_PROD      = process.env.NODE_ENV === "production";

// Role → default dashboard path
const ROLE_DASHBOARD: Record<string, string> = {
  SYSTEM_ADMIN:  "/system-admin",
  ADMIN:         "/admin",
  MANAGER:       "/manager",
  GODOWN_KEEPER: "/godown-keeper",
  STAFF:         "/staff",
  CASHIER:       "/cashier",
  DELIVERY_BOY:  "/delivery-boy",
};

// Paths that never require authentication
const PUBLIC_PATH_PREFIXES = [
  "/login",
  "/api/auth/",
  "/api/public/",
  "/api/demo-count",
  "/session-expired",
  "/unauthorized",
  "/maintenance",
  "/offline",
  // Customer self-service portal: access is by unguessable portalToken; the page and its
  // actions enforce token validation, per-IP + global rate limits and Turnstile (V39 / M7).
  "/customer/",
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATH_PREFIXES.some((p) => pathname.startsWith(p));
}

function injectSessionHeaders(
  base: Headers,
  session: {
    userId: string;
    role: string;
    agencyId?: string | null;
    agencySlug?: string | null;
  }
): Headers {
  const h = new Headers(base);
  h.set("x-user-id",    session.userId);
  h.set("x-user-role",  session.role);
  h.set("x-agency-id",  session.agencyId  ?? "");
  h.set("x-tenant-slug", session.agencySlug ?? "");
  return h;
}

/**
 * Re-stamps the AT cookie with a fresh 6h maxAge on every valid request.
 * Implements the sliding inactivity window.
 */
function slideAtCookie(response: NextResponse, atValue: string): void {
  response.cookies.set("at", atValue, {
    httpOnly: true,
    secure:   IS_PROD,
    sameSite: "lax",
    maxAge:   SESSION_SECS,
    path:     "/",
    // No `domain` — same-origin cookie only (no subdomains needed)
  });
}

function clearSessionCookies(response: NextResponse): void {
  response.cookies.delete("at");
  response.cookies.delete("rt");
  response.cookies.delete("last_active_email");
}

// ─── Proxy Entry Point ────────────────────────────────────────────────────────

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── 1. Direct Login check: if user visits /login or /signup within 6 hours ───
  // If user has an active session from browser or mobile app, directly redirect
  // to their designated role dashboard without asking for credentials again.
  if (pathname === "/login" || pathname === "/signup") {
    const atToken = request.cookies.get("at")?.value;
    const rtToken = request.cookies.get("rt")?.value;

    if (atToken) {
      const session = await verifyAccessTokenEdge(atToken);
      if (session && ROLE_DASHBOARD[session.role]) {
        const targetUrl = buildRedirectUrl(ROLE_DASHBOARD[session.role], request);
        const res = NextResponse.redirect(targetUrl);
        slideAtCookie(res, atToken);
        return res;
      }

      // AT cookie existed (active within 6h) but JWT expired — silent refresh
      if (rtToken) {
        return NextResponse.redirect(
          buildRedirectUrl(`/api/auth/silent-refresh?next=${encodeURIComponent("/")}`, request)
        );
      }

      const res = NextResponse.next();
      clearSessionCookies(res);
      return res;
    }

    // No AT cookie: 6h inactivity has passed (or never logged in) — always show login and clear any stale RT.
    const res = NextResponse.next();
    if (rtToken) {
      clearSessionCookies(res);
    }
    return res;
  }

  // ── 2. Root Landing Page: if authenticated within 6h, direct login to dashboard
  if (pathname === "/") {
    const atToken = request.cookies.get("at")?.value;
    if (atToken) {
      const session = await verifyAccessTokenEdge(atToken);
      if (session && ROLE_DASHBOARD[session.role]) {
        const targetUrl = buildRedirectUrl(ROLE_DASHBOARD[session.role], request);
        const res = NextResponse.redirect(targetUrl);
        slideAtCookie(res, atToken);
        return res;
      }
    }
    return NextResponse.next();
  }

  // ── 3. Public paths — always open ─────────────────────────────────────────
  if (isPublicPath(pathname)) {
    const res = NextResponse.next();
    if (
      pathname.startsWith("/session-expired") &&
      (request.cookies.has("at") || request.cookies.has("rt"))
    ) {
      clearSessionCookies(res);
    }
    return res;
  }

  // ── 4. API routes — pass through; server actions handle their own auth ─────
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // ── 5. All other routes — require valid session ────────────────────────────
  const atToken = request.cookies.get("at")?.value;
  const rtToken = request.cookies.get("rt")?.value;

  if (!atToken) {
    // No AT cookie = 6h inactivity has passed (or never logged in)
    if (rtToken) {
      const res = NextResponse.redirect(
        buildRedirectUrl("/session-expired?reason=inactivity", request)
      );
      clearSessionCookies(res);
      return res;
    }
    return NextResponse.redirect(buildRedirectUrl("/login", request));
  }

  const session = await verifyAccessTokenEdge(atToken);
  if (!session) {
    // AT JWT expired but cookie existed — attempt silent refresh
    if (rtToken) {
      const origin = getRequestOrigin(request.headers, request.url);
      const safeNext = safeRedirectPath(pathname + request.nextUrl.search, origin, "/");
      const next = encodeURIComponent(safeNext);
      return NextResponse.redirect(
        new URL(`/api/auth/silent-refresh?next=${next}`, origin)
      );
    }
    const res = NextResponse.redirect(
      buildRedirectUrl("/session-expired?reason=inactivity", request)
    );
    clearSessionCookies(res);
    return res;
  }

  // ── 4. Role route guard — keep each role in their section ─────────────────
  const allowedPrefix = ROLE_DASHBOARD[session.role];

  // Old superadmin URL (moved under /system-admin): send bookmarks / open tabs to the new page.
  if (session.role === "SYSTEM_ADMIN" && (pathname === "/subscriptions" || pathname === "/subscriptions/")) {
    return NextResponse.redirect(buildRedirectUrl("/system-admin/subscriptions", request));
  }

  // SYSTEM_ADMIN goes to /system-admin
  // All other roles must be under their designated prefix
  if (allowedPrefix && !pathname.startsWith(allowedPrefix)) {
    // If someone navigates to "/" — redirect to their dashboard
    if (pathname === "/") {
      return NextResponse.redirect(buildRedirectUrl(allowedPrefix, request));
    }
    // Otherwise block cross-role access
    return NextResponse.redirect(buildRedirectUrl("/unauthorized", request));
  }

  // ── 5. Valid session — slide the inactivity clock and pass through ─────────
  const headers  = injectSessionHeaders(request.headers, session);
  const response = NextResponse.next({ request: { headers } });
  slideAtCookie(response, atToken);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|sw\\.js|manifest\\.json|icons/|images/|models/|[^/]+\\.(?:png|svg|ico|webp|glb)$).*)",
  ],
};
