import { hashRefreshToken, verifyRefreshTokenHash } from "@/lib/server/secret-hash";
import { SignJWT, jwtVerify, importPKCS8, importSPKI } from "jose";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { type Role } from "@/generated/prisma";

// ─── Startup Key Validation ────────────────────────────────────────────────────

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

// Load RSA keys from Base64-encoded PEM env vars
async function loadKeys() {
  const privateKeyPem = Buffer.from(requireEnv("JWT_PRIVATE_KEY_BASE64"), "base64").toString("utf8");
  const publicKeyPem  = Buffer.from(requireEnv("JWT_PUBLIC_KEY_BASE64"),  "base64").toString("utf8");
  const [privateKey, publicKey] = await Promise.all([
    importPKCS8(privateKeyPem, "RS256"),
    importSPKI(publicKeyPem,   "RS256"),
  ]);
  return { privateKey, publicKey };
}

// Cached key pair — loaded once per process
let _keys: Awaited<ReturnType<typeof loadKeys>> | null = null;
async function getKeys() {
  if (!_keys) _keys = await loadKeys();
  return _keys;
}

// ─── Token Payloads ───────────────────────────────────────────────────────────

export interface AccessTokenPayload {
  sub: string;          // userId
  email: string;
  name: string;
  role: Role;
  customRole: string | null;
  customRoleId: string | null;
  agencyId: string | null;
  agencySlug: string | null;
  type: "access";
  jti: string;          // unique token ID (for blacklisting)
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string;          // userId
  type: "refresh";
  jti: string;          // unique token ID (stored in DB)
}

// Backward-compatible alias — used across all server actions via getSession()
export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: Role;
  customRole?: string | null;
  customRoleId?: string | null;
  agencyId?: string | null;
  agencySlug?: string | null;
  exp?: number;
  iat?: number;   // issued-at (used to roll at half-life, whatever the configured expiry)
  jti?: string;   // access-token id (logout blacklists it)
}

// ─── Token Creation ───────────────────────────────────────────────────────────

const ACCESS_EXPIRY  = process.env.JWT_ACCESS_TOKEN_EXPIRY  ?? "6h"; // 6-hour rolling session window
const REFRESH_EXPIRY = process.env.JWT_REFRESH_TOKEN_EXPIRY ?? "7d";
const KEY_ID         = process.env.JWT_KEY_ID ?? "v1";
const ISSUER         = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

export async function createTokenPair(user: {
  id: string;
  email: string;
  name: string;
  role: Role;
  customRole: string | null;
  customRoleId: string | null;
  agencyId: string | null;
  agencySlug: string | null;
}) {
  const { privateKey } = await getKeys();
  const accessJti  = randomUUID();
  const refreshJti = randomUUID();

  const accessToken = await new SignJWT({
    email:      user.email,
    name:       user.name,
    role:       user.role,
    customRole: user.customRole,
    customRoleId: user.customRoleId,
    agencyId:   user.agencyId,
    agencySlug: user.agencySlug,
    type:       "access" as const,
    jti:        accessJti,
  })
    .setProtectedHeader({ alg: "RS256", kid: KEY_ID })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(ACCESS_EXPIRY)
    .setIssuer(ISSUER)
    .setAudience("gasagency-app")
    .sign(privateKey);

  const rawRefreshToken = await new SignJWT({
    type: "refresh" as const,
    jti:  refreshJti,
  })
    .setProtectedHeader({ alg: "RS256", kid: KEY_ID })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(REFRESH_EXPIRY)
    .setIssuer(ISSUER)
    .setAudience("gasagency-refresh")
    .sign(privateKey);

  return { accessToken, rawRefreshToken, accessJti, refreshJti };
}

// ─── Token Verification ───────────────────────────────────────────────────────

/**
 * Verifies an access token AND re-validates it against the database:
 *  - not blacklisted (logout)
 *  - user exists and is active
 *  - token issued after the last password change
 *  - role / customRole / agency are taken from the DB, not from the token,
 *    so a demotion, role change or agency move takes effect immediately
 *  - the user's agency is ACTIVE (suspended agencies are locked out server-side)
 *
 * Cached per request (React cache) because getSession() runs many times per render.
 */
export const verifyAccessToken = cache(verifyAccessTokenUncached);

async function verifyAccessTokenUncached(token: string): Promise<AccessTokenPayload | null> {
  try {
    const { publicKey } = await getKeys();
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ["RS256"],
      issuer:     ISSUER,
      audience:   "gasagency-app",
    });

    const data = payload as unknown as AccessTokenPayload;
    if (data.type !== "access") return null;

    // Check blacklist (for tokens invalidated by logout) and the user's current
    // state in one round-trip.
    const [blacklisted, user] = await Promise.all([
      prisma.tokenBlacklist.findUnique({
        where: { jti: data.jti },
        select: { jti: true },
      }),
      prisma.user.findUnique({
        where: { id: data.sub },
        select: {
          isActive: true,
          passwordChangedAt: true,
          tokensValidAfter: true,
          role: true,
          customRole: true,
          customRoleId: true,
          agencyId: true,
          agency: { select: { status: true, slug: true } },
        },
      }),
    ]);
    if (blacklisted) return null;

    // Deactivated / deleted users lose access immediately, not when the 6h token expires.
    if (!user || !user.isActive) return null;

    // User moved to another agency since the token was issued → token is stale.
    if ((data.agencyId ?? null) !== (user.agencyId ?? null)) return null;

    // Suspended / inactive agency → no server access for its users.
    if (user.role !== "SYSTEM_ADMIN" && user.agency && user.agency.status !== "ACTIVE") return null;

    // Tokens issued before the last password change are no longer valid
    // (1s tolerance because `iat` has second precision).
    // Same for any other credential change (PIN, admin reset) — see revokeAllSessions().
    for (const cutoff of [user.passwordChangedAt, user.tokensValidAfter]) {
      if (cutoff && typeof data.iat === "number" && data.iat * 1000 + 1000 < cutoff.getTime()) {
        return null;
      }
    }

    // Authoritative, fresh values from the DB override the token's claims.
    return {
      ...data,
      role: user.role,
      customRole: user.customRole,
      customRoleId: user.customRoleId,
      agencyId: user.agencyId,
      agencySlug: user.agency?.slug ?? data.agencySlug ?? null,
    };
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenPayload | null> {
  try {
    const { publicKey } = await getKeys();
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ["RS256"],
      issuer:     ISSUER,
      audience:   "gasagency-refresh",
    });
    const data = payload as unknown as RefreshTokenPayload;
    if (data.type !== "refresh") return null;
    return data;
  } catch {
    return null;
  }
}

// ─── Cookie Management ────────────────────────────────────────────────────────

const IS_PROD = process.env.NODE_ENV === "production";

export async function setAuthCookies(accessToken: string, refreshToken: string, email?: string | null) {
  const cookieStore = await cookies();

  cookieStore.set("at", accessToken, {
    httpOnly: true,
    secure:   IS_PROD,
    sameSite: "lax",
    maxAge:   6 * 60 * 60,   // 6 hours — sliding window renewed on every active request
    path:     "/",
    // No `domain` — same-origin cookie (single-domain SaaS, no subdomains)
  });

  cookieStore.set("rt", refreshToken, {
    httpOnly: true,
    secure:   IS_PROD,
    sameSite: "lax",
    maxAge:   7 * 24 * 60 * 60, // 7 days
    path:     "/",
    // No `domain` — same-origin cookie
  });

  if (email) {
    cookieStore.set("last_active_email", email, {
      httpOnly: true, // V44: never expose email cookie to client JS
      secure:   IS_PROD,
      sameSite: "lax",
      maxAge:   6 * 60 * 60,   // 6 hours
      path:     "/",
    });
  }
}

export async function clearAuthCookies() {
  const cookieStore = await cookies();
  cookieStore.set("at", "", { path: "/", maxAge: 0 });
  cookieStore.set("rt", "", { path: "/", maxAge: 0 });
  cookieStore.set("last_active_email", "", { path: "/", maxAge: 0 });
}

/**
 * Rolls the session forward for the next 6 hours.
 * Re-issues a fresh token pair with exp = now + 6h, stores refresh token, and updates cookies.
 */
/**
 * M1: how long after a refresh token is rotated a second presentation of it is still
 * treated as a benign concurrent request rather than token replay.
 */
export const REFRESH_ROTATION_GRACE_MS = 30_000;

export function isWithinRotationGrace(revokedAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - revokedAt.getTime() <= REFRESH_ROTATION_GRACE_MS;
}

/**
 * M2: roll the session only once the access token is past half of ITS OWN lifetime
 * (exp − iat), so the rule holds for any JWT_ACCESS_TOKEN_EXPIRY (15m in production,
 * 6h by default). Rolling on every request costs a bcrypt hash + DB writes and makes
 * concurrent-rotation races far more likely.
 */
export function shouldRollSession(
  token: { iat?: number; exp?: number } | null | undefined,
  nowSecs: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!token || typeof token.exp !== "number" || typeof token.iat !== "number") return true;
  const lifetime = token.exp - token.iat;
  if (lifetime <= 0) return true;
  return nowSecs >= token.iat + lifetime / 2;
}

export async function rollSessionForNext6Hours(
  userId: string,
  opts?: { currentRefreshToken?: string; ipAddress?: string; userAgent?: string; newFamily?: boolean }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      customRole: true,
      customRoleId: true,
      agencyId: true,
      isActive: true,
      agency: { select: { slug: true, status: true } },
    },
  });

  if (!user || !user.isActive) return null;
  if (user.role !== "SYSTEM_ADMIN" && user.agency && user.agency.status !== "ACTIVE") return null;

  let familyId: string | undefined;
  if (!opts?.newFamily) {
    const cookieStore = await cookies();
    const rawOldRt = opts?.currentRefreshToken ?? cookieStore.get("rt")?.value;
    if (rawOldRt) {
      const oldRt = await verifyRefreshToken(rawOldRt);
      if (oldRt?.jti && oldRt.sub === user.id) {
        const existingRt = await prisma.refreshToken.findUnique({
          where: { jti: oldRt.jti },
          select: { familyId: true },
        });
        familyId = existingRt?.familyId;
        const claimed = await prisma.refreshToken.updateMany({
          where: { jti: oldRt.jti, userId: user.id, isRevoked: false },
          data: { isRevoked: true, revokedAt: new Date(), lastUsedAt: new Date() },
        });
        // M1: a concurrent request (second tab, parallel /api/session) already rolled this
        // token and is setting the new cookies. Issuing another pair here would leave an
        // orphaned, still-valid refresh token, so let that request win.
        if (claimed.count === 0) return null;
      }
    }
  }

  const { accessToken, rawRefreshToken, refreshJti } = await createTokenPair({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    customRole: user.customRole,
    customRoleId: user.customRoleId,
    agencyId: user.agencyId,
    agencySlug: user.agency?.slug ?? null,
  });

  await storeRefreshToken({
    jti: refreshJti,
    familyId,
    userId: user.id,
    rawToken: rawRefreshToken,
    ipAddress: opts?.ipAddress ?? "auto-rolling-session",
    userAgent: opts?.userAgent ?? "sliding-window-refresh",
  });

  await setAuthCookies(accessToken, rawRefreshToken, user.email);

  return {
    accessToken,
    rawRefreshToken,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    dashboardUrl: getRoleDashboard(user.role),
  };
}

// ─── Session Helpers (backward-compatible with existing actions) ──────────────

/** Get current session from access token cookie — used by all server actions */
export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("at")?.value;
  if (!token) return null;

  const payload = await verifyAccessToken(token);
  if (!payload) return null;

  // Map to backward-compatible SessionPayload
  return {
    userId:     payload.sub,
    email:      payload.email,
    name:       payload.name,
    role:       payload.role,
    customRole: payload.customRole,
    customRoleId: payload.customRoleId,
    agencyId:   payload.agencyId,
    agencySlug: payload.agencySlug,
    exp:        payload.exp,
    iat:        payload.iat,
    jti:        payload.jti,
  };
}

/** Verify a raw token string — used by middleware */
export async function verifySession(token: string): Promise<SessionPayload | null> {
  const payload = await verifyAccessToken(token);
  if (!payload) return null;
  return {
    userId:     payload.sub,
    email:      payload.email,
    name:       payload.name,
    role:       payload.role,
    customRole: payload.customRole,
    customRoleId: payload.customRoleId,
    agencyId:   payload.agencyId,
    agencySlug: payload.agencySlug,
    exp:        payload.exp,
  };
}

// ─── Refresh Token DB Operations ──────────────────────────────────────────────

export async function storeRefreshToken(params: {
  jti: string; familyId?: string; userId: string; rawToken: string; ipAddress: string; userAgent: string;
}) {
  const tokenHash = hashRefreshToken(params.rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const now = new Date();
  await prisma.refreshToken.create({
    data: {
      jti: params.jti,
      familyId: params.familyId ?? params.jti,
      userId: params.userId,
      tokenHash,
      expiresAt,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      lastUsedAt: now,
    },
  });
}

async function handleRefreshTokenReuse(params: {
  userId: string;
  familyId: string;
  jti: string;
}) {
  const now = new Date();
  // Revoke every active token in the compromised family
  await prisma.refreshToken.updateMany({
    where: { familyId: params.familyId, isRevoked: false },
    data: { isRevoked: true, revokedAt: now },
  });

  const actor = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, name: true, agencyId: true },
  });

  await writeAuditLog({
    userId: params.userId,
    agencyId: actor?.agencyId ?? null,
    action: AUDIT_ACTIONS.TOKEN_REUSE,
    entityType: "RefreshToken",
    entityId: params.jti,
    after: { familyId: params.familyId },
  });

  // Alert the affected user + agency admins
  try {
    if (actor?.agencyId) {
      const admins = await prisma.user.findMany({
        where: { agencyId: actor.agencyId, role: "ADMIN", isActive: true },
        select: { id: true },
      });
      const recipientIds = new Set<string>([actor.id, ...admins.map((a) => a.id)]);
      await prisma.notification.createMany({
        data: [...recipientIds].map((uid) => ({
          agencyId: actor.agencyId!,
          userId: uid,
          type: "SECURITY_ALERT",
          title: "Suspicious Session Reuse Detected",
          body: uid === actor.id
            ? "A previously used session token was replayed on your account. We terminated that session family; review Active Sessions and change your password if needed."
            : `A previously used session token was replayed on ${actor.name}'s account. The session family has been revoked.`,
          link: uid === actor.id ? "/profile" : "/admin/security",
        })),
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function validateAndRotateRefreshToken(params: {
  jti: string; userId: string; rawToken: string;
}): Promise<{
  valid: boolean;
  userId?: string;
  familyId?: string;
  reuseDetected?: boolean;
  /** M1: lost a race with a concurrent rotation of the same token (not an attack). */
  concurrentRotation?: boolean;
}> {
  const now = new Date();
  const record = await prisma.refreshToken.findUnique({
    where: { jti: params.jti },
    select: {
      jti: true, familyId: true, userId: true, tokenHash: true,
      isRevoked: true, revokedAt: true, expiresAt: true,
    },
  });
  if (!record || record.userId !== params.userId) {
    return { valid: false };
  }
  const match = await verifyRefreshTokenHash(params.rawToken, record.tokenHash);
  if (!match) return { valid: false };

  // M1: parallel requests (prefetches, two tabs, /api/session rolling while a refresh is in
  // flight) present the same token within moments of each other. Only the first one wins;
  // the others are a benign race, NOT replay — don't revoke the family or alert admins.
  if (record.isRevoked && record.revokedAt && isWithinRotationGrace(record.revokedAt, now)) {
    return { valid: false, userId: record.userId, concurrentRotation: true };
  }

  // Reuse of an already-revoked refresh token → revoke entire family + alert (Phase 6 item 1 / V29)
  if (record.isRevoked) {
    await handleRefreshTokenReuse({
      userId: record.userId,
      familyId: record.familyId,
      jti: record.jti,
    });
    return { valid: false, reuseDetected: true };
  }

  if (record.expiresAt < now) {
    return { valid: false };
  }

  // Atomic single-use redemption: concurrent requests cannot redeem the same token twice (V29).
  const claimed = await prisma.refreshToken.updateMany({
    where: {
      jti: params.jti,
      userId: params.userId,
      isRevoked: false,
      expiresAt: { gt: now },
    },
    data: { isRevoked: true, revokedAt: now, lastUsedAt: now },
  });
  if (claimed.count !== 1) {
    // Between our read and our claim another request redeemed it: by definition a
    // concurrent rotation of a token that was valid a moment ago (M1).
    return { valid: false, userId: record.userId, concurrentRotation: true };
  }
  return { valid: true, userId: record.userId, familyId: record.familyId };
}

/**
 * Sign the user out everywhere, immediately: refresh tokens are revoked AND access tokens
 * issued before now are rejected by verifyAccessToken (via User.tokensValidAfter), instead
 * of staying valid until they expire. Use after a credential change; to keep the caller's
 * own device signed in, follow with rollSessionForNext6Hours().
 */
export async function revokeAllSessions(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { tokensValidAfter: new Date() } });
  await revokeAllUserTokens(userId);
}

export async function revokeAllUserTokens(userId: string) {
  await prisma.refreshToken.updateMany({
    where: { userId, isRevoked: false },
    data:  { isRevoked: true, revokedAt: new Date() },
  });
}

export async function blacklistAccessToken(jti: string, expiresAt: Date) {
  await prisma.tokenBlacklist.create({ data: { jti, expiresAt } });
}

// ─── Role Routing ─────────────────────────────────────────────────────────────

export function getRoleDashboard(role: Role): string {
  const routes: Record<Role, string> = {
    SYSTEM_ADMIN:  "/system-admin",
    ADMIN:         "/admin",
    MANAGER:       "/manager",
    GODOWN_KEEPER: "/godown-keeper",
    CASHIER:       "/cashier",
    STAFF:         "/staff",
    DELIVERY_BOY:  "/delivery-boy",
  };
  return routes[role];
}
