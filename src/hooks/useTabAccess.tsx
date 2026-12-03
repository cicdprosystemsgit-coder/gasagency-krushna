"use client";

import { createContext, useContext, useMemo } from "react";
import { Lock } from "lucide-react";
import { filterTabsByAccess, resolveSafeActiveTab } from "@/lib/rbac-tabs";

interface TabAccessContextValue {
  tabPermissions: Record<string, string[]> | null;
  role: string;
}

const TabAccessContext = createContext<TabAccessContextValue>({
  tabPermissions: null,
  role: "",
});

export function TabAccessProvider({
  tabPermissions,
  role,
  children,
}: {
  tabPermissions: Record<string, string[]> | null;
  role: string;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ tabPermissions, role }), [tabPermissions, role]);
  return (
    <TabAccessContext.Provider value={value}>
      {children}
    </TabAccessContext.Provider>
  );
}

/**
 * Provides runtime tab visibility checks for the given RBAC resource key
 * (e.g., "approvals", "godown", "stock", "salaries").
 */
export function useTabAccess(resource: string) {
  const { tabPermissions, role } = useContext(TabAccessContext);
  const isUnrestricted = role === "ADMIN" || role === "SYSTEM_ADMIN" || tabPermissions === null;
  const allowedTabKeys = isUnrestricted ? null : (tabPermissions[resource] ?? null);

  const isTabAllowed = (tabKey: string): boolean => {
    if (!allowedTabKeys) return true;
    return allowedTabKeys.includes(tabKey);
  };

  const filterTabs = <T extends { key?: string; id?: string }>(items: readonly T[]): T[] => {
    return filterTabsByAccess(items, allowedTabKeys);
  };

  const filterStringTabs = <T extends string>(items: readonly T[]): T[] => {
    if (!allowedTabKeys) return [...items];
    const allowedSet = new Set(allowedTabKeys);
    return items.filter((item) => allowedSet.has(item));
  };

  const resolveActive = <T extends string>(current: T, allKeys: readonly T[]): T => {
    const resolved = resolveSafeActiveTab(current, allKeys, allowedTabKeys);
    return resolved ?? current;
  };

  const noTabsPermitted = Array.isArray(allowedTabKeys) && allowedTabKeys.length === 0;

  return {
    allowedTabKeys,
    isUnrestricted,
    isTabAllowed,
    filterTabs,
    filterStringTabs,
    resolveActive,
    noTabsPermitted,
  };
}

export function NoTabsPermittedBanner({ pageName }: { pageName: string }) {
  return (
    <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-2 shadow-sm">
      <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
        <Lock className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-bold text-zinc-900">No Permitted Tabs for {pageName}</h3>
      <p className="text-xs text-zinc-500 max-w-md mx-auto">
        All tabs inside this module are currently hidden for your role or account. Contact your Admin to enable specific tabs in Access &amp; Role Management.
      </p>
    </div>
  );
}

