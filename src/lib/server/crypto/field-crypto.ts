import crypto from "crypto";
import { activeKey, getKey, parseKeyId, type DataKeyClass } from "./keyring";
import { decrypt as decryptLegacyV1 } from "../../encryption";

/**
 * Field-level encryption, format v2 (docs/DB_ENCRYPTION_PLAN.md, Phase D):
 *
 *   v2:<tenant>.<class>.<version>:<iv>:<tag>:<ciphertext>        (base64url parts)
 *
 * AES-256-GCM, 96-bit random IV. The AAD binds the value to its class, its column name and
 * its tenant, so a ciphertext copied into another column or another agency fails to
 * decrypt (and the app_cipher_tenant trigger rejects it before that).
 *
 * Level 5 secrets are encrypted twice: first under the tenant's "secrets-inner" key (wrapped
 * by the separate gasagency-secrets root key), then under the tenant's "secrets" key.
 *
 * Legacy values: v1 (`<iv>:<tag>:<ct>` hex, single ENCRYPTION_KEY) and plaintext still read,
 * until scripts/encrypt-backfill-v2.ts has rewritten them.
 */
export type FieldClass = "contact" | "restricted" | "secrets";

const V2 = "v2:";
const LEGACY_V1_RE = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]*$/;

export const isV2 = (v: unknown): v is string => typeof v === "string" && v.startsWith(V2);
export const isLegacyV1 = (v: unknown): v is string => typeof v === "string" && LEGACY_V1_RE.test(v);

const aad = (cls: string, field: string, tenant: string) => `gasagency:v2|${cls}|${field}|${tenant}`;

/** Key id embedded in a v2 value (no decryption). */
export function keyIdOfValue(value: string): string {
  return value.slice(V2.length, value.indexOf(":", V2.length));
}

function seal(key: Buffer, keyId: string, plaintext: string, field: string): string {
  const { tenant, cls } = parseKeyId(keyId);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad(cls, field, tenant)));
  const ct = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return `${V2}${keyId}:${iv.toString("base64url")}:${c.getAuthTag().toString("base64url")}:${ct.toString("base64url")}`;
}

function open(key: Buffer, value: string, field: string): string {
  const parts = value.slice(V2.length).split(":");
  if (parts.length !== 4) throw new Error("Malformed v2 ciphertext");
  const [keyId, iv, tag, ct] = parts;
  const { tenant, cls } = parseKeyId(keyId);
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(aad(cls, field, tenant)));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

/** Encrypt a plaintext field value for a tenant at the given level. */
export async function encryptValue(plaintext: string, opts: { tenant: string; cls: FieldClass; field: string }) {
  if (opts.cls === "secrets") {
    const inner = await activeKey(opts.tenant, "secrets-inner");
    const outer = await activeKey(opts.tenant, "secrets");
    return seal(outer.key, outer.keyId, seal(inner.key, inner.keyId, plaintext, opts.field), opts.field);
  }
  const k = await activeKey(opts.tenant, opts.cls as DataKeyClass);
  return seal(k.key, k.keyId, plaintext, opts.field);
}

/** Decrypt a v2 value with an already-loaded key (sync; used by the result walker). */
export function decryptWithKey(value: string, key: Buffer, field: string): string {
  return open(key, value, field);
}

/** Decrypt any stored form: v2, legacy v1, or legacy plaintext. Level 5 is NOT unwrapped here. */
export async function decryptValue(value: string, field: string): Promise<string> {
  if (isV2(value)) return open(await getKey(keyIdOfValue(value)), value, field);
  if (isLegacyV1(value)) return decryptLegacyV1(value);
  return value;
}

/**
 * Level 5: opens both layers. Only call this in the code path that uses the secret
 * (TOTP check, WhatsApp send), never to display it.
 */
export async function openSecret(value: string | null | undefined, field: string): Promise<string | null> {
  if (!value) return null;
  if (!isV2(value)) return isLegacyV1(value) ? decryptLegacyV1(value) : value;
  const inner = open(await getKey(keyIdOfValue(value)), value, field);
  if (!isV2(inner)) throw new Error(`${field}: Level 5 value is missing its inner layer`);
  return open(await getKey(keyIdOfValue(inner)), inner, field);
}

// ─── Level 4 masking ─────────────────────────────────────────────────────────

/** `XXXXXXXX1234`: everything but the last 4 characters masked. */
export function maskValue(plaintext: string): string {
  const s = plaintext.replace(/\s+/g, "");
  if (s.length <= 4) return "XXXX";
  return "X".repeat(Math.min(s.length - 4, 12)) + s.slice(-4);
}

/** A value the UI sent back unchanged from a masked field: never store it. */
export const isMaskedValue = (v: unknown): boolean => typeof v === "string" && /^X{4,}[A-Za-z0-9]{0,4}$/.test(v);
