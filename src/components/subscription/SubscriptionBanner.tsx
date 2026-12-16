"use client";

/**
 * Subscription status banner shown above every agency dashboard page, for every role
 * (docs/SUBSCRIPTION_LOCK_PLAN.md §5).
 *
 *  LOCKED         red, always visible: read-only mode explained + what to do
 *  GRACE          orange: expired, read-only from <date>
 *  EXPIRING_SOON  amber, dismissible for this browser session
 */
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Clock, Lock, X } from "lucide-react";
import { useSubscriptionAccess } from "./SubscriptionAccessProvider";

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Client-only: the dashboard renders this banner after /api/session resolves, never on the server. */
function wasDismissed(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false; // storage unavailable: show the banner
  }
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function SubscriptionBanner() {
  const { access, role } = useSubscriptionAccess();
  const isAdmin = role === "ADMIN";
  const dismissKey = access?.expiresAt ? `sub-banner-dismissed:${access.expiresAt}` : null;
  // Dismissal is per expiry date, so a renewal or a new warning shows the banner again.
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const dismissed = !!dismissKey && (dismissedKey === dismissKey || wasDismissed(dismissKey));

  if (!access || access.state === "ACTIVE") return null;

  const isTrial = access.reason === "TRIAL" || access.reason === "TRIAL_EXPIRED";
  const what = isTrial ? "free trial" : "subscription";

  const cta = isAdmin ? (
    <Link
      href="/admin/billing"
      data-readonly="allow"
      className="inline-flex items-center justify-center h-8 px-3.5 rounded-md text-xs font-semibold text-white shrink-0 transition-opacity hover:opacity-90"
      style={{ background: access.state === "LOCKED" ? "#DC2626" : "#D97706" }}
    >
      Renew now
    </Link>
  ) : null;

  const askAdmin = !isAdmin ? (
    <p className="text-xs mt-1 font-medium">Please ask your agency administrator to renew the plan.</p>
  ) : null;

  const customMessage = access.message ? (
    <p className="text-xs mt-1.5 px-2.5 py-1.5 rounded-md bg-white/60 dark:bg-black/20 border border-black/5 dark:border-white/10">
      <span className="font-semibold">Message from support: </span>
      {access.message}
    </p>
  ) : null;

  if (access.state === "LOCKED") {
    const manual = access.reason === "MANUAL_LOCK";
    return (
      <div
        role="alert"
        data-readonly="allow"
        className="mb-3 sm:mb-4 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 px-3.5 py-3 sm:px-4 flex flex-col sm:flex-row sm:items-center gap-3"
      >
        <div className="w-9 h-9 rounded-md bg-red-100 dark:bg-red-900/50 flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">
            {manual
              ? "Your agency account is in read-only mode"
              : `Your ${what} has expired: the account is in read-only mode`}
          </p>
          <p className="text-xs mt-0.5 leading-relaxed">
            {manual
              ? "The platform administrator has paused changes on this account. "
              : `The ${what} ended on ${fmtDate(access.expiresAt)}. `}
            You can still open every page, search, view and export your data. Adding, editing,
            deleting and approving are turned off until the {manual ? "account is reactivated" : "plan is renewed"}.
          </p>
          {askAdmin}
          {customMessage}
        </div>
        {cta}
      </div>
    );
  }

  if (access.state === "GRACE") {
    const days = access.graceDaysLeft ?? 0;
    return (
      <div
        role="status"
        data-readonly="allow"
        className="mb-3 sm:mb-4 rounded-lg border border-orange-300 dark:border-orange-900/70 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-200 px-3.5 py-3 sm:px-4 flex flex-col sm:flex-row sm:items-center gap-3"
      >
        <div className="w-9 h-9 rounded-md bg-orange-100 dark:bg-orange-900/40 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">
            Your {what} expired on {fmtDate(access.expiresAt)}
          </p>
          <p className="text-xs mt-0.5 leading-relaxed">
            The account switches to read-only mode on {fmtDate(access.lockAt)} ({plural(days, "day")} left).
            Renew before then to keep adding and editing records.
          </p>
          {askAdmin}
          {customMessage}
        </div>
        {cta}
      </div>
    );
  }

  // EXPIRING_SOON
  if (dismissed) return null;
  const days = Math.max(0, access.daysLeft ?? 0);
  return (
    <div
      role="status"
      data-readonly="allow"
      className="mb-3 sm:mb-4 rounded-lg border border-amber-300 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 px-3.5 py-2.5 sm:px-4 flex items-center gap-3"
    >
      <Clock className="w-4 h-4 shrink-0" />
      <p className="flex-1 min-w-0 text-xs sm:text-[13px]">
        <span className="font-semibold">
          Your {what} ends on {fmtDate(access.expiresAt)} ({days === 0 ? "today" : `in ${plural(days, "day")}`}).
        </span>{" "}
        {isAdmin ? "Renew to avoid interruption." : "Remind your agency administrator to renew."}
      </p>
      {cta}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          setDismissedKey(dismissKey);
          try {
            if (dismissKey) sessionStorage.setItem(dismissKey, "1");
          } catch {
            // ignore
          }
        }}
        className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
