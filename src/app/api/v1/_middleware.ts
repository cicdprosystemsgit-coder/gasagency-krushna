import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/lib/server/api-keys";
import { verifyAccessToken } from "@/lib/auth";
import { checkPermission } from "@/lib/rbac";
import { checkRateLimit } from "@/lib/rateLimiter";
import { getClientIp } from "@/lib/server/crypto-utils";
import { prisma } from "@/lib/prisma";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import type { Role } from "@/generated/prisma";
import { getAgencyAccess } from "@/lib/server/subscription-lock";
import { SUBSCRIPTION_LOCKED_CODE, SUBSCRIPTION_LOCKED_ERROR } from "@/lib/subscription-access";

export type ApiCaller = {
  /** "api_key" = external integration, "user" = mobile app user JWT */
  kind: "api_key" | "user";
  userId?: string;
  role?: Role;
};

/**
 * Scope → RBAC resource/action used to derive scopes for user JWTs.
 * A mobile user only gets the scopes their role/permissions actually allow
 * (previously every user of every role received all six read/write scopes).
 */
const SCOPE_PERMISSIONS: Record<string, [resource: string, action: string]> = {
  "customers:read":   ["customers",  "read"],
  "customers:write":  ["customers",  "update"],
  "deliveries:read":  ["deliveries", "read"],
  "deliveries:write": ["deliveries", "update"],
  "inventory:read":   ["inventory",  "read"],
  "inventory:write":  ["inventory",  "update"],
};

async function scopesForUser(userId: string): Promise<string[]> {
  const entries = await Promise.all(
    Object.entries(SCOPE_PERMISSIONS).map(async ([scope, [resource, action]]) =>
      (await checkPermission(userId, resource, action)) ? scope : null
    )
  );
  return entries.filter((s): s is string => s !== null);
}

function clientIp(req: NextRequest): string {
  // Shared helper: trusts nginx's X-Real-IP, never a client-supplied first XFF hop.
  return getClientIp(req.headers);
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * AuditLog entry for API-key traffic (Phase 4 item 7). Every write is logged; reads are
 * logged at most once per key + endpoint per 15 minutes so polling integrations do not
 * flood the table. userId is "apikey:<id>" because a key is not a user.
 */
function auditApiKeyUse(req: NextRequest, keyId: string, agencyId: string) {
  const method = req.method.toUpperCase();
  const endpoint = req.nextUrl.pathname;
  void (async () => {
    if (!WRITE_METHODS.has(method)) {
      const first = await checkRateLimit(`api-key-audit:${keyId}:${method}:${endpoint}`, 1, 15 * 60_000);
      if (!first) return;
    }
    await writeAuditLog({
      userId: `apikey:${keyId}`,
      agencyId,
      action: AUDIT_ACTIONS.API_KEY_USED,
      entityType: "ApiKey",
      entityId: keyId,
      after: { method, endpoint },
      ipAddress: clientIp(req),
    });
  })().catch(() => {});
}

/**
 * Subscription read-only lock (docs/SUBSCRIPTION_LOCK_PLAN.md §4.3): reads keep working,
 * writes get 403 SUBSCRIPTION_LOCKED. Fresh DB state, not the cache.
 */
async function refuseIfLocked(req: NextRequest, agencyId: string): Promise<NextResponse | null> {
  if (!WRITE_METHODS.has(req.method.toUpperCase())) return null;
  const access = await getAgencyAccess(agencyId);
  if (!access?.readOnly) return null;
  return NextResponse.json(
    { error: SUBSCRIPTION_LOCKED_ERROR, code: SUBSCRIPTION_LOCKED_CODE },
    { status: 403 }
  );
}

/**
 * Shared API v1 auth middleware
 * Validates either:
 * 1. External developer API key (Bearer gak_...)
 * 2. Mobile app JWT access token (Bearer eyJ...)
 */
export async function withApiAuth(
  req: NextRequest,
  handler: (
    agencyId: string,
    scopes: string[],
    userId?: string,
    caller?: ApiCaller
  ) => Promise<NextResponse>
): Promise<NextResponse> {
  // Basic abuse protection: 120 requests / minute / IP.
  if (!await checkRateLimit(`api-v1:${clientIp(req)}`, 120, 60_000)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Missing or invalid Authorization header" }, { status: 401 });
  }

  const rawToken = auth.slice(7);

  // 1. API Gateway Key check
  if (rawToken.startsWith("gak_")) {
    const result = await validateApiKey(rawToken);
    if (!result.valid || !result.agencyId) {
      return NextResponse.json({ error: "Invalid or expired API key" }, { status: 401 });
    }
    // Per-key budget, independent of IP (a key used from many IPs is still capped).
    if (!await checkRateLimit(`api-key:${result.keyId}`, 600, 60_000)) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }
    auditApiKeyUse(req, result.keyId!, result.agencyId);
    const locked = await refuseIfLocked(req, result.agencyId);
    if (locked) return locked;
    return handler(result.agencyId, result.scopes ?? [], undefined, { kind: "api_key" });
  }

  // 2. User JWT Access Token check (for mobile app requests)
  const payload = await verifyAccessToken(rawToken);
  if (payload && payload.agencyId) {
    // Re-check that the user is still active and still belongs to this agency
    const user = await prisma.user.findFirst({
      where: { id: payload.sub, agencyId: payload.agencyId, isActive: true },
      select: { id: true, role: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Invalid or expired authorization token" }, { status: 401 });
    }
    const locked = await refuseIfLocked(req, payload.agencyId);
    if (locked) return locked;
    const scopes = await scopesForUser(user.id);
    return handler(payload.agencyId, scopes, user.id, { kind: "user", userId: user.id, role: user.role });
  }

  return NextResponse.json({ error: "Invalid or expired authorization token" }, { status: 401 });
}

export function requireScope(scopes: string[], required: string): boolean {
  return scopes.includes(required);
}
