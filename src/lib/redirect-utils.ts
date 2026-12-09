const VALID_HOSTNAME_PORT_RE =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*|\[[0-9a-fA-F:]+\])(?::\d{1,5})?$/;

function isInternalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "0.0.0.0" ||
    normalized === "::1" ||
    normalized === "[::1]" ||
    normalized === "app"
  );
}

function parseSafeOrigin(rawUrl: string | undefined | null): URL | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolves the external public origin (e.g. `https://gasagency.cicdprosystems.com`)
 * for server-side redirects behind a reverse proxy.
 *
 * Next.js 16 constructs `request.url` in `proxy.ts` and route handlers using the
 * internal bind address (`localhost:3000` / `0.0.0.0:3000`). Using `new URL(path, request.url)`
 * directly in `NextResponse.redirect()` sends users to `http://localhost:3000/...`.
 *
 * Security: Prefers the `Host` header (validated and set by Nginx via `proxy_set_header Host $host`),
 * never trusting unvalidated `X-Forwarded-Host`. Falls back to `NEXTAUTH_URL` in production
 * if `Host` is missing or resolves to an internal upstream host.
 */
export function getRequestOrigin(
  headers: Pick<Headers, "get">,
  fallbackUrl: string | URL,
  options?: { envUrl?: string; nodeEnv?: string }
): string {
  const envUrl = options?.envUrl ?? process.env.NEXTAUTH_URL;
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV;
  const parsedEnv = parseSafeOrigin(envUrl);
  const parsedFallback = parseSafeOrigin(
    typeof fallbackUrl === "string" ? fallbackUrl : fallbackUrl.toString()
  );

  const rawProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const rawHost = headers.get("host")?.trim();

  if (rawHost && VALID_HOSTNAME_PORT_RE.test(rawHost)) {
    const fallbackProto = parsedFallback ? parsedFallback.protocol.slice(0, -1) : "http";
    const tentativeProto =
      rawProto === "https" || rawProto === "http" ? rawProto : fallbackProto;

    try {
      const parsedHostUrl = new URL(`${tentativeProto}://${rawHost}`);
      const isInternal = isInternalHostname(parsedHostUrl.hostname);

      // In production, never redirect to an internal upstream host if a public NEXTAUTH_URL is set.
      if (isInternal && nodeEnv === "production" && parsedEnv && !isInternalHostname(parsedEnv.hostname)) {
        return parsedEnv.origin;
      }

      // If X-Forwarded-Proto was omitted but Host matches NEXTAUTH_URL, match its scheme (e.g. https).
      if (
        rawProto !== "https" &&
        rawProto !== "http" &&
        parsedEnv &&
        parsedHostUrl.hostname === parsedEnv.hostname
      ) {
        return `${parsedEnv.protocol}//${parsedHostUrl.host}`;
      }

      return parsedHostUrl.origin;
    } catch {
      // Invalid port or host — fall through to safe fallbacks
    }
  }

  if (parsedEnv && (!isInternalHostname(parsedEnv.hostname) || !parsedFallback)) {
    return parsedEnv.origin;
  }

  if (parsedFallback) {
    return parsedFallback.origin;
  }

  return "http://localhost:3000";
}

/**
 * Builds an absolute redirect URL anchored to the public request origin.
 */
export function buildRedirectUrl(
  path: string,
  request: { headers: Pick<Headers, "get">; url: string }
): URL {
  return new URL(path, getRequestOrigin(request.headers, request.url));
}

/**
 * Validates that a client-supplied redirect target (`?next=`, `?redirect=`) is a
 * safe same-origin relative path (`pathname + search`).
 *
 * Blocks:
 *  - absolute URLs (`https://evil.com`)
 *  - protocol-relative URLs (`//evil.com`, `///evil.com`)
 *  - backslash tricks (`/\evil.com`)
 *  - control characters that `new URL()` strips (`/%09/evil.com`, `/%0a/evil.com`)
 *  - malformed percent-encoding
 */
export function safeRedirectPath(
  raw: string | null | undefined,
  baseUrl: string | URL,
  fallback = "/"
): string {
  if (!raw || typeof raw !== "string") return fallback;

  // Reject raw control chars or backslashes before decoding
  if (/[\u0000-\u001F\u007F\\]/.test(raw)) return fallback;

  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fallback;
  }

  // Reject decoded control chars, backslashes, or non-leading-slash / protocol-relative targets
  if (/[\u0000-\u001F\u007F\\]/.test(decoded)) return fallback;
  if (!decoded.startsWith("/") || decoded.startsWith("//")) return fallback;

  try {
    const base = new URL(baseUrl);
    const resolved = new URL(decoded, base);
    if (resolved.origin !== base.origin) return fallback;
    if (!resolved.pathname.startsWith("/") || resolved.pathname.startsWith("//")) return fallback;
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return fallback;
  }
}

