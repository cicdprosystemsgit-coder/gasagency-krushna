import "server-only";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { readHexKey } from "./secrets";
import { safeEqual } from "./crypto-utils";

/**
 * Level 6 (verify-only) hashing — docs/DB_ENCRYPTION_PLAN.md §4.
 *
 * PINs: a 4–6 digit PIN has at most 10^6 values, so bcrypt alone is cracked offline in
 * minutes once a hash leaks. The PIN is first HMACed with a server-side pepper
 * (PIN_PEPPER, never stored in the database), so a leaked hash is useless without it.
 *
 * Refresh tokens: 256-bit random values do not need a slow hash. HMAC-SHA256 is as strong
 * for them, constant-time to compare, and removes a bcrypt CPU-exhaustion vector.
 *
 * Both formats are versioned with a prefix; legacy plain-bcrypt hashes still verify and
 * PINs are re-hashed on the next successful login.
 */

const PIN_PREFIX = "p1$";
const TOKEN_PREFIX = "h1$";
const PIN_BCRYPT_COST = 12;

let pepperKey: Buffer | null = null;
function pepper(): Buffer {
  return (pepperKey ??= readHexKey("PIN_PEPPER"));
}

function pepperedPin(pin: string): string {
  return crypto.createHmac("sha256", pepper()).update(`pin:v1|${pin}`).digest("base64");
}

export async function hashPin(pin: string): Promise<string> {
  return PIN_PREFIX + (await bcrypt.hash(pepperedPin(pin), PIN_BCRYPT_COST));
}

export async function verifyPin(pin: string, stored: string): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (stored.startsWith(PIN_PREFIX)) {
    return { valid: await bcrypt.compare(pepperedPin(pin), stored.slice(PIN_PREFIX.length)), needsRehash: false };
  }
  const valid = await bcrypt.compare(pin, stored); // legacy: plain bcrypt
  return { valid, needsRehash: valid };
}

let tokenKey: Buffer | null = null;
function refreshTokenKey(): Buffer {
  return (tokenKey ??= readHexKey("REFRESH_TOKEN_HMAC_KEY"));
}

export function hashRefreshToken(rawToken: string): string {
  return TOKEN_PREFIX + crypto.createHmac("sha256", refreshTokenKey()).update(`refresh:v1|${rawToken}`).digest("hex");
}

export async function verifyRefreshTokenHash(rawToken: string, stored: string): Promise<boolean> {
  if (stored.startsWith(TOKEN_PREFIX)) return safeEqual(hashRefreshToken(rawToken), stored);
  return bcrypt.compare(rawToken, stored); // legacy tokens, until they expire (≤ 7 days)
}
