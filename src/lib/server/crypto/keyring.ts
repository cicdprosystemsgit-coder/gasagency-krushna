import crypto from "crypto";
import { rootKeyProvider, type RootName } from "./root-keys";

/**
 * Multi-level key hierarchy (docs/DB_ENCRYPTION_PLAN.md §5).
 *
 *   K0 root keys (KMS / local)         ─wraps→  K1 agency key ("agency")
 *   K1 agency key                      ─wraps→  K2 data keys: contact | restricted | secrets
 *   K0 "secrets" root (separate)       ─wraps→  Level 5 inner key ("secrets-inner")
 *   K0 "index" root                    ─wraps→  blind-index key ("index")
 *
 * Every key is 256-bit random, generated here, and stored only wrapped (TenantKey table).
 * Plain keys live in process memory with a 1-hour TTL. While the root provider is
 * unreachable, cached keys stay usable (stale-while-error) so a KMS outage does not stop
 * a running app.
 *
 * Key ids: `<tenant>.<class>.<version>` where tenant is the Agency id, or "platform" for
 * users without an agency.
 */
export type KeyClass = "agency" | "contact" | "restricted" | "secrets" | "secrets-inner" | "index";
export type DataKeyClass = Exclude<KeyClass, "agency">;
export const PLATFORM_TENANT = "platform";

export interface TenantKeyRow {
  agencyId: string;
  keyClass: string;
  version: number;
  wrappedKey: string | null;
  wrappedBy: string;
  status: string;
}

/** Storage for wrapped keys; implemented over Prisma in src/lib/prisma.ts (and in tests). */
export interface KeyStore {
  findActive(tenant: string, keyClass: KeyClass): Promise<TenantKeyRow | null>;
  findVersion(tenant: string, keyClass: KeyClass, version: number): Promise<TenantKeyRow | null>;
  /** Insert if (tenant, class, version) does not exist yet; a concurrent winner is fine. */
  insertIfAbsent(row: Omit<TenantKeyRow, "status">): Promise<void>;
}

export class KeyDestroyedError extends Error {
  constructor(keyId: string) {
    super(`Key ${keyId} has been crypto-shredded; data encrypted under it is permanently unreadable`);
  }
}

const TTL_MS = 60 * 60 * 1000;
const ACTIVE_TTL_MS = 5 * 60 * 1000;

let store: KeyStore | null = null;
const keyCache = new Map<string, { key: Buffer; expires: number }>();
const activeCache = new Map<string, { version: number; expires: number }>();
const inflight = new Map<string, Promise<Buffer>>();

export function configureKeyStore(s: KeyStore) {
  store = s;
}

function requireStore(): KeyStore {
  if (!store) throw new Error("Key store not configured (src/lib/prisma.ts configures it)");
  return store;
}

export const keyIdOf = (tenant: string, cls: KeyClass, version: number) => `${tenant}.${cls}.${version}`;

export function parseKeyId(keyId: string): { tenant: string; cls: KeyClass; version: number } {
  const m = /^([A-Za-z0-9_-]+)\.(agency|contact|restricted|secrets|secrets-inner|index)\.(\d+)$/.exec(keyId);
  if (!m) throw new Error(`Malformed key id "${keyId}"`);
  return { tenant: m[1], cls: m[2] as KeyClass, version: Number(m[3]) };
}

/** Which root key wraps a class directly (null = wrapped by the agency key). */
function rootFor(cls: KeyClass): RootName | null {
  if (cls === "agency") return "data";
  if (cls === "secrets-inner") return "secrets";
  if (cls === "index") return "index";
  return null;
}

const wrapContext = (tenant: string, cls: KeyClass, version: number) => ({
  purpose: "gasagency-tenant-key",
  tenant,
  keyClass: cls,
  version: String(version),
});

function aesWrap(kek: Buffer, key: Buffer, aad: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", kek, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(key), c.final()]);
  return "a1:" + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url");
}

function aesUnwrap(kek: Buffer, wrapped: string, aad: string): Buffer {
  if (!wrapped.startsWith("a1:")) throw new Error("Not an agency-wrapped key");
  const buf = Buffer.from(wrapped.slice(3), "base64url");
  const d = crypto.createDecipheriv("aes-256-gcm", kek, buf.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
}

async function unwrapRow(row: TenantKeyRow): Promise<Buffer> {
  const cls = row.keyClass as KeyClass;
  const id = keyIdOf(row.agencyId, cls, row.version);
  if (row.status === "destroyed" || !row.wrappedKey) throw new KeyDestroyedError(id);
  const root = rootFor(cls);
  if (root) return rootKeyProvider().unwrap(root, row.wrappedKey, wrapContext(row.agencyId, cls, row.version));
  const m = /^agency:(\d+)$/.exec(row.wrappedBy);
  if (!m) throw new Error(`Data key ${id} has unknown wrapper ${row.wrappedBy}`);
  const agencyKey = await getKey(keyIdOf(row.agencyId, "agency", Number(m[1])));
  return aesUnwrap(agencyKey, row.wrappedKey, `dek|${id}|agency:${m[1]}`);
}

/** Plain key for a key id (cached). Throws KeyDestroyedError for shredded keys. */
export async function getKey(keyId: string): Promise<Buffer> {
  const now = Date.now();
  const hit = keyCache.get(keyId);
  if (hit && hit.expires > now) return hit.key;
  const pending = inflight.get(keyId);
  if (pending) return pending;

  const load = (async () => {
    const { tenant, cls, version } = parseKeyId(keyId);
    let row: TenantKeyRow | null;
    try {
      row = await requireStore().findVersion(tenant, cls, version);
      if (!row) throw new Error(`Key ${keyId} not found`);
      const key = await unwrapRow(row);
      keyCache.set(keyId, { key, expires: Date.now() + TTL_MS });
      return key;
    } catch (e) {
      // Stale-while-error: a KMS/DB hiccup must not take down a running app...
      if (hit && !(e instanceof KeyDestroyedError)) {
        keyCache.set(keyId, { key: hit.key, expires: Date.now() + 60_000 });
        return hit.key;
      }
      // ...but a destroyed key is gone for good, cached or not.
      if (e instanceof KeyDestroyedError) keyCache.delete(keyId);
      throw e;
    }
  })();
  inflight.set(keyId, load);
  try {
    return await load;
  } finally {
    inflight.delete(keyId);
  }
}

async function createKey(tenant: string, cls: KeyClass, version: number): Promise<void> {
  const material = crypto.randomBytes(32);
  try {
    const root = rootFor(cls);
    if (root) {
      const p = rootKeyProvider();
      await requireStore().insertIfAbsent({
        agencyId: tenant, keyClass: cls, version,
        wrappedKey: await p.wrap(root, material, wrapContext(tenant, cls, version)),
        wrappedBy: p.describe(root),
      });
      return;
    }
    const agency = await activeKey(tenant, "agency");
    const agencyVersion = parseKeyId(agency.keyId).version;
    const id = keyIdOf(tenant, cls, version);
    await requireStore().insertIfAbsent({
      agencyId: tenant, keyClass: cls, version,
      wrappedKey: aesWrap(agency.key, material, `dek|${id}|agency:${agencyVersion}`),
      wrappedBy: `agency:${agencyVersion}`,
    });
  } finally {
    material.fill(0); // the stored (possibly a concurrent winner's) key is re-read below
  }
}

/** The active key of a class for a tenant, created on first use. */
export async function activeKey(tenant: string, cls: KeyClass): Promise<{ keyId: string; key: Buffer }> {
  const cacheKey = `${tenant}.${cls}`;
  const now = Date.now();
  const cached = activeCache.get(cacheKey);
  if (cached && cached.expires > now) {
    const keyId = keyIdOf(tenant, cls, cached.version);
    return { keyId, key: await getKey(keyId) };
  }
  let row = await requireStore().findActive(tenant, cls);
  if (!row) {
    await createKey(tenant, cls, 1);
    row = await requireStore().findActive(tenant, cls);
    if (!row) throw new Error(`Could not create ${cacheKey} key (destroyed or retired without a successor?)`);
  }
  activeCache.set(cacheKey, { version: row.version, expires: now + ACTIVE_TTL_MS });
  const keyId = keyIdOf(tenant, cls, row.version);
  return { keyId, key: await getKey(keyId) };
}

/** Rotation: add the next version of a class for a tenant; it becomes the active one. */
export async function rotateKey(tenant: string, cls: KeyClass, markRetired: (version: number) => Promise<void>) {
  const current = await requireStore().findActive(tenant, cls);
  const next = (current?.version ?? 0) + 1;
  await createKey(tenant, cls, next);
  if (current) await markRetired(current.version);
  activeCache.delete(`${tenant}.${cls}`);
  return keyIdOf(tenant, cls, next);
}

/** Drop every cached key (after crypto-shredding, and in tests). */
export function clearKeyCache() {
  keyCache.clear();
  activeCache.clear();
}
