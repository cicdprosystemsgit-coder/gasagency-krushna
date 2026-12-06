import crypto from "crypto";
import { activeKey } from "./keyring";

/**
 * Blind indexes (docs/DB_ENCRYPTION_PLAN.md, Phase D step 2): keyed HMACs that let the app
 * find an encrypted value without decrypting the table.
 *
 *   phone    one token per trailing 4..12 digits  → search by the last 4+ digits or the
 *            full number (prefix / middle searches are no longer possible)
 *   address  one token per word of 3+ letters      → whole-word search, any word order
 *
 * The HMAC key is per agency (class "index", wrapped by the separate index root key), so the
 * same phone number produces unrelated tokens in two agencies, and tokens are useless
 * without the key. Tokens are 128-bit (22 base64url chars).
 */
const MIN_PHONE = 4;
const MAX_PHONE = 12;
const MAX_ADDRESS_TOKENS = 40;

async function tokenizer(tenant: string) {
  const { key } = await activeKey(tenant, "index");
  return (kind: string, v: string) =>
    crypto.createHmac("sha256", key).update(`${kind}|${v}`).digest().subarray(0, 16).toString("base64url");
}

const digitsOf = (s: string) => s.replace(/\D/g, "");

export function addressWords(s: string): string[] {
  const words = s
    .normalize("NFKD")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);
  return [...new Set(words)].slice(0, MAX_ADDRESS_TOKENS);
}

/** Tokens stored with a phone number. */
export async function phoneIndex(tenant: string, phone: string | null | undefined): Promise<string[]> {
  const d = digitsOf(phone ?? "");
  if (d.length < MIN_PHONE) return [];
  const t = await tokenizer(tenant);
  const out: string[] = [];
  for (let n = MIN_PHONE; n <= Math.min(MAX_PHONE, d.length); n++) out.push(t("phone", d.slice(-n)));
  return out;
}

/** Tokens stored with an address. */
export async function addressIndex(tenant: string, address: string | null | undefined): Promise<string[]> {
  const words = addressWords(address ?? "");
  if (words.length === 0) return [];
  const t = await tokenizer(tenant);
  return words.map((w) => t("addr", w));
}

/** Token to search phones by: matches numbers that END with the typed digits (≥ 4). */
export async function phoneSearchToken(tenant: string, query: string): Promise<string | null> {
  const d = digitsOf(query);
  if (d.length < MIN_PHONE) return null;
  return (await tokenizer(tenant))("phone", d.slice(-MAX_PHONE));
}

/** Tokens to search addresses by: every typed word (3+ letters) must appear. */
export async function addressSearchTokens(tenant: string, query: string): Promise<string[] | null> {
  const words = addressWords(query);
  if (words.length === 0) return null;
  const t = await tokenizer(tenant);
  return words.map((w) => t("addr", w));
}
