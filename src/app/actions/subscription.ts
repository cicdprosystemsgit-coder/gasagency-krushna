"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { PLANS } from "@/lib/plans";
import { authorize } from "@/lib/server/guard";
import { writeAuditLog, AUDIT_ACTIONS } from "@/lib/audit";
import { getClientIp } from "@/lib/server/crypto-utils";
import { id as idSchema } from "@/lib/validation/common";
import { AGENCY_ACCESS_SELECT, invalidateAgencyAccessCache } from "@/lib/server/subscription-lock";
import {
  MAX_GRACE_DAYS,
  computeAgencyAccess,
  computeRenewalPeriod,
  extendFrom,
  type AgencyAccess,
} from "@/lib/subscription-access";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** SYSTEM_ADMIN only; role is read fresh from the DB, not from the up-to-6h-old token. */
async function requireSystemAdmin() {
  const auth = await authorize({ roles: ["SYSTEM_ADMIN"], allowSystemAdmin: true });
  return auth.ok ? auth.ctx : null;
}

/** Superadmin changes to an agency's access are logged against the agency (entityId). */
async function auditAccess(actorId: string, action: string, agencyId: string, after: object, before?: object) {
  const ip = getClientIp(await headers());
  await writeAuditLog({
    userId: actorId,
    agencyId: null,
    action,
    entityType: "AgencyAccess",
    entityId: agencyId,
    before,
    after,
    ipAddress: ip,
  }).catch(() => {});
}

function afterAccessChange(agencyId: string) {
  invalidateAgencyAccessCache(agencyId);
  revalidatePath("/system-admin/subscriptions");
  revalidatePath("/system-admin/agencies");
  revalidatePath(`/system-admin/agencies/${agencyId}`);
}

async function loadAccess(agencyId: string): Promise<AgencyAccess | null> {
  const row = await prisma.agency.findUnique({ where: { id: agencyId }, select: AGENCY_ACCESS_SELECT });
  return row ? computeAgencyAccess(row) : null;
}

const PLAN_KEYS = ["basic", "professional", "enterprise"] as const;
const CYCLES = ["monthly", "yearly"] as const;

// ── Get current subscription ─────────────────────────────────────────────────
export async function getCurrentSubscription() {
  const session = await getSession();
  if (!session || !session.agencyId) return { subscription: null, agency: null };

  const [agency, subscription] = await Promise.all([
    prisma.agency.findUnique({
      where: { id: session.agencyId },
      select: {
        id: true,
        name: true,
        subscriptionPlan: true,
        trialEndsAt: true,
        maxUsers: true,
      },
    }),
    prisma.agencySubscription.findUnique({
      where: { agencyId: session.agencyId },
    }),
  ]);

  return { agency, subscription };
}

// ── System admin: Get all subscriptions ──────────────────────────────────────
export async function getAllSubscriptions() {
  const session = await getSession();
  if (!session || session.role !== "SYSTEM_ADMIN") return { subscriptions: [] };

  const subscriptions = await prisma.agencySubscription.findMany({
    include: {
      agency: { select: { name: true, email: true, ownerName: true, phone: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return { subscriptions };
}

// ── System admin: Assign plan to agency ──────────────────────────────────────
export async function assignPlan(
  agencyId: string,
  plan: "basic" | "professional" | "enterprise",
  billingCycle: "monthly" | "yearly",
  paymentRef?: string
) {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" };
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };
  if (!PLAN_KEYS.includes(plan) || !CYCLES.includes(billingCycle)) return { error: "Invalid plan" };

  const planDef = PLANS[plan];
  const amount = billingCycle === "yearly" ? planDef.price.yearly : planDef.price.monthly;

  const current = await prisma.agencySubscription.findUnique({
    where: { agencyId },
    select: { isActive: true, endDate: true },
  });
  // Stacks on the remaining paid days (renewing early no longer loses them).
  const { endDate } = computeRenewalPeriod(current, billingCycle);
  const ref = typeof paymentRef === "string" ? paymentRef.slice(0, 120) : null;

  const [subscription] = await prisma.$transaction([
    prisma.agencySubscription.upsert({
      where: { agencyId },
      update: {
        plan, billingCycle, startDate: new Date(), endDate,
        isActive: true, amount, paymentRef: ref, updatedAt: new Date(),
      },
      create: {
        agencyId, plan, billingCycle, startDate: new Date(), endDate,
        isActive: true, amount, paymentRef: ref,
      },
    }),
    prisma.agency.update({
      where: { id: agencyId },
      data: {
        subscriptionPlan: plan,
        maxUsers: planDef.maxUsers === -1 ? 9999 : planDef.maxUsers,
        trialEndsAt: null, // clear trial on plan assignment
      },
    }),
  ]);

  await auditAccess(actor.userId, AUDIT_ACTIONS.SUBSCRIPTION_PLAN, agencyId, {
    plan, billingCycle, endDate: endDate.toISOString(), amount,
  });
  afterAccessChange(agencyId);
  return { subscription };
}

// ── Start 14-day trial ────────────────────────────────────────────────────────
export async function startTrial(agencyId: string) {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" };
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };

  const trialEnd = new Date();
  trialEnd.setDate(trialEnd.getDate() + 14);

  await prisma.agency.update({
    where: { id: agencyId },
    data: { trialEndsAt: trialEnd, subscriptionPlan: "professional" },
  });

  await auditAccess(actor.userId, AUDIT_ACTIONS.SUBSCRIPTION_PLAN, agencyId, {
    trial: true, trialEndsAt: trialEnd.toISOString(),
  });
  afterAccessChange(agencyId);
  return { success: true, trialEndsAt: trialEnd };
}

// ── Check if agency subscription is active ───────────────────────────────────
export async function checkSubscriptionStatus(agencyId: string) {
  // Only the agency itself (or SYSTEM_ADMIN) may read its subscription status.
  const session = await getSession();
  if (!session || (session.role !== "SYSTEM_ADMIN" && session.agencyId !== agencyId)) {
    return { active: false, reason: "Unauthorized" };
  }
  const [agency, subscription] = await Promise.all([
    prisma.agency.findUnique({
      where: { id: agencyId },
      select: { trialEndsAt: true, subscriptionPlan: true },
    }),
    prisma.agencySubscription.findUnique({
      where: { agencyId },
      select: { isActive: true, endDate: true, plan: true },
    }),
  ]);

  if (!agency) return { active: false, reason: "Agency not found" };

  // On active paid subscription
  if (subscription?.isActive && subscription.endDate > new Date()) {
    return { active: true, plan: subscription.plan, type: "paid" };
  }

  // On trial
  if (agency.trialEndsAt && agency.trialEndsAt > new Date()) {
    const daysLeft = Math.ceil(
      (agency.trialEndsAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    return { active: true, plan: agency.subscriptionPlan, type: "trial", trialDaysLeft: daysLeft };
  }

  return { active: false, plan: "basic", type: "expired" };
}

// ── Get billing statistics for system admin ───────────────────────────────────
export async function getBillingStats() {
  const session = await getSession();
  if (!session || session.role !== "SYSTEM_ADMIN") return { data: null };

  const [total, active, trial, subscriptions] = await Promise.all([
    prisma.agency.count(),
    prisma.agencySubscription.count({ where: { isActive: true, endDate: { gte: new Date() } } }),
    prisma.agency.count({ where: { trialEndsAt: { gte: new Date() } } }),
    prisma.agencySubscription.findMany({
      where: { isActive: true, endDate: { gte: new Date() } },
      select: { plan: true, amount: true, billingCycle: true },
    }),
  ]);

  const mrr = subscriptions.reduce((sum, s) => {
    return sum + (s.billingCycle === "yearly" ? s.amount / 12 : s.amount);
  }, 0);

  const byPlan = subscriptions.reduce((acc, s) => {
    acc[s.plan] = (acc[s.plan] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return {
    data: {
      totalAgencies: total,
      paidSubscriptions: active,
      onTrial: trial,
      freePlan: total - active - trial,
      mrr: Math.round(mrr),
      arr: Math.round(mrr * 12),
      byPlan,
    },
  };
}

// ═══ Read-only lock control (docs/SUBSCRIPTION_LOCK_PLAN.md §6) ═══════════════

export type AgencyAccessRow = {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  status: string;
  subscriptionPlan: string;
  trialEndsAt: string | null;
  gracePeriodDays: number;
  lockMessage: string | null;
  lockChangedAt: string | null;
  subscription: { plan: string; endDate: string; isActive: boolean; billingCycle: string; amount: number } | null;
  access: AgencyAccess;
};

/** Every agency with its computed access state, plus counts for the summary cards. */
export async function getSubscriptionOverview() {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" as const };

  const agencies = await prisma.agency.findMany({
    select: {
      id: true, name: true, ownerName: true, email: true, phone: true, status: true,
      lockChangedAt: true,
      ...AGENCY_ACCESS_SELECT,
      subscription: { select: { plan: true, endDate: true, isActive: true, billingCycle: true, amount: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const rows: AgencyAccessRow[] = agencies.map((a) => ({
    id: a.id,
    name: a.name,
    ownerName: a.ownerName,
    email: a.email,
    phone: a.phone,
    status: a.status,
    subscriptionPlan: a.subscriptionPlan,
    trialEndsAt: a.trialEndsAt?.toISOString() ?? null,
    gracePeriodDays: a.gracePeriodDays,
    lockMessage: a.lockMessage,
    lockChangedAt: a.lockChangedAt?.toISOString() ?? null,
    subscription: a.subscription
      ? { ...a.subscription, endDate: a.subscription.endDate.toISOString() }
      : null,
    access: computeAgencyAccess(a),
  }));

  const count = (f: (r: AgencyAccessRow) => boolean) => rows.filter(f).length;
  const paying = rows.filter((r) => r.subscription?.isActive && new Date(r.subscription.endDate) > new Date());
  const mrr = paying.reduce(
    (s, r) => s + (r.subscription!.billingCycle === "yearly" ? r.subscription!.amount / 12 : r.subscription!.amount),
    0
  );

  return {
    agencies: rows,
    stats: {
      total: rows.length,
      paid: paying.length,
      trial: count((r) => r.access.reason === "TRIAL"),
      expiring: count((r) => r.access.state === "EXPIRING_SOON"),
      grace: count((r) => r.access.state === "GRACE"),
      locked: count((r) => r.access.state === "LOCKED"),
      unmanaged: count((r) => r.access.reason === "UNMANAGED"),
      mrr: Math.round(mrr),
      arr: Math.round(mrr * 12),
    },
  };
}

/** Lock-related audit history for one agency, newest first. */
export async function getAgencyAccessHistory(agencyId: string) {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" as const };
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" as const };

  const logs = await prisma.auditLog.findMany({
    where: { entityType: "AgencyAccess", entityId: agencyId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, action: true, userId: true, details: true, createdAt: true },
  });
  const actorIds = [...new Set(logs.map((l) => l.userId))];
  const actors = await prisma.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(actors.map((u) => [u.id, u.name]));

  return {
    history: logs.map((l) => ({
      id: l.id,
      action: l.action,
      by: nameOf.get(l.userId) ?? "System",
      details: l.details,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

const lockModeSchema = z.object({
  mode: z.enum(["AUTO", "FORCE_LOCK", "FORCE_UNLOCK"]),
  /** FORCE_UNLOCK only: unlock for this many days; null/undefined = until further notice. */
  unlockDays: z.number().int().min(1).max(365).nullish(),
  /** Optional message shown to the agency; undefined keeps the current one, null/"" clears it. */
  message: z.string().trim().max(500).nullish(),
});

/** Lock now, unlock (for N days or indefinitely) or return to automatic. */
export async function setAgencyLockMode(agencyId: string, input: z.input<typeof lockModeSchema>) {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" };
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };
  const parsed = lockModeSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const { mode, unlockDays, message } = parsed.data;

  const before = await loadAccess(agencyId);
  if (!before) return { error: "Agency not found" };

  const until = mode === "FORCE_UNLOCK" && unlockDays ? extendFrom(null, unlockDays) : null;

  await prisma.agency.update({
    where: { id: agencyId },
    data: {
      lockMode: mode,
      lockOverrideUntil: until,
      lockChangedAt: new Date(),
      lockChangedById: actor.userId,
      ...(message !== undefined ? { lockMessage: message || null } : {}),
    },
  });

  const action =
    mode === "FORCE_LOCK" ? AUDIT_ACTIONS.SUBSCRIPTION_LOCK
    : mode === "FORCE_UNLOCK" ? AUDIT_ACTIONS.SUBSCRIPTION_UNLOCK
    : AUDIT_ACTIONS.SUBSCRIPTION_LOCK_AUTO;
  await auditAccess(
    actor.userId,
    action,
    agencyId,
    { mode, until: until?.toISOString() ?? null, message: message ?? undefined },
    { state: before.state, reason: before.reason, lockMode: before.lockMode }
  );

  afterAccessChange(agencyId);
  return { success: true, access: await loadAccess(agencyId) };
}

/**
 * Gives the agency N more days: moves the paid end date (re-activating a lapsed plan), or the
 * trial end when there is no paid plan. Counts from the later of today and the current end.
 */
export async function extendAgencyAccess(agencyId: string, days: number) {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" };
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };
  const n = Math.floor(Number(days));
  if (!Number.isFinite(n) || n < 1 || n > 365) return { error: "Days must be between 1 and 365" };

  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { trialEndsAt: true, subscription: { select: { isActive: true, endDate: true } } },
  });
  if (!agency) return { error: "Agency not found" };

  let target: "subscription" | "trial";
  let newEnd: Date;
  if (agency.subscription) {
    target = "subscription";
    newEnd = extendFrom(agency.subscription.isActive ? agency.subscription.endDate : null, n);
    await prisma.agencySubscription.update({
      where: { agencyId },
      data: { endDate: newEnd, isActive: true },
    });
  } else {
    target = "trial";
    newEnd = extendFrom(agency.trialEndsAt, n);
    await prisma.agency.update({ where: { id: agencyId }, data: { trialEndsAt: newEnd } });
  }

  await auditAccess(actor.userId, AUDIT_ACTIONS.SUBSCRIPTION_EXTEND, agencyId, {
    days: n, target, newEnd: newEnd.toISOString(),
  });
  afterAccessChange(agencyId);
  return { success: true, newEnd: newEnd.toISOString(), access: await loadAccess(agencyId) };
}

const lockSettingsSchema = z.object({
  gracePeriodDays: z.number().int().min(0).max(MAX_GRACE_DAYS),
  lockMessage: z.string().trim().max(500).nullable(),
});

/** Grace period and the custom message shown in the agency's banner. */
export async function updateAgencyLockSettings(agencyId: string, input: z.input<typeof lockSettingsSchema>) {
  const actor = await requireSystemAdmin();
  if (!actor) return { error: "Unauthorized" };
  if (!idSchema.safeParse(agencyId).success) return { error: "Invalid agency" };
  const parsed = lockSettingsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };

  await prisma.agency.update({
    where: { id: agencyId },
    data: {
      gracePeriodDays: parsed.data.gracePeriodDays,
      lockMessage: parsed.data.lockMessage || null,
    },
  });

  await auditAccess(actor.userId, AUDIT_ACTIONS.SUBSCRIPTION_SETTINGS, agencyId, parsed.data);
  afterAccessChange(agencyId);
  return { success: true, access: await loadAccess(agencyId) };
}
