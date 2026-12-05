import "server-only";

import { prisma } from "@/lib/prisma";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Transaction options for stock-locked work: the live stock summary scans the
 * agency's movement history, which can exceed Prisma's 5 s default.
 */
export const STOCK_TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

/**
 * Serialises stock-out operations per (agency, product) — Phase 2, item 7.
 *
 * Every "check available stock, then write a movement" sequence must run inside
 * a transaction that first takes this lock. Postgres transaction-level advisory
 * locks are released automatically on commit/rollback, so two concurrent
 * dispatches/sales of the same product can no longer both pass the availability
 * check and drive stock negative. Locks are taken in sorted order to avoid
 * deadlocks when one operation touches several products.
 */
export async function lockStock(tx: Tx, agencyId: string, productIds: string | string[]) {
  const ids = [...new Set(Array.isArray(productIds) ? productIds : [productIds])].sort();
  for (const productId of ids) {
    const key = `stock:${agencyId}:${productId}`;
    // $executeRaw: pg_advisory_xact_lock returns void, which $queryRaw cannot deserialize.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}
