"use client";

/**
 * Subscription read-only lock state for the agency dashboard (docs/SUBSCRIPTION_LOCK_PLAN.md §5).
 *
 * Seeded from /api/session, then re-checked every 2 minutes and whenever the tab regains focus,
 * so a superadmin unlock or a completed payment takes effect without a re-login.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { AgencyAccess } from "@/lib/subscription-access";

const POLL_MS = 2 * 60 * 1000;

interface SubscriptionAccessValue {
  access: AgencyAccess | null;
  /** True while the agency is read-only: hide / disable anything that changes data. */
  readOnly: boolean;
  role: string;
  refresh: () => void;
}

const SubscriptionAccessContext = createContext<SubscriptionAccessValue>({
  access: null,
  readOnly: false,
  role: "",
  refresh: () => {},
});

export function SubscriptionAccessProvider({
  initialAccess,
  role,
  children,
}: {
  initialAccess: AgencyAccess | null;
  role: string;
  children: React.ReactNode;
}) {
  const [access, setAccess] = useState<AgencyAccess | null>(initialAccess);

  const refresh = useCallback(() => {
    fetch("/api/subscription-access", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && "access" in d) setAccess(d.access ?? null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const id = window.setInterval(refresh, POLL_MS);
    const onFocus = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh]);

  const value = useMemo(
    () => ({ access, readOnly: !!access?.readOnly, role, refresh }),
    [access, role, refresh]
  );

  return <SubscriptionAccessContext.Provider value={value}>{children}</SubscriptionAccessContext.Provider>;
}

/**
 * Read the agency's lock state. Use it for exact control where the automatic enforcer is not
 * enough, e.g. `<Button disabled={readOnly}>`.
 */
export function useSubscriptionAccess() {
  return useContext(SubscriptionAccessContext);
}
