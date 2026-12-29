"use client";

import { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Calendar, Edit3, CheckCircle2 } from "lucide-react";
import { getAttendanceSummary, markAttendance } from "@/app/actions/attendance";

type Employee = { id: string; name: string; role: string };
type AttendanceRecord = {
  id: string;
  employeeId: string;
  date: Date | string;
  punchIn: Date | string | null;
  punchOut: Date | string | null;
  status: string;
  notes: string | null;
};

interface Props {
  employees: Employee[];
  initialRecords: AttendanceRecord[];
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const STATUS_STYLING: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  PRESENT: { bg: "bg-emerald-50 hover:bg-emerald-100/70 border-emerald-200 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50 dark:border-emerald-800/60", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500", label: "Present" },
  ABSENT: { bg: "bg-rose-50 hover:bg-rose-100/70 border-rose-200 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 dark:border-rose-800/60", text: "text-rose-700 dark:text-rose-300", dot: "bg-rose-500", label: "Absent" },
  HALF_DAY: { bg: "bg-amber-50 hover:bg-amber-100/70 border-amber-200 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 dark:border-amber-800/60", text: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500", label: "Half Day" },
  ON_LEAVE: { bg: "bg-sky-50 hover:bg-sky-100/70 border-sky-200 dark:bg-sky-950/30 dark:hover:bg-sky-950/50 dark:border-sky-800/60", text: "text-sky-700 dark:text-sky-300", dot: "bg-sky-500", label: "On Leave" },
  HOLIDAY: { bg: "bg-violet-50 hover:bg-violet-100/70 border-violet-200 dark:bg-violet-950/30 dark:hover:bg-violet-950/50 dark:border-violet-800/60", text: "text-violet-700 dark:text-violet-300", dot: "bg-violet-500", label: "Holiday" },
};

export function AttendanceCalendarAdmin({ employees, initialRecords }: Props) {
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(employees[0]?.id || "");
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [records, setRecords] = useState<AttendanceRecord[]>(initialRecords);
  const [selectedDay, setSelectedDay] = useState<{ day: number; record: AttendanceRecord | null } | null>(null);

  // Edit status state
  const [editMode, setEditMode] = useState(false);
  const [newStatus, setNewStatus] = useState("PRESENT");
  const [newNotes, setNewNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();

  // Load records for employee/month
  useEffect(() => {
    const loadHistory = async () => {
      const res = await getAttendanceSummary(currentMonth + 1, currentYear);
      if (res.data) {
        // Filter for selected employee only
        const filtered = (res.data as any[]).filter(r => r.employeeId === selectedEmployeeId);
        setRecords(filtered);
      }
    };
    if (selectedEmployeeId) {
      loadHistory();
    }
  }, [selectedEmployeeId, currentMonth, currentYear]);

  const now = new Date();
  const isAtCurrentMonth =
    currentYear > now.getFullYear() ||
    (currentYear === now.getFullYear() && currentMonth >= now.getMonth());

  // Navigate Months
  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
    setSelectedDay(null);
    setEditMode(false);
  };

  const handleNextMonth = () => {
    if (isAtCurrentMonth) return;
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
    setSelectedDay(null);
    setEditMode(false);
  };

  const handleCurrentMonth = () => {
    const today = new Date();
    setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDay(null);
    setEditMode(false);
  };

  const isFutureDay = (day: number | null): boolean => {
    if (!day) return false;
    return (
      currentYear > now.getFullYear() ||
      (currentYear === now.getFullYear() &&
        (currentMonth > now.getMonth() ||
          (currentMonth === now.getMonth() && day > now.getDate())))
    );
  };

  // Generate calendar days
  const getDaysInMonth = () => {
    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const totalDays = new Date(currentYear, currentMonth + 1, 0).getDate();
    
    const days = [];
    for (let i = 0; i < firstDay; i++) {
      days.push(null);
    }
    for (let d = 1; d <= totalDays; d++) {
      days.push(d);
    }
    return days;
  };

  const calendarDays = getDaysInMonth();

  const getRecordForDay = (day: number | null): AttendanceRecord | null => {
    if (!day) return null;
    const match = records.find(r => {
      const recDate = new Date(r.date);
      return recDate.getDate() === day &&
             recDate.getMonth() === currentMonth &&
             recDate.getFullYear() === currentYear;
    });
    return match || null;
  };

  const isToday = (day: number | null): boolean => {
    if (!day) return false;
    const now = new Date();
    return (
      day === now.getDate() &&
      currentMonth === now.getMonth() &&
      currentYear === now.getFullYear()
    );
  };

  const handleUpdateStatus = async () => {
    if (!selectedDay || !selectedEmployeeId) return;
    setLoading(true);
    setMsg(null);

    const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-${String(selectedDay.day).padStart(2, "0")}`;
    const res = await markAttendance({
      employeeId: selectedEmployeeId,
      date: dateStr,
      status: newStatus,
      notes: newNotes,
    });

    setLoading(false);
    if (res.error) {
      setMsg(res.error);
    } else {
      setMsg("Saved successfully!");
      setEditMode(false);
      // Update local state
      const updatedRecord = res.attendance as AttendanceRecord;
      setRecords(prev => {
        const idx = prev.findIndex(r => {
          const d = new Date(r.date);
          return d.getDate() === selectedDay.day && d.getMonth() === currentMonth && d.getFullYear() === currentYear;
        });
        if (idx > -1) {
          const next = [...prev];
          next[idx] = updatedRecord;
          return next;
        }
        return [...prev, updatedRecord];
      });
      setSelectedDay({ day: selectedDay.day, record: updatedRecord });
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls & Nav */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={selectedEmployeeId}
            onChange={(e) => {
              setSelectedEmployeeId(e.target.value);
              setSelectedDay(null);
              setEditMode(false);
            }}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-semibold focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {employees.map(emp => (
              <option key={emp.id} value={emp.id}>{emp.name} ({emp.role.replace(/_/g, " ")})</option>
            ))}
          </select>

          <div className="flex items-center gap-2 justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {MONTHS[currentMonth]} {currentYear}
            </h2>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center h-9 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="Previous month"
                  className="h-7 w-7 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-600 dark:text-slate-300 transition cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  disabled={isAtCurrentMonth}
                  aria-label="Next month"
                  className="h-7 w-7 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-600 dark:text-slate-300 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={handleCurrentMonth}
                className={`h-9 px-3 rounded-md text-xs font-semibold border transition cursor-pointer ${
                  isAtCurrentMonth
                    ? "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30"
                    : "bg-white dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                Today
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Calendar Grid */}
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5">
          <div className="grid grid-cols-7 gap-1 text-center font-semibold text-[11px] text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wider">
            <div>Sun</div>
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {calendarDays.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="h-16 bg-slate-50/70 dark:bg-slate-900/40 rounded-md border border-slate-100 dark:border-slate-800/60" />;
              }

              const rec = getRecordForDay(day);
              const isCurrentDay = isToday(day);
              const futureDay = isFutureDay(day);
              const effectiveStatus = futureDay ? null : rec?.status || (isCurrentDay ? "ABSENT" : null);
              const styling = effectiveStatus ? STATUS_STYLING[effectiveStatus] : null;

              return (
                <button
                  key={`day-${day}`}
                  type="button"
                  disabled={futureDay}
                  aria-disabled={futureDay}
                  onClick={() => {
                    if (futureDay) return;
                    setSelectedDay({ day, record: rec });
                    setEditMode(false);
                    if (rec) {
                      setNewStatus(rec.status);
                      setNewNotes(rec.notes || "");
                    } else {
                      setNewStatus(isCurrentDay ? "ABSENT" : "PRESENT");
                      setNewNotes("");
                    }
                  }}
                  className={`h-16 rounded-md border flex flex-col items-start p-2 transition-all relative ${
                    futureDay
                      ? "bg-slate-50/60 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800/60 opacity-40 cursor-not-allowed"
                      : `${styling?.bg || "bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/80 border-slate-200 dark:border-slate-800"} cursor-pointer`
                  } ${selectedDay?.day === day && !futureDay ? "ring-2 ring-blue-500/60" : ""}`}
                >
                  <span className={`text-xs font-mono tabular-nums font-bold ${futureDay ? "text-slate-300 dark:text-slate-600" : styling?.text || "text-slate-600 dark:text-slate-300"}`}>
                    {day}
                  </span>
                  {styling && !futureDay && (
                    <div className="mt-auto flex items-center gap-1 w-full">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styling.dot}`} />
                      <span className={`text-[10px] font-medium hidden sm:inline-block truncate ${styling.text}`}>
                        {rec ? styling.label : (isCurrentDay ? "Absent" : styling.label)}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Admin Detail Panel & Edit Box */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2.5 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              Day Logs (Admin)
            </h3>

            {selectedDay ? (
              !editMode ? (
                <div className="space-y-4">
                  <div>
                    <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Date</label>
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">{selectedDay.day} {MONTHS[currentMonth]} {currentYear}</p>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Status</label>
                    <p className="text-sm mt-1">
                      <span className={`inline-flex px-2 py-0.5 rounded-md border text-xs font-semibold ${
                        selectedDay.record
                          ? `${STATUS_STYLING[selectedDay.record.status]?.bg} ${STATUS_STYLING[selectedDay.record.status]?.text}`
                          : isToday(selectedDay.day)
                          ? "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}>
                        {selectedDay.record
                          ? STATUS_STYLING[selectedDay.record.status]?.label
                          : isToday(selectedDay.day)
                          ? "Absent (Pending Punch In)"
                          : "Not Marked / Absent"}
                      </span>
                    </p>
                  </div>
                  {selectedDay.record?.punchIn && (
                    <div>
                      <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Punch In</label>
                      <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                        {new Date(selectedDay.record.punchIn).toLocaleTimeString("en-IN")}
                      </p>
                    </div>
                  )}
                  {selectedDay.record?.punchOut && (
                    <div>
                      <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Punch Out</label>
                      <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                        {new Date(selectedDay.record.punchOut).toLocaleTimeString("en-IN")}
                      </p>
                    </div>
                  )}
                  {selectedDay.record?.notes && (
                    <div>
                      <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Notes</label>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{selectedDay.record.notes}</p>
                    </div>
                  )}
                  
                  <button
                    onClick={() => setEditMode(true)}
                    className="w-full py-2 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-xs font-semibold flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" /> Edit Day Log
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Mark Status</label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="w-full p-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      <option value="PRESENT">Present</option>
                      <option value="ABSENT">Absent</option>
                      <option value="HALF_DAY">Half Day</option>
                      <option value="ON_LEAVE">On Leave</option>
                      <option value="HOLIDAY">Holiday</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Add Note / Remark</label>
                    <textarea
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder="e.g. Approved leave request..."
                      className="w-full p-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      rows={3}
                    />
                  </div>

                  {msg && (
                    <div className="p-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-md flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> {msg}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      onClick={() => setEditMode(false)}
                      className="flex-1 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleUpdateStatus}
                      disabled={loading}
                      className="flex-1 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? "Saving..." : "Save Log"}
                    </button>
                  </div>
                </div>
              )
            ) : (
              <p className="text-xs text-slate-400 dark:text-slate-500 italic">Select a calendar day to view or edit log parameters.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
