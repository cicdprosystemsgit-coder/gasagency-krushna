"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RefreshCw, Flame, ShieldAlert, LogIn } from "lucide-react";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DashboardError]", error);
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Navbar */}
      <nav className="sticky top-0 z-40 h-14 w-full flex items-center justify-between px-6 md:px-10 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800">
        <Link href="/" className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
          <div className="w-7 h-7 rounded-md flex items-center justify-center bg-blue-600">
            <Flame className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-semibold text-slate-900 dark:text-white">GasAgency</span>
        </Link>
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors"
        >
          <LogIn className="w-3.5 h-3.5" /> Sign in
        </Link>
      </nav>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg space-y-5">
          {/* Card */}
          <div className="rounded-lg border-t-2 border-t-rose-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7">
            <div className="flex justify-center mb-4">
              <div className="w-14 h-14 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center">
                <AlertTriangle className="w-7 h-7 text-rose-600 dark:text-rose-400" />
              </div>
            </div>

            <div className="flex justify-center mb-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest px-2.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                <ShieldAlert className="w-3 h-3" /> Page Error
              </span>
            </div>

            <h1 className="text-2xl font-bold text-center text-slate-900 dark:text-white tracking-tight mb-2.5">
              This page crashed
            </h1>
            <p className="text-sm text-center text-slate-500 dark:text-slate-400 leading-relaxed mb-6">
              An error occurred while loading this section of the dashboard. Your other data is unaffected — try refreshing or return to your dashboard.
            </p>

            {error.digest && (
              <div className="rounded-md px-4 py-2 mb-6 text-center bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Error ID: {error.digest}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={reset}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold text-xs bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                <RefreshCw className="w-4 h-4" /> Retry
              </button>
              <Link
                href="/admin"
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
              >
                <LayoutDashboard className="w-4 h-4" /> Dashboard
              </Link>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg px-4 py-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-0.5">Only this page is affected</p>
              <p className="text-xs text-amber-700 dark:text-amber-400/90 leading-relaxed">Your account and all other sections of the dashboard are working normally. No data was lost.</p>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
            © 2026 GasAgency Enterprise Platform · Dashboard Error
          </p>
        </div>
      </div>
    </div>
  );
}
