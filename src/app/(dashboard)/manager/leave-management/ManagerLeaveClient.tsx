"use client";

import { useState } from "react";
import { EmployeeLeaveClient, type LeaveRecord as EmpLeaveRecord } from "@/app/(dashboard)/staff/leave-management/EmployeeLeaveClient";
import { LeaveAdminClient, type LeaveRecord as AdminLeaveRecord, type EmployeeEntry } from "@/app/(dashboard)/admin/leave-management/LeaveAdminClient";
import { CalendarDays, Users } from "lucide-react";

interface ManagerLeaveClientProps {
  myLeaves: EmpLeaveRecord[];
  teamLeaves: AdminLeaveRecord[];
  employees: EmployeeEntry[];
  managerName: string;
  pendingTeam: number;
}

export function ManagerLeaveClient({
  myLeaves,
  teamLeaves,
  employees,
  managerName,
  pendingTeam,
}: ManagerLeaveClientProps) {
  const [activeTab, setActiveTab] = useState<"mine" | "team">("mine");

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Tab bar */}
      <div className="inline-flex flex-wrap gap-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 rounded-md w-fit">
        {[
          { key: "mine", label: "My Leave Requests", badge: 0, icon: <CalendarDays className="w-3.5 h-3.5" /> },
          { key: "team", label: "Team Leave Management", badge: pendingTeam, icon: <Users className="w-3.5 h-3.5" /> },
        ].map(({ key, label, badge, icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key as typeof activeTab)}
            className={`relative flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === key
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}>
            {icon}
            {label}
            {badge > 0 && (
              <span className="ml-1 inline-flex items-center justify-center px-1.5 py-0.5 bg-rose-500 text-white text-[10px] font-mono tabular-nums font-bold rounded-full leading-none">
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === "mine" && (
        <EmployeeLeaveClient
          initialLeaves={myLeaves}
          employeeName={managerName}
        />
      )}

      {activeTab === "team" && (
        <LeaveAdminClient
          initialLeaves={teamLeaves}
          employees={employees}
          role="MANAGER"
        />
      )}
    </div>
  );
}
