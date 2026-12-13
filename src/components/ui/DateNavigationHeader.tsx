"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CalendarPicker } from "./CalendarPicker";
import {
  addDays,
  subDays,
  format,
  parseISO,
  isToday,
  isValid,
} from "date-fns";

interface DateNavigationHeaderProps {
  selectedDate: string; // YYYY-MM-DD
  onChange?: (date: string) => void;
}

/**
 * Simple, mobile-friendly date navigator: [ < | 📅 13 Dec 2026 ▾ | > ] + Today pill.
 * Month/Year selection sits cleanly inside the CalendarPicker popover so the bar fits
 * on small mobile viewports and at any browser zoom level without wrapping or clipping.
 */
export function DateNavigationHeader({ selectedDate, onChange }: DateNavigationHeaderProps) {
  const router = useRouter();
  const parsed = selectedDate ? parseISO(selectedDate) : new Date();
  const dateObj = isValid(parsed) ? parsed : new Date();

  const handleDateChange = (newDate: string) => {
    if (!newDate) return;
    if (onChange) {
      onChange(newDate);
    } else {
      router.push(`?date=${newDate}`);
    }
  };

  const handlePrevDay = () => {
    handleDateChange(format(subDays(dateObj, 1), "yyyy-MM-dd"));
  };

  const handleNextDay = () => {
    handleDateChange(format(addDays(dateObj, 1), "yyyy-MM-dd"));
  };

  const handleToday = () => {
    handleDateChange(format(new Date(), "yyyy-MM-dd"));
  };

  const todaySelected = isToday(dateObj);

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap max-w-full">
      {/* Compact Unified Capsule: < [Date Picker] > */}
      <div className="inline-flex items-center h-9 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 shadow-2xs max-w-full">
        <button
          type="button"
          onClick={handlePrevDay}
          aria-label="Previous day"
          className="h-7 w-7 sm:w-8 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition cursor-pointer border-0 bg-transparent flex items-center justify-center shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <CalendarPicker
          value={format(dateObj, "yyyy-MM-dd")}
          onChange={handleDateChange}
          align="right"
          buttonClassName="h-7 border-0 shadow-none bg-transparent dark:bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg px-2 sm:px-2.5 min-w-[122px] sm:min-w-[136px] focus:ring-0"
        />

        <button
          type="button"
          onClick={handleNextDay}
          aria-label="Next day"
          className="h-7 w-7 sm:w-8 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition cursor-pointer border-0 bg-transparent flex items-center justify-center shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Today Pill */}
      <button
        type="button"
        onClick={handleToday}
        className={`h-9 px-3 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
          todaySelected
            ? "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30"
            : "bg-white dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        }`}
      >
        Today
      </button>
    </div>
  );
}
