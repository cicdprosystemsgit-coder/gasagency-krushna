/**
 * Subscription read-only lock state machine and UI heuristic (docs/SUBSCRIPTION_LOCK_PLAN.md).
 *
 * Run: npm run test:subscription
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  computeAgencyAccess,
  computeRenewalPeriod,
  extendFrom,
  isProceedLabel,
  reminderKey,
  reminderStage,
  type AgencyAccessInput,
} from "../src/lib/subscription-access";

const NOW = new Date("2026-12-16T06:00:00.000Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

function agency(over: Partial<AgencyAccessInput> = {}): AgencyAccessInput {
  return {
    lockMode: "AUTO",
    lockOverrideUntil: null,
    lockMessage: null,
    gracePeriodDays: 3,
    trialEndsAt: null,
    subscriptionPlan: "basic",
    subscription: null,
    ...over,
  };
}
const paid = (endInDays: number, isActive = true) => ({ isActive, endDate: day(endInDays), plan: "professional" });

// ── States ──────────────────────────────────────────────────────────────────

test("no plan and no trial → ACTIVE / UNMANAGED (never auto-locked)", () => {
  const a = computeAgencyAccess(agency(), NOW);
  assert.equal(a.state, "ACTIVE");
  assert.equal(a.reason, "UNMANAGED");
  assert.equal(a.readOnly, false);
  assert.equal(a.expiresAt, null);
});

test("paid plan with > 7 days left → ACTIVE / PAID", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(20) }), NOW);
  assert.equal(a.state, "ACTIVE");
  assert.equal(a.reason, "PAID");
  assert.equal(a.daysLeft, 20);
  assert.equal(a.plan, "professional");
});

test("7 days or fewer left → EXPIRING_SOON", () => {
  assert.equal(computeAgencyAccess(agency({ subscription: paid(7) }), NOW).state, "EXPIRING_SOON");
  assert.equal(computeAgencyAccess(agency({ subscription: paid(1) }), NOW).state, "EXPIRING_SOON");
  assert.equal(computeAgencyAccess(agency({ subscription: paid(8) }), NOW).state, "ACTIVE");
});

test("expired inside the grace period → GRACE, still writable", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-1) }), NOW);
  assert.equal(a.state, "GRACE");
  assert.equal(a.reason, "EXPIRED");
  assert.equal(a.readOnly, false);
  assert.equal(a.graceDaysLeft, 2);
});

test("expired and grace over → LOCKED / read-only", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-3) }), NOW);
  assert.equal(a.state, "LOCKED");
  assert.equal(a.reason, "EXPIRED");
  assert.equal(a.readOnly, true);
});

test("grace period of 0 locks right at expiry", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-0.01), gracePeriodDays: 0 }), NOW);
  assert.equal(a.state, "LOCKED");
});

test("grace period is clamped to 0..30", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-40), gracePeriodDays: 999 }), NOW);
  assert.equal(a.state, "LOCKED"); // 30-day cap, not 999
});

test("an inactive (cancelled) subscription row counts as expired", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-10, false) }), NOW);
  assert.equal(a.state, "LOCKED");
  assert.equal(a.reason, "EXPIRED");
});

test("trial running → TRIAL; trial over → TRIAL_EXPIRED lock", () => {
  assert.equal(computeAgencyAccess(agency({ trialEndsAt: day(10) }), NOW).reason, "TRIAL");
  const over = computeAgencyAccess(agency({ trialEndsAt: day(-5) }), NOW);
  assert.equal(over.state, "LOCKED");
  assert.equal(over.reason, "TRIAL_EXPIRED");
});

test("the later of paid end and trial end wins", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-10), trialEndsAt: day(5) }), NOW);
  assert.equal(a.state, "EXPIRING_SOON");
  assert.equal(a.reason, "TRIAL");
});

// ── Superadmin overrides ────────────────────────────────────────────────────

test("FORCE_LOCK locks even a fully paid agency", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(200), lockMode: "FORCE_LOCK", lockMessage: "  call us  " }), NOW);
  assert.equal(a.state, "LOCKED");
  assert.equal(a.reason, "MANUAL_LOCK");
  assert.equal(a.readOnly, true);
  assert.equal(a.message, "call us");
});

test("FORCE_UNLOCK without end date keeps an expired agency writable", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(-60), lockMode: "FORCE_UNLOCK" }), NOW);
  assert.equal(a.state, "ACTIVE");
  assert.equal(a.reason, "OVERRIDE");
  assert.equal(a.readOnly, false);
});

test("FORCE_UNLOCK with a past end date falls back to automatic rules", () => {
  const a = computeAgencyAccess(
    agency({ subscription: paid(-60), lockMode: "FORCE_UNLOCK", lockOverrideUntil: day(-1) }),
    NOW
  );
  assert.equal(a.state, "LOCKED");
  assert.equal(a.reason, "EXPIRED");
});

test("FORCE_UNLOCK with a future end date is active until then", () => {
  const a = computeAgencyAccess(
    agency({ subscription: paid(-60), lockMode: "FORCE_UNLOCK", lockOverrideUntil: day(7) }),
    NOW
  );
  assert.equal(a.reason, "OVERRIDE");
  assert.equal(a.overrideUntil, day(7).toISOString());
});

test("accepts ISO strings as well as Dates (client-side use)", () => {
  const a = computeAgencyAccess(
    agency({ subscription: { isActive: true, endDate: day(-5).toISOString(), plan: "basic" } }),
    NOW
  );
  assert.equal(a.state, "LOCKED");
});

// ── Renewal / extension ─────────────────────────────────────────────────────

test("early renewal stacks on the remaining paid days", () => {
  const { endDate } = computeRenewalPeriod({ isActive: true, endDate: day(10) }, "monthly", NOW);
  const expected = day(10);
  expected.setMonth(expected.getMonth() + 1);
  assert.equal(endDate.toISOString(), expected.toISOString());
});

test("renewal after expiry starts from now", () => {
  const { endDate } = computeRenewalPeriod({ isActive: true, endDate: day(-10) }, "yearly", NOW);
  const expected = new Date(NOW);
  expected.setMonth(expected.getMonth() + 12);
  assert.equal(endDate.toISOString(), expected.toISOString());
});

test("extendFrom counts from the later of now and the current end", () => {
  assert.equal(extendFrom(day(5), 7, NOW).toISOString(), day(12).toISOString());
  assert.equal(extendFrom(day(-5), 7, NOW).toISOString(), day(7).toISOString());
  assert.equal(extendFrom(null, 3, NOW).toISOString(), day(3).toISOString());
});

// ── Reminders ───────────────────────────────────────────────────────────────

test("reminder stages progress 7d → 3d → 1d → grace → locked", () => {
  const stageAt = (d: number) => reminderStage(computeAgencyAccess(agency({ subscription: paid(d) }), NOW));
  assert.equal(stageAt(20), null);
  assert.equal(stageAt(6), "7d");
  assert.equal(stageAt(3), "3d");
  assert.equal(stageAt(1), "1d");
  assert.equal(stageAt(-1), "grace");
  assert.equal(stageAt(-5), "locked");
});

test("reminder key changes when the plan is renewed (new expiry date)", () => {
  const a = computeAgencyAccess(agency({ subscription: paid(2) }), NOW);
  const b = computeAgencyAccess(agency({ subscription: paid(32 - 30 + 0.5) }), NOW);
  assert.notEqual(reminderKey(a, "3d"), reminderKey(b, "3d"));
});

// ── UI heuristic ────────────────────────────────────────────────────────────

test("proceed actions are blocked", () => {
  for (const l of [
    "Add Customer", "+ New Delivery", "Save", "Submit Report", "Edit", "Delete", "Approve", "Reject",
    "Record Payment", "Mark as Delivered", "Upload Receipt", "Generate Invoice", "Confirm & Close Day", "Transfer",
  ]) {
    assert.equal(isProceedLabel(l), true, l);
  }
});

test("viewing, navigation and export are not blocked", () => {
  for (const l of [
    "View Details", "Download PDF", "Export Excel", "Print", "Search", "Filter", "Cancel", "Close", "Back",
    "Next", "Previous", "Refresh", "Logout", "Renew now", "Upgrade plan", "Show more", "Today", "",
  ]) {
    assert.equal(isProceedLabel(l), false, l);
  }
});

test("icon-only buttons are judged by their lucide icon", () => {
  assert.equal(isProceedLabel("", ["lucide", "lucide-trash-2"]), true);
  assert.equal(isProceedLabel("", ["lucide", "lucide-pencil"]), true);
  assert.equal(isProceedLabel("", ["lucide", "lucide-plus"]), true);
  assert.equal(isProceedLabel("", ["lucide", "lucide-eye"]), false);
  assert.equal(isProceedLabel("", ["lucide", "lucide-download"]), false);
});
