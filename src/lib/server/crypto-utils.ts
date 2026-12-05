import "server-only";

import crypto from "crypto";

/**
 * Constant-time string comparison (prevents timing attacks on secrets,
 * signatures and tokens). Hashing first makes lengths equal, so the length
 * of the secret is not leaked either.
 */
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a, "utf8").digest();
  const hb = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(ha, hb) && a.length === b.length;
}

// ── Signed short-lived values (e.g. the pending_2fa cookie) ──────────────────

let _signingKey: Buffer | null = null;
function signingKey(): Buffer {
  if (_signingKey) return _signingKey;
  const base = process.env.COOKIE_SIGNING_SECRET || process.env.JWT_PRIVATE_KEY_BASE64;
  if (!base) throw new Error("COOKIE_SIGNING_SECRET (or JWT_PRIVATE_KEY_BASE64) must be set");
  // Derive a dedicated key so the raw secret is never used directly as an HMAC key.
  _signingKey = crypto.createHash("sha256").update(`cookie-signing:v1:${base}`).digest();
  return _signingKey;
}

/** Returns `value.expiresAtMs.signature` (HMAC-SHA256, base64url). */
export function signValue(value: string, ttlMs: number, purpose: string): string {
  const exp = Date.now() + ttlMs;
  const body = `${value}.${exp}`;
  const sig = crypto.createHmac("sha256", signingKey()).update(`${purpose}|${body}`).digest("base64url");
  return `${body}.${sig}`;
}

/** Verifies a value produced by signValue(); returns the value or null if tampered/expired. */
export function verifySignedValue(signed: string | undefined | null, purpose: string): string | null {
  if (!signed) return null;
  const parts = signed.split(".");
  if (parts.length !== 3) return null;
  const [value, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!value || !Number.isFinite(exp) || exp < Date.now()) return null;
  const expected = crypto
    .createHmac("sha256", signingKey())
    .update(`${purpose}|${value}.${expStr}`)
    .digest("base64url");
  return safeEqual(expected, sig) ? value : null;
}

// ── Client IP ────────────────────────────────────────────────────────────────

/**
 * Real client IP behind our Nginx. Nginx sets X-Real-IP to $remote_addr
 * (cannot be spoofed by the client), whereas the FIRST entry of
 * X-Forwarded-For is client-controlled — never use it for rate limiting.
 */
export function getClientIp(h: { get(name: string): string | null }): string {
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  // Fallback (no proxy, e.g. local dev): the LAST hop is the closest proxy-observed address.
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return "unknown";
}

export { safeRedirectPath } from "@/lib/redirect-utils";

/**
 * Validates a `Authorization: Bearer <secret>` header against an env secret.
 * Fails CLOSED when the secret is not configured (or too short).
 */
export function hasValidBearerSecret(authHeader: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16) return false;
  if (!authHeader?.startsWith("Bearer ")) return false;
  return safeEqual(authHeader.slice(7), secret);
}

/**
 * Keyed hash (HMAC-SHA256, hex) of a short secret such as a 6-digit OTP. Unlike a plain
 * SHA-256, it can't be brute-forced offline from a leaked database row without the
 * server secret (M9). `purpose` domain-separates different uses of the same key.
 */
export function hmacHex(purpose: string, value: string): string {
  return crypto.createHmac("sha256", signingKey()).update(`${purpose}|${value}`).digest("hex");
}

/** Generates a 128-bit (32 hex chars) cryptographically random customer portal token. */
export function generatePortalToken(): string {
  return crypto.randomBytes(16).toString("hex");
}
