import Link from "next/link";
import { Users, Clock, AlertCircle, ArrowRight, ShieldCheck } from "lucide-react";

interface AttendanceSnapshot {
  total: number;
  present: number;
  absent: number;
  halfDay: number;
  onLeave: number;
  missing: string[];
  error?: string;
}

export function AdminAttendanceDashboardWidget({
  snapshot,
}: {
  snapshot: AttendanceSnapshot | { error: string } | undefined;
}) {
  if (!snapshot || "error" in snapshot) {
    return null;
  }

  const { total = 0, present = 0, absent = 0, halfDay = 0, onLeave = 0, missing = [] } = snapshot as AttendanceSnapshot;
  const punchPercentage = total > 0 ? Math.round((present / total) * 100) : 0;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Live Attendance
          </p>
        </div>
        <Link
          href="/admin/attendance"
          className="flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline transition-colors"
        >
          Manage <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      <div className="p-4 space-y-4">
        {/* Progress Bar */}
        <div>
          <div className="flex justify-between text-xs font-medium mb-1.5 text-slate-600 dark:text-slate-300">
            <span>Present Today</span>
            <span className="font-mono tabular-nums font-semibold">
              {present} / {total} ({punchPercentage}%)
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
            <div
              className="bg-emerald-500 h-2 rounded-full transition-all duration-500"
              style={{ width: `${punchPercentage}%` }}
            />
          </div>
        </div>

        {/* Status Pills */}
        <div className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 py-1.5 px-2 rounded-md">
            <p className="text-[10px] text-rose-500 dark:text-rose-400 uppercase font-medium">Absent</p>
            <p className="text-sm font-mono tabular-nums mt-0.5">{absent}</p>
          </div>
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-amber-700 dark:text-amber-300 py-1.5 px-2 rounded-md">
            <p className="text-[10px] text-amber-500 dark:text-amber-400 uppercase font-medium">Half Day</p>
            <p className="text-sm font-mono tabular-nums mt-0.5">{halfDay}</p>
          </div>
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 text-blue-700 dark:text-blue-300 py-1.5 px-2 rounded-md">
            <p className="text-[10px] text-blue-500 dark:text-blue-400 uppercase font-medium">Leave</p>
            <p className="text-sm font-mono tabular-nums mt-0.5">{onLeave}</p>
          </div>
        </div>

        {/* Missing / Unpunched Employees */}
        {missing.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
            <div className="flex items-center justify-between gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1.5">
              <div className="flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Not Punched In Yet ({missing.length})</span>
              </div>
              <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-1.5 py-0.5 rounded">
                Marked Absent
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {missing.slice(0, 5).map((name) => (
                <span
                  key={name}
                  className="text-[10px] px-2 py-0.5 rounded bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 font-medium"
                >
                  {name}
                </span>
              ))}
              {missing.length > 5 && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-medium">
                  +{missing.length - 5} more
                </span>
              )}
            </div>
          </div>
        )}

        {missing.length === 0 && total > 0 && (
          <div className="flex items-center gap-1.5 justify-center py-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-semibold bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 rounded-md">
            <ShieldCheck className="w-4 h-4" />
            <span>All employees accounted for today!</span>
          </div>
        )}
      </div>
    </div>
  );
}
