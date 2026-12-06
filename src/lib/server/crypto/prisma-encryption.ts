import { decrypt as decryptLegacyV1 } from "../../encryption";
import { getKey, KeyDestroyedError, PLATFORM_TENANT } from "./keyring";
import {
  decryptWithKey, encryptValue, isLegacyV1, isMaskedValue, isV2, keyIdOfValue, maskValue,
} from "./field-crypto";
import { addressIndex, phoneIndex } from "./blind-index";
import { BLIND_INDEXES, ENCRYPTED_FIELDS, ENCRYPTED_FIELD_NAMES, RESTRICTED_FIELD_NAMES } from "./fields";
import { isPiiRevealActive } from "./pii-scope";

/**
 * Prisma query extension: transparent multi-level field encryption
 * (docs/DB_ENCRYPTION_PLAN.md, Phase D step 3).
 *
 *  writes   Level 3–5 fields are encrypted under the row's agency keys; blind indexes are
 *           recomputed; masked values sent back by a form ("XXXXXX1234") are dropped so
 *           they never overwrite the real value.
 *  reads    every v2 / legacy value in the result tree (including nested includes) is
 *           decrypted; Level 4 is masked unless inside withPiiReveal(); Level 5 stays
 *           ciphertext (openSecret()).
 *  filters  `where` / `orderBy` on an encrypted column would silently match nothing, so they
 *           throw; search through the blind-index helpers (src/lib/server/crypto/search.ts).
 *
 * Not covered (by design): $queryRaw/$executeRaw and nested relation writes into encrypted
 * models (none exist; the posture check DB-16 catches any plaintext that slips through).
 */
type Obj = Record<string, unknown>;
type Delegate = { findMany(args: Obj): Promise<Array<{ agencyId?: string | null; id?: string }>> };
export type BaseClient = Record<string, unknown>;

export const ERASED = "[erased]";
const SECRET_FIELD_NAMES = new Set(
  Object.values(ENCRYPTED_FIELDS).flatMap((f) => Object.entries(f).filter(([, c]) => c === "secrets").map(([n]) => n)),
);

const isPlainObject = (v: unknown): v is Obj =>
  !!v && typeof v === "object" && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

export class EncryptedFieldFilterError extends Error {}

// ─── Filters ─────────────────────────────────────────────────────────────────

function assertNoEncryptedFilter(model: string, where: unknown, fields: Record<string, unknown>) {
  if (!isPlainObject(where)) return;
  for (const [k, v] of Object.entries(where)) {
    if (k === "AND" || k === "OR" || k === "NOT") {
      for (const sub of Array.isArray(v) ? v : [v]) assertNoEncryptedFilter(model, sub, fields);
      continue;
    }
    if (!(k in fields)) continue;
    // Null checks work on ciphertext; anything else cannot.
    const nullCheck = v === null || (isPlainObject(v) && Object.keys(v).every((op) => (op === "not" || op === "equals") && v[op] === null));
    if (!nullCheck) {
      throw new EncryptedFieldFilterError(
        `${model}.${k} is encrypted and cannot be filtered in SQL; use the blind-index search helpers`,
      );
    }
  }
}

function assertNoEncryptedOrder(model: string, orderBy: unknown, fields: Record<string, unknown>) {
  for (const o of Array.isArray(orderBy) ? orderBy : [orderBy]) {
    if (!isPlainObject(o)) continue;
    for (const k of Object.keys(o)) {
      if (k in fields) throw new EncryptedFieldFilterError(`${model}.${k} is encrypted and cannot be sorted in SQL`);
    }
  }
}

// ─── Writes ──────────────────────────────────────────────────────────────────

function delegateOf(base: BaseClient, model: string): Delegate {
  return base[model.charAt(0).toLowerCase() + model.slice(1)] as Delegate;
}

/** The tenant (agency id or "platform") whose keys encrypt this write. */
async function tenantFor(model: string, data: Obj, where: unknown, base: BaseClient): Promise<string> {
  if (model === "Agency") {
    const id = (typeof data.id === "string" && data.id) || (isPlainObject(where) && typeof where.id === "string" && where.id);
    if (id) return id;
    throw new Error("Agency secrets can only be written to an agency whose id is known (pass data.id or where.id)");
  }
  if (typeof data.agencyId === "string") return data.agencyId;
  if (data.agencyId === null) return PLATFORM_TENANT;
  const agency = data.agency;
  if (isPlainObject(agency) && isPlainObject(agency.connect) && typeof agency.connect.id === "string") return agency.connect.id;
  if (!where) return PLATFORM_TENANT; // create without an agency (platform users)
  if (isPlainObject(where) && typeof where.agencyId === "string") return where.agencyId;
  // Committed rows only: inside an interactive transaction a row created earlier in the same
  // transaction is not visible here; pass agencyId in `data` or `where` in that case.
  const rows = await delegateOf(base, model).findMany({ where, select: { agencyId: true }, distinct: ["agencyId"], take: 2 });
  if (rows.length > 1) throw new Error(`${model}: one write may not change encrypted fields of several agencies`);
  return rows[0]?.agencyId ?? PLATFORM_TENANT;
}

async function encryptData(model: string, input: Obj, tenant: string): Promise<Obj> {
  const fields = ENCRYPTED_FIELDS[model];
  const blind = BLIND_INDEXES[model] ?? {};
  const data: Obj = { ...input };
  for (const [field, cls] of Object.entries(fields)) {
    if (!(field in data)) continue;
    let v = data[field];
    const wrapped = isPlainObject(v) && "set" in v;
    if (wrapped) v = (v as Obj).set;
    if (v === undefined) continue;

    let out: string | null;
    let plain: string | null = null;
    let reindex = true;
    if (v === null) {
      out = null;
    } else if (typeof v !== "string") {
      continue;
    } else if (cls === "restricted" && isMaskedValue(v)) {
      delete data[field]; // the masked value came back from a form: keep what is stored
      continue;
    } else if (isV2(v)) {
      out = v; // already encrypted (backfill, copy of a stored value)
      reindex = false;
    } else {
      plain = isLegacyV1(v) ? decryptLegacyV1(v) : v;
      out = await encryptValue(plain, { tenant, cls, field });
    }
    data[field] = wrapped ? { set: out } : out;

    const idx = blind[field];
    if (idx && reindex) {
      const indexTenant = idx.scope === "platform" ? PLATFORM_TENANT : tenant;
      data[idx.column] = plain === null ? [] : idx.kind === "phone" ? await phoneIndex(indexTenant, plain) : await addressIndex(indexTenant, plain);
    }
  }
  return data;
}

async function encryptArgs(model: string, operation: string, args: Obj, base: BaseClient): Promise<Obj> {
  const out: Obj = { ...args };
  const one = async (data: unknown, where: unknown) => {
    if (!isPlainObject(data)) return data;
    return encryptData(model, data, await tenantFor(model, data, where, base));
  };
  switch (operation) {
    case "create":
      out.data = await one(args.data, undefined);
      break;
    case "createMany":
    case "createManyAndReturn":
      out.data = Array.isArray(args.data)
        ? await Promise.all(args.data.map((d) => one(d, undefined)))
        : await one(args.data, undefined);
      break;
    case "update":
    case "updateMany":
    case "updateManyAndReturn":
      out.data = await one(args.data, args.where);
      break;
    case "upsert": {
      out.create = await one(args.create, undefined);
      if (isPlainObject(args.update)) {
        const rows = await delegateOf(base, model).findMany({ where: args.where, select: { agencyId: true }, take: 1 });
        const tenant = rows.length
          ? model === "Agency" ? String((args.where as Obj).id) : (rows[0].agencyId ?? PLATFORM_TENANT)
          : await tenantFor(model, args.create as Obj, undefined, base);
        out.update = await encryptData(model, args.update, tenant);
      }
      break;
    }
  }
  return out;
}

// ─── Reads ───────────────────────────────────────────────────────────────────

function collectKeyIds(v: unknown, field: string | null, acc: Set<string>) {
  if (typeof v === "string") {
    if (field && isV2(v) && ENCRYPTED_FIELD_NAMES.has(field) && !SECRET_FIELD_NAMES.has(field)) acc.add(keyIdOfValue(v));
    return;
  }
  if (Array.isArray(v)) for (const x of v) collectKeyIds(x, field, acc);
  else if (isPlainObject(v)) for (const [k, x] of Object.entries(v)) collectKeyIds(x, k, acc);
}

function readValue(field: string, v: string, keys: Map<string, Buffer | null>): string {
  let plain: string;
  if (isV2(v)) {
    const key = keys.get(keyIdOfValue(v));
    plain = key ? decryptWithKey(v, key, field) : ERASED;
  } else if (isLegacyV1(v)) {
    try {
      plain = decryptLegacyV1(v);
    } catch {
      plain = v;
    }
  } else {
    plain = v;
  }
  if (RESTRICTED_FIELD_NAMES.has(field) && plain !== ERASED && !isPiiRevealActive()) return maskValue(plain);
  return plain;
}

function transform(v: unknown, keys: Map<string, Buffer | null>): void {
  if (Array.isArray(v)) {
    for (const x of v) transform(x, keys);
    return;
  }
  if (!isPlainObject(v)) return;
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === "string") {
      if (ENCRYPTED_FIELD_NAMES.has(k) && !SECRET_FIELD_NAMES.has(k)) v[k] = readValue(k, x, keys);
    } else if (x && typeof x === "object") {
      transform(x, keys);
    }
  }
}

export async function decryptResult<T>(result: T): Promise<T> {
  if (!result || typeof result !== "object") return result;
  const ids = new Set<string>();
  collectKeyIds(result, null, ids);
  const keys = new Map<string, Buffer | null>();
  await Promise.all(
    [...ids].map(async (id) => {
      try {
        keys.set(id, await getKey(id));
      } catch (e) {
        if (e instanceof KeyDestroyedError) keys.set(id, null);
        else throw e;
      }
    }),
  );
  transform(result, keys);
  return result;
}

// ─── Extension ───────────────────────────────────────────────────────────────

const WRITE_OPS = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert"]);

export function fieldEncryptionExtension(base: BaseClient) {
  return {
    name: "multi-level-field-encryption",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: {
          model: string;
          operation: string;
          args: Obj;
          query: (args: Obj) => Promise<unknown>;
        }) {
          const fields = ENCRYPTED_FIELDS[model];
          let a = args;
          if (fields && a) {
            assertNoEncryptedFilter(model, a.where, fields);
            if (a.orderBy) assertNoEncryptedOrder(model, a.orderBy, fields);
            if (WRITE_OPS.has(operation)) a = await encryptArgs(model, operation, a, base);
          }
          return decryptResult(await query(a));
        },
      },
    },
  };
}
