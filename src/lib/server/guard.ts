import "server-only";

/**
 * Server-side authorization guard (Phase 1 of docs/SECURITY_HARDENING_PLAN.md).
 *
 * Every server action / API route that reads or changes tenant data should go
 * through `authorize()` (returns a result object, fits existing `{ error }`
 * action shapes) or `requireAuth()` (throws AuthError, for new code).
 *
 * What it enforces — independently of anything the UI hides or shows:
 *  1. A valid, non-blacklisted access token (getSession).
 *  2. The user still exists, is active, and still belongs to the token's agency
 *     (role/agency are read from the DB, so a demotion or deactivation takes
 *     effect immediately instead of when the 6h JWT expires).
 *  3. The agency is ACTIVE (suspended agencies are locked out server-side).
 *  4. Optional coarse role gate (`roles`).
 *  5. Optional fine-grained RBAC permission (`permission`) and tab permission
 *     (`tab`) — honouring the Access Management overrides (user → custom role
 *     → base role → defaults) via checkPermission().
 *
 * It returns a tenant-scoped Prisma client (`ctx.db`) that injects agencyId
 * into every query.
 */

import { cache } from "react";
import { redirect } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import type { Role } from "@/generated/prisma";
import { getSession, verifySession, type SessionPayload } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/rbac";
import { tabActionKey } from "@/lib/rbac-tabs";
import { createTenantPrisma } from "@/lib/prisma-tenant";
import { writeAuditLog } from "@/lib/audit";
import { computeAgencyAccess, SUBSCRIPTION_LOCKED_ERROR } from "@/lib/subscription-access";
import { AGENCY_ACCESS_SELECT, SubscriptionLockedError } from "@/lib/server/subscription-lock-extension";

export type CrudAction = "create" | "read" | "update" | "delete";

export interface GuardOptions {
  /** Coarse role gate. Omit to allow any role (subject to `permission`). */
  roles?: readonly Role[];
  /** Fine-grained RBAC check: [resource, action], e.g. ["commercialSales", "create"]. */
  permission?: readonly [resource: string, action: CrudAction];
  /** Tab-level RBAC check: [resource, tabKey]. */
  tab?: readonly [resource: string, tabKey: string];
  /**
   * Allow SYSTEM_ADMIN (who has no agencyId). Off by default: tenant actions
   * require an agency context.
   */
  allowSystemAdmin?: boolean;
  /**
   * This call changes data. Refused while the agency's subscription has expired (read-only
   * mode, docs/SUBSCRIPTION_LOCK_PLAN.md). Implied by a `permission` whose action is not "read"
   * and, in withRouteAuth, by any HTTP method other than GET / HEAD / OPTIONS.
   */
  write?: boolean;
  /** Let this write through in read-only mode (billing, notifications, push registration). */
  allowWhenLocked?: boolean;
}

export interface AuthContext {
  userId: string;
  name: string;
  email: string;
  role: Role;
  customRoleId: string | null;
  /** Always set for tenant users. Empty string only for SYSTEM_ADMIN when allowSystemAdmin is true. */
  agencyId: string;
  /** Tenant-scoped Prisma client — agencyId is injected into every query. */
  db: ReturnType<typeof createTenantPrisma>;
}

export class AuthError extends Error {
  constructor(
    public readonly status: 401 | 403,
    message = status === 401 ? "Unauthorized" : "You do not have permission to perform this action"
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export type AuthResult =
  | { ok: true; ctx: AuthContext }
  | { ok: false; status: 401 | 403; error: string };

// Request-scoped (React cache) fresh lookup of the acting user.
const loadActor = cache(async (userId: string) =>
  prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      customRoleId: true,
      isActive: true,
      agencyId: true,
      agency: { select: { status: true, ...AGENCY_ACCESS_SELECT } },
    },
  })
);

function deny(status: 401 | 403, error?: string): AuthResult {
  const e = new AuthError(status, error);
  return { ok: false, status, error: e.message };
}

function logDenied(userId: string, agencyId: string | null, reason: string) {
  // Fire-and-forget security event; never block the request on audit writes.
  void writeAuditLog({
    userId,
    agencyId,
    action: "PERMISSION_DENIED",
    entityType: "Authorization",
    after: { reason },
  }).catch(() => {});
}

/**
 * Non-throwing guard. Use in existing actions:
 *
 *   const auth = await authorize({ permission: ["commercialSales", "create"] });
 *   if (!auth.ok) return { error: auth.error };
 *   const { ctx } = auth;
 */
export async function authorize(opts: GuardOptions = {}): Promise<AuthResult> {
  const session = await getSession();
  return authorizeFromSession(session, opts);
}

/**
 * Shared authorization evaluator for cookie sessions and Bearer tokens.
 */
export async function authorizeFromSession(
  session: Pick<SessionPayload, "userId" | "agencyId"> | null,
  opts: GuardOptions = {}
): Promise<AuthResult> {
  if (!session) return deny(401);

  const user = await loadActor(session.userId);
  if (!user || !user.isActive) return deny(401);

  // The token's agency must still match the user's agency in the DB.
  if ((session.agencyId ?? null) !== (user.agencyId ?? null)) return deny(401);

  if (user.role === "SYSTEM_ADMIN") {
    if (!opts.allowSystemAdmin) return deny(403);
  } else {
    if (!user.agencyId) return deny(401);
    if (user.agency?.status !== "ACTIVE") return deny(403, "Your agency account is not active");

    // Subscription expired → read-only mode: reads pass, writes are refused (fresh DB state).
    const isWrite = opts.write ?? (opts.permission ? opts.permission[1] !== "read" : false);
    // Not logged as PERMISSION_DENIED: an expected business state, not a security event
    // (it would otherwise trip the superadmin security alerts).
    if (isWrite && !opts.allowWhenLocked && user.agency && computeAgencyAccess(user.agency).readOnly) {
      return deny(403, SUBSCRIPTION_LOCKED_ERROR);
    }
  }

  if (opts.roles && !opts.roles.includes(user.role)) {
    logDenied(user.id, user.agencyId, `role ${user.role} not in [${opts.roles.join(",")}]`);
    return deny(403);
  }

  if (opts.permission) {
    const [resource, action] = opts.permission;
    if (!(await checkPermission(user.id, resource, action))) {
      logDenied(user.id, user.agencyId, `permission ${resource}:${action}`);
      return deny(403);
    }
  }

  if (opts.tab) {
    const [resource, tabKey] = opts.tab;
    if (!(await checkPermission(user.id, resource, tabActionKey(tabKey)))) {
      logDenied(user.id, user.agencyId, `tab ${resource}:${tabKey}`);
      return deny(403);
    }
  }

  return {
    ok: true,
    ctx: {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      customRoleId: user.customRoleId,
      agencyId: user.agencyId ?? "",
      db: createTenantPrisma(user.agencyId ?? null, user.role),
    },
  };
}

/** Throwing variant for new code / API routes. */
export async function requireAuth(opts: GuardOptions = {}): Promise<AuthContext> {
  const res = await authorize(opts);
  if (!res.ok) throw new AuthError(res.status, res.error);
  return res.ctx;
}

/**
 * Adapter for existing actions written against getSession(): returns a
 * session-shaped object built from the FRESH, authorized DB context, so the
 * function body can stay unchanged while the guard does the enforcement.
 */
export function toSession(ctx: AuthContext) {
  return {
    userId: ctx.userId,
    email: ctx.email,
    name: ctx.name,
    role: ctx.role,
    customRoleId: ctx.customRoleId,
    agencyId: ctx.agencyId,
  };
}

/**
 * Page-level guard for server components (page.tsx). The proxy only checks the
 * role's URL prefix; this enforces the RBAC "read" permission for the page's
 * resource, including Access Management overrides. Redirects on failure.
 */
export async function requirePageAccess(resource: string, opts: Omit<GuardOptions, "permission"> = {}) {
  // Self-service profile pages are available to every active authenticated user
  const res = resource === "profile"
    ? await authorize({ allowSystemAdmin: true, ...opts })
    : await authorize({ ...opts, permission: [resource, "read"] });
  if (!res.ok) redirect(res.status === 401 ? "/login" : "/unauthorized");
  return res.ctx;
}

/**
 * Drop-in replacement for `getSession()` inside existing server actions:
 *
 *   const session = await getAuthorizedSession("salaries", "create");
 *   if (!session || ...) return { error: "Unauthorized" };   // unchanged
 *
 * Returns null when the caller is unauthenticated OR lacks the RBAC permission,
 * so each action's existing "unauthorized" branch (with its own return shape)
 * handles the denial. Uses fresh DB role/agency and Access Management overrides.
 */
export async function getAuthorizedSession(
  resource: string,
  action: CrudAction,
  opts: Omit<GuardOptions, "permission"> = {}
) {
  const res = await authorize({ ...opts, permission: [resource, action] });
  return res.ok ? toSession(res.ctx) : null;
}

/**
 * Verifies that a client-supplied foreign id belongs to the caller's agency.
 * Use before linking any record (customerId, productId, vehicleId, ...).
 */
type OwnedModel =
  | "customer"
  | "product"
  | "user"
  | "deliveryVehicle"
  | "personalAccount"
  | "expenseCategory"
  | "branch";

async function findAgencyOf(model: OwnedModel, where: { id: string; agencyId?: string }) {
  const select = { agencyId: true } as const;
  switch (model) {
    case "customer":        return prisma.customer.findFirst({ where, select });
    case "product":         return prisma.product.findFirst({ where, select });
    case "user":            return prisma.user.findFirst({ where, select });
    case "deliveryVehicle": return prisma.deliveryVehicle.findFirst({ where, select });
    case "personalAccount": return prisma.personalAccount.findFirst({ where, select });
    case "expenseCategory": return prisma.expenseCategory.findFirst({ where, select });
    case "branch":          return prisma.branch.findFirst({ where, select });
  }
}

export async function assertOwned(
  ctx: Pick<AuthContext, "agencyId"> & { userId?: string },
  model: OwnedModel,
  id: string | null | undefined
): Promise<boolean> {
  if (!id || typeof id !== "string") return false;
  if (await findAgencyOf(model, { id, agencyId: ctx.agencyId })) return true;

  // Miss: if the id exists in ANOTHER agency, this is a cross-tenant reference (a
  // tampered request or a bug) — record it as a security event (Phase 4 item 7).
  void (async () => {
    const other = await findAgencyOf(model, { id });
    if (!other) return; // simply not found: not a security event
    const userId = ctx.userId ?? (await getSession())?.userId ?? "unknown";
    await writeAuditLog({
      userId,
      agencyId: ctx.agencyId || null,
      action: "CROSS_TENANT_ACCESS",
      entityType: model,
      entityId: id,
      after: { reason: "foreign id belongs to another agency" },
    });
  })().catch(() => {});
  return false;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

function issuesToFieldErrors(issues: readonly z.ZodIssue[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/**
 * Composable server-action wrapper (Phase 1 of docs/SECURITY_HARDENING_PLAN.md):
 *   authorize(guardOpts) → schema.safeParse(input) → handler(data, ctx)
 * Maps AuthError / Zod errors cleanly and never leaks Prisma/stack internals.
 */
export function defineAction<TSchema extends z.ZodTypeAny, TData>(
  schema: TSchema,
  guardOpts: GuardOptions,
  handler: (input: z.infer<TSchema>, ctx: AuthContext) => Promise<TData>
): (rawInput: unknown) => Promise<ActionResult<TData>> {
  return async (rawInput: unknown) => {
    const auth = await authorize(guardOpts);
    if (!auth.ok) return { ok: false, error: auth.error };

    const parsed = schema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid input",
        fieldErrors: issuesToFieldErrors(parsed.error.issues),
      };
    }

    try {
      const data = await handler(parsed.data, auth.ctx);
      return { ok: true, data };
    } catch (err) {
      if (err instanceof AuthError || err instanceof SubscriptionLockedError) {
        return { ok: false, error: err.message };
      }
      console.error("[defineAction] Unhandled error:", err);
      return { ok: false, error: "An unexpected error occurred. Please try again." };
    }
  };
}

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface RouteAuthOptions extends GuardOptions {
  /** Also accept `Authorization: Bearer <accessToken>` (used by mobile API routes). */
  allowBearer?: boolean;
}

/**
 * Route-handler authorization wrapper (Phase 1, item 6 of docs/SECURITY_HARDENING_PLAN.md).
 * Validates cookie session (and optionally Bearer JWT) against fresh DB state and RBAC,
 * returning 401/403 JSON on denial and 500 JSON without internal details on unexpected errors.
 */
export function withRouteAuth<TArgs extends unknown[]>(
  handler: (req: NextRequest, ctx: AuthContext, ...rest: TArgs) => Promise<Response>,
  opts: RouteAuthOptions = {}
) {
  return async (req: NextRequest, ...rest: TArgs): Promise<Response> => {
    let session = await getSession();
    if (!session && opts.allowBearer) {
      const authHeader = req.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        session = await verifySession(authHeader.slice(7));
      }
    }

    // Any state-changing method is a write unless the route says otherwise (read-only lock).
    const write = opts.write ?? !READ_METHODS.has(req.method.toUpperCase());
    const auth = await authorizeFromSession(session, { ...opts, write });
    if (!auth.ok) {
      const code = auth.error === SUBSCRIPTION_LOCKED_ERROR ? { code: "SUBSCRIPTION_LOCKED" } : {};
      return NextResponse.json({ error: auth.error, ...code }, { status: auth.status });
    }

    try {
      return await handler(req, auth.ctx, ...rest);
    } catch (err) {
      if (err instanceof AuthError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      if (err instanceof SubscriptionLockedError) {
        return NextResponse.json({ error: err.message, code: err.code }, { status: 403 });
      }
      console.error("[withRouteAuth] Unhandled error:", err);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}
