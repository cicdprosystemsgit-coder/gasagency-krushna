/**
 * Subscription access state — single source of truth (docs/SUBSCRIPTION_LOCK_PLAN.md).
 *
 * Pure, dependency-free: imported by the server guard, the Prisma backstop, API routes,
 * the dashboard banner and the superadmin panel, so every layer computes the same state.
 */

export type AgencyAccessState = "ACTIVE" | "EXPIRING_SOON" | "GRACE" | "LOCKED";

export type AgencyAccessReason =
  | "PAID"          // active paid subscription
  | "TRIAL"         // active free trial
  | "UNMANAGED"     // no subscription and no trial recorded (legacy agency) — never locked automatically
  | "OVERRIDE"      // superadmin FORCE_UNLOCK
  | "MANUAL_LOCK"   // superadmin FORCE_LOCK
  | "EXPIRED"       // paid plan ended
  | "TRIAL_EXPIRED"; // trial ended, never paid

export type LockMode = "AUTO" | "FORCE_LOCK" | "FORCE_UNLOCK";

/** Warn this many days before expiry. */
export const EXPIRING_SOON_DAYS = 7;
export const DEFAULT_GRACE_DAYS = 3;
export const MAX_GRACE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Error text returned by every refused write. Clients may match on SUBSCRIPTION_LOCKED_CODE. */
export const SUBSCRIPTION_LOCKED_CODE = "SUBSCRIPTION_LOCKED";
export const SUBSCRIPTION_LOCKED_ERROR =
  "Your agency's subscription has expired, so the account is in read-only mode. " +
  "You can view and export data, but changes are disabled until the plan is renewed.";

export interface AgencyAccessInput {
  lockMode: LockMode;
  lockOverrideUntil: Date | string | null;
  lockMessage: string | null;
  gracePeriodDays: number;
  trialEndsAt: Date | string | null;
  subscriptionPlan?: string | null;
  subscription: {
    isActive: boolean;
    endDate: Date | string;
    plan: string;
  } | null;
}

export interface AgencyAccess {
  state: AgencyAccessState;
  reason: AgencyAccessReason;
  /** True only in LOCKED: writes are refused. */
  readOnly: boolean;
  /** When the plan / trial ends (ISO). Null when not tracked. */
  expiresAt: string | null;
  /** When read-only mode starts / started (ISO). Null when not tracked or manual. */
  lockAt: string | null;
  /** Whole days until expiresAt (negative once expired). */
  daysLeft: number | null;
  /** Whole days until lockAt (GRACE only). */
  graceDaysLeft: number | null;
  /** End of a temporary superadmin unlock (ISO). */
  overrideUntil: string | null;
  /** Superadmin's custom message for the agency. */
  message: string | null;
  plan: string | null;
  lockMode: LockMode;
}

function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / DAY_MS);
}

export function clampGraceDays(n: unknown): number {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_GRACE_DAYS;
  return Math.min(MAX_GRACE_DAYS, Math.max(0, v));
}

/**
 * The expiry date of an agency's access: the later of an active paid plan's end date and the
 * trial end date. Null when neither is recorded.
 */
export function getAccessExpiry(input: Pick<AgencyAccessInput, "subscription" | "trialEndsAt">): {
  expiresAt: Date | null;
  source: "PAID" | "TRIAL" | null;
} {
  const paidEnd = input.subscription?.isActive ? toDate(input.subscription.endDate) : null;
  const trialEnd = toDate(input.trialEndsAt);
  if (paidEnd && (!trialEnd || paidEnd >= trialEnd)) return { expiresAt: paidEnd, source: "PAID" };
  if (trialEnd) return { expiresAt: trialEnd, source: "TRIAL" };
  // An inactive subscription row still tells us the plan ended.
  const lapsed = input.subscription ? toDate(input.subscription.endDate) : null;
  if (lapsed) return { expiresAt: lapsed, source: "PAID" };
  return { expiresAt: null, source: null };
}

export function computeAgencyAccess(input: AgencyAccessInput, now: Date = new Date()): AgencyAccess {
  const { expiresAt, source } = getAccessExpiry(input);
  const graceDays = clampGraceDays(input.gracePeriodDays);
  const lockAtDate = expiresAt ? new Date(expiresAt.getTime() + graceDays * DAY_MS) : null;
  const overrideUntil = toDate(input.lockOverrideUntil);
  const plan = input.subscription?.plan ?? input.subscriptionPlan ?? null;

  const base = {
    expiresAt: expiresAt?.toISOString() ?? null,
    lockAt: lockAtDate?.toISOString() ?? null,
    daysLeft: expiresAt ? daysBetween(now, expiresAt) : null,
    graceDaysLeft: null as number | null,
    overrideUntil: overrideUntil?.toISOString() ?? null,
    message: input.lockMessage?.trim() || null,
    plan,
    lockMode: input.lockMode,
  };

  if (input.lockMode === "FORCE_LOCK") {
    return { ...base, lockAt: null, state: "LOCKED", reason: "MANUAL_LOCK", readOnly: true };
  }

  if (input.lockMode === "FORCE_UNLOCK" && (!overrideUntil || overrideUntil > now)) {
    return { ...base, state: "ACTIVE", reason: "OVERRIDE", readOnly: false };
  }

  if (!expiresAt) {
    return { ...base, state: "ACTIVE", reason: "UNMANAGED", readOnly: false };
  }

  const runningReason: AgencyAccessReason = source === "TRIAL" ? "TRIAL" : "PAID";
  const expiredReason: AgencyAccessReason = source === "TRIAL" ? "TRIAL_EXPIRED" : "EXPIRED";

  if (expiresAt > now) {
    const soon = expiresAt.getTime() - now.getTime() <= EXPIRING_SOON_DAYS * DAY_MS;
    return { ...base, state: soon ? "EXPIRING_SOON" : "ACTIVE", reason: runningReason, readOnly: false };
  }

  if (lockAtDate && lockAtDate > now) {
    return {
      ...base,
      state: "GRACE",
      reason: expiredReason,
      readOnly: false,
      graceDaysLeft: daysBetween(now, lockAtDate),
    };
  }

  return { ...base, state: "LOCKED", reason: expiredReason, readOnly: true };
}

/**
 * Period for a renewal: starts at the later of now and the current paid end date, so renewing
 * early never throws away the days already paid for.
 */
export function computeRenewalPeriod(
  current: { isActive: boolean; endDate: Date | string } | null,
  billingCycle: "monthly" | "yearly",
  now: Date = new Date()
): { startDate: Date; endDate: Date } {
  const currentEnd = current?.isActive ? toDate(current.endDate) : null;
  const startDate = currentEnd && currentEnd > now ? new Date(currentEnd) : new Date(now);
  const endDate = new Date(startDate);
  endDate.setMonth(endDate.getMonth() + (billingCycle === "yearly" ? 12 : 1));
  return { startDate, endDate };
}

/** Adds whole days to the later of now and `from`. */
export function extendFrom(from: Date | string | null, days: number, now: Date = new Date()): Date {
  const base = toDate(from);
  const start = base && base > now ? base : now;
  return new Date(start.getTime() + days * DAY_MS);
}

export type ReminderStage = "7d" | "3d" | "1d" | "grace" | "locked" | "manual";

/**
 * Which expiry reminder is due for this state, or null. Stages only move forward for a given
 * expiry date, so de-duplicating on "<expiresAt>:<stage>" sends each one once.
 */
export function reminderStage(a: AgencyAccess): ReminderStage | null {
  if (a.state === "LOCKED") return a.reason === "MANUAL_LOCK" ? "manual" : "locked";
  if (a.state === "GRACE") return "grace";
  if (a.state === "EXPIRING_SOON") {
    const d = a.daysLeft ?? 0;
    return d <= 1 ? "1d" : d <= 3 ? "3d" : "7d";
  }
  return null;
}

export function reminderKey(a: AgencyAccess, stage: ReminderStage): string {
  return `${a.expiresAt ?? "none"}:${stage}`;
}

// ─── UI: which controls count as "proceed" actions in read-only mode ─────────────

/** Labels that only look, move or leave — never blocked. Checked first. */
const ALLOW_LABEL =
  /\b(cancel|close|back|go back|view|preview|details?|download|export|print|pdf|excel|csv|search|filter|filters|clear|refresh|reload|next|prev|previous|page|show|hide|expand|collapse|more|less|log ?out|sign ?out|renew|upgrade|billing|plans?|sort|zoom|share|open|toggle theme|theme|language|menu|notifications?|dismiss|got it|ok|okay|history|report|reports|summary|today|yesterday|tab)\b/i;

/** Labels that move work forward — blocked while read-only. */
const BLOCK_LABEL =
  /\b(add|new|create|save|submit|update|edit|modify|delete|remove|approve|reject|decline|confirm|record|assign|reassign|mark|pay|collect|transfer|upload|import|generate|issue|finali[sz]e|close day|close the day|verify|send|dispatch|book|punch|check ?in|check ?out|clock ?in|clock ?out|request|apply|settle|post|restore|archive|duplicate|adjust|receive|deliver|complete|start trip|end trip|resolve|reopen|revoke|reset password|register|enable|disable|activate|deactivate|allocate|refill|replace)\b/i;

/** lucide icon names whose button is an action even without text. */
const BLOCK_ICONS = [
  "lucide-plus", "lucide-circle-plus", "lucide-plus-circle", "lucide-square-plus", "lucide-user-plus",
  "lucide-pencil", "lucide-pen", "lucide-pen-line", "lucide-square-pen", "lucide-edit", "lucide-edit-2", "lucide-edit-3",
  "lucide-trash", "lucide-trash-2", "lucide-save", "lucide-upload", "lucide-cloud-upload", "lucide-send",
  "lucide-check", "lucide-check-check", "lucide-circle-check", "lucide-check-circle", "lucide-check-circle-2",
];

/**
 * Decides whether a control is a "proceed" action from its visible label, accessible name and
 * icon classes. Exported for tests; the DOM enforcer adds form/type context on top.
 */
export function isProceedLabel(label: string, iconClasses: string[] = []): boolean {
  const text = label.replace(/\s+/g, " ").trim();
  if (text) {
    if (ALLOW_LABEL.test(text) && !/^\s*(\+|add|new|create|save|submit|delete|edit|update|approve|reject|confirm|pay)\b/i.test(text)) {
      return false;
    }
    if (BLOCK_LABEL.test(text) || /^\s*\+/.test(text)) return true;
  }
  return iconClasses.some((c) => BLOCK_ICONS.includes(c));
}

/** Banner title per state, used by the agency banner and the superadmin badge. */
export function accessStateLabel(a: Pick<AgencyAccess, "state" | "reason" | "daysLeft" | "graceDaysLeft">): string {
  switch (a.state) {
    case "LOCKED":
      return a.reason === "MANUAL_LOCK" ? "Locked by admin" : "Read-only";
    case "GRACE":
      return `Grace · ${a.graceDaysLeft ?? 0}d`;
    case "EXPIRING_SOON":
      return `Expires in ${Math.max(0, a.daysLeft ?? 0)}d`;
    default:
      if (a.reason === "OVERRIDE") return "Unlocked (override)";
      if (a.reason === "UNMANAGED") return "Not tracked";
      if (a.reason === "TRIAL") return "Trial";
      return "Active";
  }
}
