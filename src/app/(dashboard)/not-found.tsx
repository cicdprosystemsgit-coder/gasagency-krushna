"use client";

import Link from "next/link";
import { Search, LayoutDashboard, ArrowLeft, Flame, Info } from "lucide-react";

export default function DashboardNotFound() {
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
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors"
        >
          <LayoutDashboard className="w-3.5 h-3.5" /> Dashboard
        </Link>
      </nav>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg space-y-5">
          {/* Card */}
          <div className="rounded-lg border-t-2 border-t-blue-600 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7">
            <div className="flex justify-center mb-4">
              <div className="w-14 h-14 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center">
                <Search className="w-7 h-7 text-blue-600 dark:text-blue-400" />
              </div>
            </div>

            <div className="flex justify-center mb-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                <Search className="w-3 h-3" /> Record Not Found
              </span>
            </div>

            <h1 className="text-2xl font-bold text-center text-slate-900 dark:text-white tracking-tight mb-2.5">
              Record not found
            </h1>
            <p className="text-sm text-center text-slate-500 dark:text-slate-400 leading-relaxed mb-6">
              The item you&apos;re looking for doesn&apos;t exist or may have been deleted. It may have been moved or removed by an administrator.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Link
                href="/admin"
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold text-xs bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                <LayoutDashboard className="w-4 h-4" /> Go to Dashboard
              </Link>
              <button
                type="button"
                onClick={() => window.history.back()}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> Go back
              </button>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg px-4 py-3.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60">
            <Info className="w-4 h-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <div>
              <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-0.5">Tip</p>
              <p className="text-xs text-blue-700 dark:text-blue-400/90 leading-relaxed">
                If you believe this record should exist, contact your administrator or check if it was recently archived.
              </p>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
            © 2026 GasAgency Enterprise Platform · Record Not Found
          </p>
        </div>
      </div>
    </div>
  );
}
