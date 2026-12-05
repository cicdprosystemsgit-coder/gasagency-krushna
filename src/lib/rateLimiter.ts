import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Fixed-window rate limiter backed by Postgres (table "RateLimitBucket"), so limits are
 * shared by every app instance and survive restarts/deploys (the previous in-memory map
 * was reset by each deploy, giving an attacker a fresh budget).
 *
 * One atomic upsert per check. If the database is unreachable the in-memory limiter below
 * is used instead, so a DB hiccup neither blocks every login nor disables limiting.
 */

// ── In-memory fallback ───────────────────────────────────────────────────────
interface RateRecord {
  count: number;
  resetAt: number;
}
const store = new Map<string, RateRecord>();
const MAX_KEYS = 100_000;
let lastSweep = Date.now();
function sweep(now: number) {
  if (now - lastSweep < 60_000 && store.size < MAX_KEYS) return;
  lastSweep = now;
  for (const [k, rec] of store) if (now > rec.resetAt) store.delete(k);
  if (store.size >= MAX_KEYS) {
    let toDrop = store.size - MAX_KEYS + 1000;
    for (const k of store.keys()) {
      if (toDrop-- <= 0) break;
      store.delete(k);
    }
  }
}
function memoryHit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  sweep(now);
  const rec = store.get(key);
  if (!rec || now > rec.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (rec.count >= max) return false;
  rec.count++;
  return true;
}

// ── Postgres store ───────────────────────────────────────────────────────────
const MAX_KEY_LENGTH = 300;
let lastDbSweep = 0;

function normalizeKey(key: string): string {
  return key.length > MAX_KEY_LENGTH ? key.slice(0, MAX_KEY_LENGTH) : key;
}

async function sweepExpired() {
  const now = Date.now();
  if (now - lastDbSweep < 5 * 60_000) return;
  lastDbSweep = now;
  await prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: new Date() } } }).catch(() => {});
}

/**
 * Counts one attempt. Returns true if the request is allowed, false if it should be blocked.
 * @param key      Unique key (e.g. `login:${ip}:${email}`)
 * @param max      Max attempts allowed in the window
 * @param windowMs Time window in milliseconds
 */
export async function checkRateLimit(key: string, max = 5, windowMs = 15 * 60_000): Promise<boolean> {
  const k = normalizeKey(key);
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${k}, 1, now() + make_interval(secs => ${windowMs / 1000}))
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimitBucket"."resetAt" < now() THEN 1
                         ELSE "RateLimitBucket"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" < now()
                         THEN now() + make_interval(secs => ${windowMs / 1000})
                         ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count"`;
    void sweepExpired();
    return Number(rows[0]?.count ?? 1) <= max;
  } catch (e) {
    console.error("[rateLimiter] DB store unavailable, using in-memory fallback", e instanceof Error ? e.message : e);
    return memoryHit(k, max, windowMs);
  }
}

/** Reset the counter (e.g. after a successful login). */
export async function resetRateLimit(key: string): Promise<void> {
  const k = normalizeKey(key);
  store.delete(k);
  await prisma.rateLimitBucket.deleteMany({ where: { key: k } }).catch(() => {});
}
