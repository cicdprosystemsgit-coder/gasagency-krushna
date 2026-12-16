"use client";

import { useState, useEffect, startTransition } from "react";
import { ChevronLeft, ChevronRight, Calendar, AlertCircle, FileText, CheckCircle2 } from "lucide-react";
import { getMyAttendanceHistory, submitRegularizationRequest } from "@/app/actions/attendance";
import { StreakBadge } from "./StreakBadge";

type AttendanceRecord = {
  id: string;
  date: Date | string;
  punchIn: Date | string | null;
  punchOut: Date | string | null;
  status: string;
  notes: string | null;
};

interface Props {
  initialRecords: AttendanceRecord[];
  userId: string;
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

export function AttendanceCalendar({ initialRecords, userId }: Props) {
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [records, setRecords] = useState<AttendanceRecord[]>(initialRecords);
  const [selectedDay, setSelectedDay] = useState<{ day: number; record: AttendanceRecord | null } | null>(null);
  
  // Regularization Modal states
  const [showRegModal, setShowRegModal] = useState(false);
  const [regReason, setRegReason] = useState("");
  const [regInTime, setRegInTime] = useState("");
  const [regOutTime, setRegOutTime] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();

  // Load records on month/year changes
  useEffect(() => {
    const loadHistory = async () => {
      const res = await getMyAttendanceHistory(currentMonth + 1, currentYear);
      if (res.data) {
        setRecords(res.data as any[]);
      }
    };
    loadHistory();
  }, [currentMonth, currentYear]);

  const now = new Date();
  const isAtCurrentMonth =
    currentYear > now.getFullYear() ||
    (currentYear === now.getFullYear() && currentMonth >= now.getMonth());

  // Navigate Months
  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
    setSelectedDay(null);
  };

  const handleNextMonth = () => {
    if (isAtCurrentMonth) return;
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
    setSelectedDay(null);
  };

  const handleCurrentMonth = () => {
    const today = new Date();
    setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDay(null);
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
    
    // We adjust firstDay to match Monday start if desired, but default Sunday start is simpler:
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

  // Find attendance record for a specific day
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

  const isTodayPendingPunch =
    !records.some((r) => {
      const recDate = new Date(r.date);
      const now = new Date();
      return (
        recDate.getDate() === now.getDate() &&
        recDate.getMonth() === now.getMonth() &&
        recDate.getFullYear() === now.getFullYear()
      );
    }) &&
    currentMonth === new Date().getMonth() &&
    currentYear === new Date().getFullYear();

  // Compute stats
  const presentCount = records.filter((r) => r.status === "PRESENT").length;
  const absentCount =
    records.filter((r) => r.status === "ABSENT").length + (isTodayPendingPunch ? 1 : 0);
  const leaveCount = records.filter((r) => r.status === "ON_LEAVE").length;
  const halfDayCount = records.filter((r) => r.status === "HALF_DAY").length;

  const handleRegSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDay) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(false);

    const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-${String(selectedDay.day).padStart(2, "0")}`;
    const punchInDateTime = regInTime ? `${dateStr}T${regInTime}:00` : undefined;
    const punchOutDateTime = regOutTime ? `${dateStr}T${regOutTime}:00` : undefined;

    const res = await submitRegularizationRequest({
      date: dateStr,
      reason: regReason,
      requestedPunchIn: punchInDateTime,
      requestedPunchOut: punchOutDateTime,
    });

    setIsSubmitting(false);
    if (res.error) {
      setSubmitError(res.error);
    } else {
      setSubmitSuccess(true);
      setRegReason("");
      setRegInTime("");
      setRegOutTime("");
      setTimeout(() => {
        setShowRegModal(false);
        setSubmitSuccess(false);
      }, 2000);
    }
  };

  const getStreakInfo = () => {
    const sorted = [...records].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    let currentStreak = 0;
    let absenteeCount = 0;
    for (const r of sorted) {
      if (r.status === "PRESENT") {
        currentStreak++;
      } else if (r.status === "ABSENT") {
        currentStreak = 0;
        absenteeCount++;
      }
    }
    const perfectMonth = records.length > 0 && absenteeCount === 0;
    return { streak: currentStreak, perfectMonth, absenteeCount };
  };

  return (
    <div className="space-y-5">
      {/* Month Navigation & Stats Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 justify-between md:justify-start flex-wrap">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {MONTHS[currentMonth]} {currentYear}
            </h2>
            <StreakBadge {...getStreakInfo()} />
          </div>
          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center h-9 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="h-7 w-7 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-600 dark:text-slate-300 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                disabled={isAtCurrentMonth}
                aria-label="Next month"
                className="h-7 w-7 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-600 dark:text-slate-300 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                <ChevronRight className="w-4 h-4" />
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
        
        {/* Compact stats pill list */}
        <div className="flex flex-wrap gap-2 text-xs font-mono tabular-nums">
          <div className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800/60">
            Present: {presentCount}
          </div>
          <div className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 font-semibold border border-amber-200 dark:border-amber-800/60">
            Half Day: {halfDayCount}
          </div>
          <div className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-semibold border border-rose-200 dark:border-rose-800/60">
            Absent: {absentCount}
          </div>
          <div className="px-2.5 py-1 rounded-md bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 font-semibold border border-sky-200 dark:border-sky-800/60">
            Leave: {leaveCount}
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

        {/* Selected Day Details / Regularization Trigger */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4 border-b border-slate-200 dark:border-slate-800 pb-2.5 flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              Day Details
            </h3>
            
            {selectedDay ? (
              <div className="space-y-4">
                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Selected Date</label>
                  <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {selectedDay.day} {MONTHS[currentMonth]} {currentYear}
                  </p>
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
                    <p className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {new Date(selectedDay.record.punchIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                )}

                {selectedDay.record?.punchOut && (
                  <div>
                    <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Punch Out</label>
                    <p className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {new Date(selectedDay.record.punchOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                )}

                {selectedDay.record?.notes && (
                  <div>
                    <label className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">Notes</label>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{selectedDay.record.notes}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 dark:text-slate-500 italic">Select a day from the calendar to view full log details or request corrections.</p>
            )}
          </div>

          {selectedDay && (
            <button
              onClick={() => setShowRegModal(true)}
              className="mt-6 w-full py-2 px-3 rounded-md border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 transition text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <AlertCircle className="w-4 h-4" />
              Request Correction / Regularization
            </button>
          )}
        </div>
      </div>

      {/* Regularization Modal */}
      {showRegModal && selectedDay && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] rounded-lg max-w-md w-full p-5 sm:p-6 border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1">Request Regularization</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-mono tabular-nums">
              Submit correction request for {selectedDay.day} {MONTHS[currentMonth]} {currentYear}
            </p>

            <form onSubmit={handleRegSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Reason for request</label>
                <textarea
                  required
                  value={regReason}
                  onChange={(e) => setRegReason(e.target.value)}
                  placeholder="e.g. Forgot to punch out / Device battery died..."
                  className="w-full p-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Requested In Time</label>
                  <input
                    type="time"
                    value={regInTime}
                    onChange={(e) => setRegInTime(e.target.value)}
                    className="w-full p-2 text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Requested Out Time</label>
                  <input
                    type="time"
                    value={regOutTime}
                    onChange={(e) => setRegOutTime(e.target.value)}
                    className="w-full p-2 text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {submitError && (
                <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                  {submitError}
                </div>
              )}

              {submitSuccess && (
                <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Request submitted successfully!
                </div>
              )}

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowRegModal(false)}
                  className="py-2 px-4 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="py-2 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
