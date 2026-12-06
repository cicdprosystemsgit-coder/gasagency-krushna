import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const KEY_HEX = process.env.ENCRYPTION_KEY;
const KEY_VALID = !!KEY_HEX && /^[0-9a-fA-F]{64}$/.test(KEY_HEX);

// Checked lazily (not at import) so that importing this module from the login path can
// never take authentication down when the key is missing; callers decide what to do via
// isEncryptionConfigured().
let warned = false;
function getKey(): Buffer {
  if (!KEY_VALID) {
    throw new Error("ENCRYPTION_KEY must be a 64-char hex string (32 bytes). Generate with: openssl rand -hex 32");
  }
  return Buffer.from(KEY_HEX!, "hex");
}

/** True when a valid ENCRYPTION_KEY is configured. Logs a one-time warning otherwise. */
export function isEncryptionConfigured(): boolean {
  if (!KEY_VALID && !warned) {
    warned = true;
    console.warn("[encryption] ENCRYPTION_KEY not set or invalid — sensitive fields are stored unencrypted");
  }
  return KEY_VALID;
}

const SEPARATOR = ":";

/**
 * Encrypts plaintext using AES-256-GCM.
 * Returns format: `<iv_hex>:<authTag_hex>:<ciphertext_hex>`
 */
export function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("hex"), tag.toString("hex"), encrypted.toString("hex")].join(SEPARATOR);
}

/**
 * Decrypts a value produced by `encrypt()`.
 * Returns the original plaintext or throws on tamper.
 */
export function decrypt(ciphertext: string): string {
  const parts = ciphertext.split(SEPARATOR);
  if (parts.length !== 3) throw new Error("Invalid ciphertext format");
  const [ivHex, tagHex, encHex] = parts;
  const iv        = Buffer.from(ivHex,  "hex");
  const tag       = Buffer.from(tagHex, "hex");
  const encrypted = Buffer.from(encHex, "hex");
  const decipher  = createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted).toString("utf8") + decipher.final("utf8");
}

/**
 * Encrypts a nullable field value.
 * Already-encrypted values (containing the separator) are returned as-is.
 */
export function encryptField(value: string | null | undefined): string | null {
  if (!value) return null;
  // Detect already-encrypted (contains 2 separators = 3 parts)
  if (value.split(SEPARATOR).length === 3) return value;
  return encrypt(value);
}

/**
 * Decrypts a nullable field value.
 * Plain-text values (not matching encrypted format) are returned as-is.
 */
export function decryptField(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return decrypt(value);
  } catch {
    // Not encrypted — return raw (handles migration period)
    return value;
  }
}

/**
 * Encrypts a nullable field value when ENCRYPTION_KEY is configured, otherwise
 * returns the trimmed/null value unchanged (prevents crashes in local dev/CI).
 */
export function encryptIfConfigured(value: string | null | undefined): string | null {
  if (!value) return null;
  if (isEncryptionConfigured()) return encryptField(value);
  // Fail closed (docs/DB_ENCRYPTION_PLAN.md Phase A): never store sensitive data as plaintext
  // in production. New code should not call this at all — the data layer encrypts
  // (src/lib/server/crypto/prisma-encryption.ts).
  if (process.env.NODE_ENV === "production") {
    throw new Error("ENCRYPTION_KEY is not configured: refusing to store sensitive data unencrypted");
  }
  return value;
}

export function decryptUserPii<
  T extends {
    bankAccountNo?: string | null;
    ifscCode?: string | null;
    aadhaarNo?: string | null;
    panNo?: string | null;
  },
>(user: T): T {
  return {
    ...user,
    ...("bankAccountNo" in user ? { bankAccountNo: decryptField(user.bankAccountNo) } : {}),
    ...("ifscCode" in user ? { ifscCode: decryptField(user.ifscCode) } : {}),
    ...("aadhaarNo" in user ? { aadhaarNo: decryptField(user.aadhaarNo) } : {}),
    ...("panNo" in user ? { panNo: decryptField(user.panNo) } : {}),
  };
}

export function decryptAccountPii<
  T extends {
    accountNo?: string | null;
    ifscCode?: string | null;
  },
>(account: T): T {
  return {
    ...account,
    ...("accountNo" in account ? { accountNo: decryptField(account.accountNo) } : {}),
    ...("ifscCode" in account ? { ifscCode: decryptField(account.ifscCode) } : {}),
  };
}
