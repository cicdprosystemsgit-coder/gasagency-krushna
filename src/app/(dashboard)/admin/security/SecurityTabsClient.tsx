"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { TwoFASetupClient } from "./TwoFASetupClient";
import { RolePermissionsClient } from "./RolePermissionsClient";
import { AdminSecurityRequestsTab } from "@/components/profile/AdminSecurityRequestsTab";
import { ShieldCheck, UserCheck, KeyRound } from "lucide-react";
import { useTabAccess, NoTabsPermittedBanner } from "@/hooks/useTabAccess";

export function SecurityTabsClient() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const initialTab =
    tabParam === "rbac" || tabParam === "permissions" || tabParam === "access"
      ? "rbac"
      : tabParam === "requests"
      ? "requests"
      : "2fa";
  const [activeTab, setActiveTab] = useState<"2fa" | "rbac" | "requests">(initialTab);
  const { isTabAllowed, resolveActive, noTabsPermitted } = useTabAccess("security");
  const SEC_TABS = ["2fa", "requests", "rbac"] as const;
  const effectiveTab = noTabsPermitted ? null : resolveActive(activeTab, SEC_TABS);
  useEffect(() => {
    if (!noTabsPermitted && effectiveTab && effectiveTab !== activeTab) {
      setActiveTab(effectiveTab);
    }
  }, [noTabsPermitted, effectiveTab, activeTab]);

  useEffect(() => {
    const currentTab = searchParams.get("tab");
    if (currentTab === "rbac" || currentTab === "permissions" || currentTab === "access") {
      setActiveTab("rbac");
    } else if (currentTab === "requests") {
      setActiveTab("requests");
    } else if (currentTab === "2fa") {
      setActiveTab("2fa");
    }
  }, [searchParams]);

  return (
    <div className="space-y-5">
      {noTabsPermitted ? (
        <NoTabsPermittedBanner pageName="Security & Access Gateway" />
      ) : (
      <>
      {/* Tab Navigation */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md">
        {isTabAllowed("2fa") && (
          <button
            onClick={() => setActiveTab("2fa")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold rounded transition-all outline-none cursor-pointer ${
              effectiveTab === "2fa"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
            Two-Factor Auth
          </button>
        )}
        {isTabAllowed("requests") && (
          <button
            onClick={() => setActiveTab("requests")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold rounded transition-all outline-none cursor-pointer ${
              effectiveTab === "requests"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-500" />
            Credential Requests
          </button>
        )}
        {isTabAllowed("rbac") && (
          <button
            onClick={() => setActiveTab("rbac")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold rounded transition-all outline-none cursor-pointer ${
              effectiveTab === "rbac"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-indigo-500" />
            Access &amp; Roles
          </button>
        )}
      </div>

      {/* Tab Content */}
      <div className="animate-fade-in">
        {effectiveTab === "2fa" && <TwoFASetupClient />}
        {effectiveTab === "requests" && <AdminSecurityRequestsTab />}
        {effectiveTab === "rbac" && <RolePermissionsClient />}
      </div>
      </>
      )}
    </div>
  );
}
