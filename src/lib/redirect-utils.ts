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

