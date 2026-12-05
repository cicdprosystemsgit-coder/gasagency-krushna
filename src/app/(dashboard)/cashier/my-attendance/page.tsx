import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getMyAttendanceHistory } from "@/app/actions/attendance";
import { AttendanceCalendar } from "@/components/attendance/AttendanceCalendar";

export default async function CashierAttendancePage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("myAttendance");
  const session = await getSession();
  if (!session || session.role !== "CASHIER" || !session.agencyId) {
    redirect("/login");
  }

  const now = new Date();
  const history = await getMyAttendanceHistory(now.getMonth() + 1, now.getFullYear());

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[17px] font-semibold tracking-tight text-zinc-900">
          My Attendance
        </h1>
        <p className="text-[13px] mt-0.5 text-zinc-500">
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

