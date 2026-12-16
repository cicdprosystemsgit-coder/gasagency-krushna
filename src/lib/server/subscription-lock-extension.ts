/**
 * Prisma write backstop for the subscription read-only lock (docs/SUBSCRIPTION_LOCK_PLAN.md §4.2).
 *
 * The guard (authorize / getAuthorizedSession / withRouteAuth) refuses writes for a locked
 * agency, but some older actions authenticate with a bare getSession(). This extension is the
 * net under them: any create / update / upsert / delete on tenant data is refused when the
 * CURRENT REQUEST's session belongs to a locked agency.
 *
 * Never affected:
 *  - requests with no session cookie: cron, Inngest, webhooks, payment callbacks, login;
 *  - code running outside a request (cookies() throws → allowed);
 *  - SYSTEM_ADMIN sessions;
 *  - the EXEMPT_MODELS below, so a locked agency can still log in / out, read notifications,
 *    register push tokens and PAY to unlock itself.
 *
 * Deliberately free of "@/lib/prisma" imports (it is installed by that module): the agency
 * lookup is injected by the caller.
 */
import { computeAgencyAccess, SUBSCRIPTION_LOCKED_ERROR, type AgencyAccess, type AgencyAccessInput } from "@/lib/subscription-access";

/** Prisma `select` for everything computeAgencyAccess() needs from an Agency row. */
export const AGENCY_ACCESS_SELECT = {
  lockMode: true,
  lockOverrideUntil: true,
  lockMessage: true,
  gracePeriodDays: true,
  trialEndsAt: true,
  subscriptionPlan: true,
  subscription: { select: { isActive: true, endDate: true, plan: true } },
} as const;

export class SubscriptionLockedError extends Error {
  readonly code = "SUBSCRIPTION_LOCKED";
  constructor(message = SUBSCRIPTION_LOCKED_ERROR) {
    super(message);
    this.name = "SubscriptionLockedError";
  }
}

const WRITE_OPERATIONS = new Set([
  "create", "createMany", "createManyAndReturn",
  "update", "updateMany", "updateManyAndReturn",
  "upsert", "delete", "deleteMany",
]);

/** Writable even while locked: auth, billing, platform bookkeeping and notification reads. */
const EXEMPT_MODELS = new Set([
  "Agency",              // superadmin / billing updates; agency settings go through the guard
  "AgencySubscription",  // payment activation
  "CashfreeTransaction", // creating a payment order to renew
  "User",                // last-login, 2FA, password change; user management goes through the guard
  "RefreshToken",
  "TokenBlacklist",
  "RateLimitBucket",
  "AuditLog",
  "JobLog",
  "Notification",        // mark as read
  "UserFcmToken",        // push registration
  "MessageLog",
  "TenantKey",
  "KeyShredRequest",
  "DemoRequest",
]);

// ─── Short-lived per-process cache of agency access state ────────────────────────

const CACHE_TTL_MS = 15_000;
const cache = new Map<string, { access: AgencyAccess; expires: number }>();

export function invalidateAgencyAccessCache(agencyId?: string) {
  if (agencyId) cache.delete(agencyId);
  else cache.clear();
}

export async function getCachedAgencyAccess(
  agencyId: string,
  lookup: (agencyId: string) => Promise<AgencyAccessInput | null>
): Promise<AgencyAccess | null> {
  const hit = cache.get(agencyId);
  const now = Date.now();
  if (hit && hit.expires > now) return hit.access;
  const row = await lookup(agencyId);
  if (!row) {
    cache.delete(agencyId);
    return null;
  }
  const access = computeAgencyAccess(row);
  cache.set(agencyId, { access, expires: now + CACHE_TTL_MS });
  if (cache.size > 5_000) cache.clear(); // bound memory; entries are cheap to rebuild
  return access;
}

/** The agency of the current request's cookie session, or null (no request / no session / SYSTEM_ADMIN). */
async function currentRequestAgencyId(): Promise<string | null> {
  let token: string | undefined;
  try {
    const { cookies } = await import("next/headers");
    token = (await cookies()).get("at")?.value;
  } catch {
    return null; // outside a request scope (cron, scripts, Inngest step)
  }
  if (!token) return null;
  // Signature check only (no DB): the full DB-backed validation already ran in the guard /
  // getSession for this request; here we only need to know whose request it is.
  const { verifyAccessTokenEdge } = await import("@/lib/auth-edge");
  const session = await verifyAccessTokenEdge(token);
  if (!session || session.role === "SYSTEM_ADMIN" || !session.agencyId) return null;
  return session.agencyId;
}

type QueryArgs = {
  model?: string;
  operation: string;
  args: Record<string, unknown>;
  query: (args: Record<string, unknown>) => Promise<unknown>;
};

export function subscriptionLockExtension(lookup: (agencyId: string) => Promise<AgencyAccessInput | null>) {
  return {
    name: "subscription-read-only-lock",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: QueryArgs) {
          if (!WRITE_OPERATIONS.has(operation) || !model || EXEMPT_MODELS.has(model)) {
            return query(args);
          }
          const agencyId = await currentRequestAgencyId();
          if (agencyId) {
            const access = await getCachedAgencyAccess(agencyId, lookup);
            if (access?.readOnly) throw new SubscriptionLockedError();
          }
          return query(args);
        },
      },
    },
  };
}
