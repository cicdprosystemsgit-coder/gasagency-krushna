import { AsyncLocalStorage } from "async_hooks";

/**
 * Level 4 reveal scope. Restricted fields (Aadhaar, PAN, bank details) come back from the
 * database MASKED unless the query runs inside withPiiReveal(). Only these call it:
 *   - src/app/actions/pii.ts revealPii()       → role check, rate limit, audit log
 *   - a user's own profile (their own data)
 *   - data-layer jobs (backfill, key rotation)
 */
const scope = new AsyncLocalStorage<{ reveal: true }>();

export function withPiiReveal<T>(fn: () => PromiseLike<T>): Promise<T> {
  // Await INSIDE the scope: Prisma queries are lazy and only execute on .then(), so returning
  // the un-awaited PrismaPromise would run the query outside the reveal context.
  return scope.run({ reveal: true }, async () => await fn());
}

export const isPiiRevealActive = () => scope.getStore()?.reveal === true;
