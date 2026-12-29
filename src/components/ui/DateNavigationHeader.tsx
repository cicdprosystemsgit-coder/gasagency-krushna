"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CalendarPicker } from "./CalendarPicker";
import {
  addDays,
  subDays,
  format,
  parseISO,
  startOfDay,
  isAfter,
  isBefore,
  isToday,
  isValid,
} from "date-fns";

interface DateNavigationHeaderProps {
  selectedDate: string; // YYYY-MM-DD
  onChange?: (date: string) => void;
  allowFuture?: boolean;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
}

/**
 * Unified Admin ERP date navigator: [ < | 📅 13 Dec 2026 ▾ | > ] + Today pill.
 * Blocks dates after today by default unless allowFuture is explicitly true.
 */
export function DateNavigationHeader({
  selectedDate,
  onChange,
  allowFuture = false,
  minDate,
  maxDate,
}: DateNavigationHeaderProps) {
  const router = useRouter();
  const todayDate = startOfDay(new Date());
  const todayStr = format(todayDate, "yyyy-MM-dd");

  const parsedMin = minDate && isValid(parseISO(minDate)) ? startOfDay(parseISO(minDate)) : null;
  const parsedMax = maxDate && isValid(parseISO(maxDate)) ? startOfDay(parseISO(maxDate)) : null;
  const effectiveMaxDate = !allowFuture
    ? parsedMax && isBefore(parsedMax, todayDate)
      ? parsedMax
      : todayDate
    : parsedMax;

  const parsed = selectedDate ? parseISO(selectedDate) : todayDate;
  const rawDateObj = isValid(parsed) ? startOfDay(parsed) : todayDate;
  const dateObj =
    effectiveMaxDate && isAfter(rawDateObj, effectiveMaxDate)
      ? effectiveMaxDate
      : parsedMin && isBefore(rawDateObj, parsedMin)
        ? parsedMin
        : rawDateObj;

  const selectedStr = format(dateObj, "yyyy-MM-dd");

  const handleDateChange = (newDate: string) => {
    if (!newDate) return;
    const parsedNext = parseISO(newDate);
    if (!isValid(parsedNext)) return;
    const normalizedNext = startOfDay(parsedNext);
    if (effectiveMaxDate && isAfter(normalizedNext, effectiveMaxDate)) return;
    if (parsedMin && isBefore(normalizedNext, parsedMin)) return;

    const finalStr = format(normalizedNext, "yyyy-MM-dd");
    if (onChange) {
      onChange(finalStr);
    } else {
      router.push(`?date=${finalStr}`);
    }
  };

  const canGoPrev = !parsedMin || isAfter(dateObj, parsedMin);
  const canGoNext = !effectiveMaxDate || isBefore(dateObj, effectiveMaxDate);

  const handlePrevDay = () => {
    if (!canGoPrev) return;
    handleDateChange(format(subDays(dateObj, 1), "yyyy-MM-dd"));
  };

  const handleNextDay = () => {
    if (!canGoNext) return;
    handleDateChange(format(addDays(dateObj, 1), "yyyy-MM-dd"));
  };

  const handleToday = () => {
    handleDateChange(todayStr);
  };

  const todaySelected = isToday(dateObj);
  const isTodayBlocked =
    (effectiveMaxDate ? isAfter(todayDate, effectiveMaxDate) : false) ||
    (parsedMin ? isBefore(todayDate, parsedMin) : false);

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap max-w-full">
      {/* Compact Unified Capsule: < [Date Picker] > */}
      <div className="inline-flex items-center h-9 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md p-0.5 shadow-2xs max-w-full">
        <button
          type="button"
          onClick={handlePrevDay}
          disabled={!canGoPrev}
          aria-label="Previous day"
          className="h-7 w-7 sm:w-8 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-600 dark:text-slate-300 transition cursor-pointer border-0 bg-transparent flex items-center justify-center shrink-0 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <CalendarPicker
          value={selectedStr}
          onChange={handleDateChange}
          align="right"
          allowFuture={allowFuture}
          minDate={minDate}
          maxDate={maxDate}
          clearable={false}
          buttonClassName="h-7 border-0 shadow-none bg-transparent dark:bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md px-2 sm:px-2.5 min-w-[122px] sm:min-w-[136px] focus:ring-0"
        />

        <button
          type="button"
          onClick={handleNextDay}
          disabled={!canGoNext}
          aria-label="Next day"
          className="h-7 w-7 sm:w-8 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-600 dark:text-slate-300 transition cursor-pointer border-0 bg-transparent flex items-center justify-center shrink-0 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Today Pill */}
      <button
        type="button"
        onClick={handleToday}
        disabled={isTodayBlocked}
        className={`h-9 px-3 rounded-md text-xs font-semibold border transition cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed ${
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
