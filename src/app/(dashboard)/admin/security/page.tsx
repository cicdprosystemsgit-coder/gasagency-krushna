import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { redirect } from "next/navigation";
import { SecurityTabsClient } from "./SecurityTabsClient";
import { Shield } from "lucide-react";

export default async function SecurityPage() {
  const session = await getSessionWithFeatures();
  if (!session || !["ADMIN", "SYSTEM_ADMIN"].includes(session.role)) redirect("/login");
  requireFeature(session, "security");

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-md flex items-center justify-center bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 text-blue-600 dark:text-blue-400 shrink-0">
          <Shield className="w-4 h-4" />
        </div>
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Security Settings</h1>
          <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">Manage two-factor authentication, credential requests, and role permissions</p>
        </div>
      </div>
      <SecurityTabsClient />
    </div>
  );
}