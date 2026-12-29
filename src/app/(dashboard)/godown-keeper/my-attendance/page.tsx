import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getMyAttendanceHistory } from "@/app/actions/attendance";
import { AttendanceCalendar } from "@/components/attendance/AttendanceCalendar";

export default async function MyAttendancePage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("myAttendance");
  const session = await getSession();
  if (!session || !session.agencyId) {
    redirect("/login");
  }

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const history = await getMyAttendanceHistory(currentMonth, currentYear);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5">
        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
          My Attendance
        </h1>
        <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
          Track your monthly clock-in history and request corrections.
        </p>
      </div>

      <AttendanceCalendar
        initialRecords={history.data ?? []}
        userId={session.userId}
      />
    </div>
  );
}
