"use client";

/**
 * Superadmin control of one agency's subscription access (docs/SUBSCRIPTION_LOCK_PLAN.md §6):
 * lock now, unlock (for N days or indefinitely), back to automatic, extend, assign plan / trial,
 * grace period, custom banner message, and the change history.
 */
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Unlock, RotateCcw, CalendarPlus, Save, History, Loader2 } from "lucide-react";
import {
  assignPlan,
  extendAgencyAccess,
  getAgencyAccessHistory,
  setAgencyLockMode,
  startTrial,
  updateAgencyLockSettings,
  type AgencyAccessRow,
} from "@/app/actions/subscription";
import { MAX_GRACE_DAYS, type AgencyAccess } from "@/lib/subscription-access";
import { PLANS, normalizePlanKey, type PlanKey } from "@/lib/plans";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { AccessBadge } from "./AccessBadge";

type HistoryItem = { id: string; action: string; by: string; details: unknown; createdAt: string };

const ACTION_LABEL: Record<string, string> = {
  SUBSCRIPTION_LOCK: "Locked (read-only)",
  SUBSCRIPTION_UNLOCK: "Unlocked",
  SUBSCRIPTION_LOCK_AUTO: "Back to automatic",
  SUBSCRIPTION_EXTEND: "Extended",
  SUBSCRIPTION_SETTINGS: "Settings changed",
  SUBSCRIPTION_PLAN: "Plan / trial assigned",
};

function fmt(iso: string | null, withTime = false) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function describe(details: unknown): string {
  const after = (details as { after?: Record<string, unknown> } | null)?.after;
  if (!after) return "";
  const parts: string[] = [];
  if (typeof after.days === "number") parts.push(`+${after.days} days`);
  if (typeof after.newEnd === "string") parts.push(`until ${fmt(after.newEnd)}`);
  if (typeof after.until === "string") parts.push(`until ${fmt(after.until)}`);
  if (after.mode === "FORCE_UNLOCK" && !after.until) parts.push("until further notice");
  if (typeof after.plan === "string") parts.push(`${after.plan} (${after.billingCycle})`);
  if (after.trial) parts.push(`14-day trial to ${fmt(after.trialEndsAt as string)}`);
  if (typeof after.gracePeriodDays === "number") parts.push(`grace ${after.gracePeriodDays}d`);
  if (typeof after.message === "string" && after.message) parts.push(`“${after.message}”`);
  return parts.join(" · ");
}

const label = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5";
const input =
  "h-8 px-2.5 rounded-md border border-slate-300 bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500";
const btn =
  "inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md text-[12px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed";

export function AgencyAccessPanel({ agency }: { agency: AgencyAccessRow }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [access, setAccess] = useState<AgencyAccess>(agency.access);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [lockMessage, setLockMessage] = useState(agency.lockMessage ?? "");
  const [graceDays, setGraceDays] = useState(agency.gracePeriodDays);
  const [unlockDays, setUnlockDays] = useState<string>("7");
  const [extendDays, setExtendDays] = useState(30);
  // Stored values may be legacy ("pro") — normalise so PLANS[plan] is always defined.
  const [plan, setPlan] = useState<PlanKey>(normalizePlanKey(agency.subscription?.plan ?? agency.subscriptionPlan));
  const [cycle, setCycle] = useState<"monthly" | "yearly">(
    agency.subscription?.billingCycle === "yearly" ? "yearly" : "monthly"
  );
  const [history, setHistory] = useState<HistoryItem[] | null>(null);

  const loadHistory = () => {
    getAgencyAccessHistory(agency.id).then((r) => {
      if ("history" in r && r.history) setHistory(r.history);
    });
  };
  useEffect(loadHistory, [agency.id]);

  const run = (key: string, fn: () => Promise<{ error?: string; access?: AgencyAccess | null } & Record<string, unknown>>, okText: string) => {
    setBusy(key);
    setMsg(null);
    startTransition(async () => {
      const res = await fn();
      if (res.error) setMsg({ ok: false, text: res.error });
      else {
        if (res.access) setAccess(res.access);
        setMsg({ ok: true, text: okText });
        loadHistory();
        router.refresh();
      }
      setBusy(null);
    });
  };

  const isBusy = (k: string) => pending && busy === k;
  const spin = (k: string, Icon: typeof Lock) =>
    isBusy(k) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />;

  const onLock = async () => {
    const ok = await confirm({
      title: `Lock ${agency.name}?`,
      message:
        "All users of this agency will be able to view and export data, but nothing can be created, edited or deleted until you unlock it. Payments will not lift a manual lock.",
      confirmText: "Lock now",
      variant: "danger",
    });
    if (!ok) return;
    run("lock", () => setAgencyLockMode(agency.id, { mode: "FORCE_LOCK", message: lockMessage }), "Agency locked: read-only mode is on.");
  };

  const onUnlock = () => {
    const days = unlockDays === "forever" ? null : Number(unlockDays);
    run(
      "unlock",
      () => setAgencyLockMode(agency.id, { mode: "FORCE_UNLOCK", unlockDays: days }),
      days ? `Unlocked for ${days} days.` : "Unlocked until further notice."
    );
  };

  const onAuto = () =>
    run("auto", () => setAgencyLockMode(agency.id, { mode: "AUTO" }), "Back to automatic: access follows the plan dates.");

  const onExtend = () =>
    run("extend", () => extendAgencyAccess(agency.id, extendDays), `Extended by ${extendDays} days.`);

  const onAssign = async () => {
    const ok = await confirm({
      title: "Assign plan",
      message: `Assign ${PLANS[plan].name} (${cycle}) to ${agency.name}? Any remaining paid days are kept and the new period is added on top.`,
      confirmText: "Assign",
      variant: "primary",
    });
    if (!ok) return;
    run("plan", async () => {
      const r = await assignPlan(agency.id, plan, cycle);
      return "error" in r && r.error ? { error: r.error } : {};
    }, `${PLANS[plan].name} (${cycle}) assigned.`);
  };

  const onTrial = () =>
    run("trial", async () => {
      const r = await startTrial(agency.id);
      return "error" in r && r.error ? { error: r.error } : {};
    }, "14-day Professional trial started.");

  const onSaveSettings = () =>
    run(
      "settings",
      () => updateAgencyLockSettings(agency.id, { gracePeriodDays: graceDays, lockMessage: lockMessage || null }),
      "Settings saved."
    );

  const modeText =
    access.lockMode === "FORCE_LOCK" ? "Manual lock"
    : access.lockMode === "FORCE_UNLOCK" ? (access.overrideUntil ? `Manual unlock until ${fmt(access.overrideUntil)}` : "Manual unlock (no end date)")
    : "Automatic";

  return (
    <div className="space-y-4">
      {/* Current state */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <p className="text-[13px] font-semibold text-slate-900">Current access</p>
          <AccessBadge access={access} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
          <dt className="text-slate-500">Mode</dt><dd className="text-slate-900 font-medium text-right">{modeText}</dd>
          <dt className="text-slate-500">Plan</dt><dd className="text-slate-900 font-medium text-right">{access.plan ? PLANS[normalizePlanKey(access.plan)].name : "—"}</dd>
          <dt className="text-slate-500">{access.reason === "TRIAL" || access.reason === "TRIAL_EXPIRED" ? "Trial ends" : "Plan ends"}</dt>
          <dd className="text-slate-900 font-medium text-right">{fmt(access.expiresAt)}</dd>
          <dt className="text-slate-500">Read-only from</dt>
          <dd className="text-slate-900 font-medium text-right">
            {access.reason === "MANUAL_LOCK" ? "Now (manual)" : access.reason === "OVERRIDE" ? "Paused (override)" : fmt(access.lockAt)}
          </dd>
        </dl>
        {access.reason === "UNMANAGED" && (
          <p className="mt-2.5 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
            No plan or trial recorded, so this agency is never locked automatically. Assign a plan or trial to start tracking it.
          </p>
        )}
      </div>

      {msg && (
        <div
          className="px-3 py-2 rounded-md text-[12px] border"
          style={msg.ok
            ? { background: "#F0FDF4", color: "#15803D", borderColor: "#86EFAC" }
            : { background: "#FEF2F2", color: "#B91C1C", borderColor: "#FCA5A5" }}
        >
          {msg.text}
        </div>
      )}

      {/* Lock controls */}
      <section>
        <p className={label}>Lock control</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onLock} disabled={pending || access.lockMode === "FORCE_LOCK"}
            className={`${btn} text-white bg-red-600 hover:bg-red-700`}>
            {spin("lock", Lock)} Lock now
          </button>
          <div className="inline-flex items-center gap-1.5">
            <select value={unlockDays} onChange={(e) => setUnlockDays(e.target.value)} className={input} aria-label="Unlock duration">
              <option value="3">for 3 days</option>
              <option value="7">for 7 days</option>
              <option value="15">for 15 days</option>
              <option value="30">for 30 days</option>
              <option value="forever">until further notice</option>
            </select>
            <button type="button" onClick={onUnlock} disabled={pending}
              className={`${btn} text-white bg-emerald-600 hover:bg-emerald-700`}>
              {spin("unlock", Unlock)} Unlock
            </button>
          </div>
          <button type="button" onClick={onAuto} disabled={pending || access.lockMode === "AUTO"}
            className={`${btn} text-slate-700 bg-white border border-slate-300 hover:bg-slate-50`}>
            {spin("auto", RotateCcw)} Back to automatic
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          Unlock gives full access whatever the dates; when the unlock period ends the agency follows its plan dates again.
        </p>
      </section>

      {/* Extend */}
      <section>
        <p className={label}>Give extra days</p>
        <div className="flex flex-wrap items-center gap-2">
          {[7, 15, 30].map((d) => (
            <button key={d} type="button" onClick={() => setExtendDays(d)}
              className={`${btn} border ${extendDays === d ? "border-indigo-500 text-indigo-700 bg-indigo-50" : "border-slate-300 text-slate-700 bg-white hover:bg-slate-50"}`}>
              {d}d
            </button>
          ))}
          <input type="number" min={1} max={365} value={extendDays}
            onChange={(e) => setExtendDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
            className={`${input} w-20`} aria-label="Days to extend" />
          <button type="button" onClick={onExtend} disabled={pending}
            className={`${btn} text-white bg-indigo-600 hover:bg-indigo-700`}>
            {spin("extend", CalendarPlus)} Extend
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          Moves the {agency.subscription ? "paid plan" : "trial"} end date, counted from today or the current end date, whichever is later.
        </p>
      </section>

      {/* Plan */}
      <section>
        <p className={label}>Plan</p>
        <div className="flex flex-wrap items-center gap-2">
          <select value={plan} onChange={(e) => setPlan(normalizePlanKey(e.target.value))} className={input} aria-label="Plan">
            {(Object.keys(PLANS) as PlanKey[]).map((k) => (
              <option key={k} value={k}>{PLANS[k].name}</option>
            ))}
          </select>
          <select value={cycle} onChange={(e) => setCycle(e.target.value as "monthly" | "yearly")} className={input} aria-label="Billing cycle">
            <option value="monthly">Monthly · ₹{PLANS[plan].price.monthly}</option>
            <option value="yearly">Yearly · ₹{PLANS[plan].price.yearly}</option>
          </select>
          <button type="button" onClick={onAssign} disabled={pending}
            className={`${btn} text-white`} style={{ background: PLANS[plan].color }}>
            {isBusy("plan") && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Assign plan
          </button>
          <button type="button" onClick={onTrial} disabled={pending}
            className={`${btn} text-amber-700 bg-white border border-amber-300 hover:bg-amber-50`}>
            {isBusy("trial") && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Start 14-day trial
          </button>
        </div>
      </section>

      {/* Settings */}
      <section>
        <p className={label}>Grace period & message</p>
        <div className="flex items-center gap-2 mb-2">
          <input type="number" min={0} max={MAX_GRACE_DAYS} value={graceDays}
            onChange={(e) => setGraceDays(Math.max(0, Math.min(MAX_GRACE_DAYS, Number(e.target.value) || 0)))}
            className={`${input} w-20`} aria-label="Grace period days" />
          <span className="text-[12px] text-slate-600">days of full access after expiry before read-only mode starts</span>
        </div>
        <textarea
          value={lockMessage}
          onChange={(e) => setLockMessage(e.target.value.slice(0, 500))}
          rows={2}
          placeholder="Optional message shown in the agency's banner, e.g. “Payment pending since 1 Dec, call 98xxxxxx”"
          className="w-full px-2.5 py-2 rounded-md border border-slate-300 bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
        />
        <div className="flex justify-between items-center mt-1.5">
          <span className="text-[11px] text-slate-400">{lockMessage.length}/500 · also sent with “Lock now”</span>
          <button type="button" onClick={onSaveSettings} disabled={pending}
            className={`${btn} text-white bg-slate-800 hover:bg-slate-900`}>
            {spin("settings", Save)} Save
          </button>
        </div>
      </section>

      {/* History */}
      <section>
        <p className={`${label} flex items-center gap-1`}><History className="w-3 h-3" /> History</p>
        {history === null ? (
          <p className="text-[12px] text-slate-400">Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-[12px] text-slate-400">No access changes yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-56 overflow-y-auto">
            {history.map((h) => (
              <li key={h.id} className="px-3 py-2 text-[12px]">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-800">{ACTION_LABEL[h.action] ?? h.action}</span>
                  <span className="text-slate-400 whitespace-nowrap">{fmt(h.createdAt, true)}</span>
                </div>
                <p className="text-slate-500">
                  by {h.by}{describe(h.details) ? ` · ${describe(h.details)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
