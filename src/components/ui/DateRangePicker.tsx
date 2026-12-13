"use client";

import { useState, useRef, useEffect } from "react";
import { Calendar as CalendarIcon, ChevronDown, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  isAfter,
  isBefore,
  startOfWeek,
  endOfWeek,
  parseISO,
  isValid,
} from "date-fns";
import { cn } from "@/lib/utils";

interface DateRangePickerProps {
  dateFrom: string; // YYYY-MM-DD
  dateTo: string;   // YYYY-MM-DD
  onChange: (from: string, to: string) => void;
  className?: string;
  align?: "left" | "right";
}

type PopoverMode = "modal" | "left" | "right";

export function DateRangePicker({
  dateFrom,
  dateTo,
  onChange,
  className,
  align = "left",
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [popoverMode, setPopoverMode] = useState<PopoverMode>(align);
  const containerRef = useRef<HTMLDivElement>(null);

  const initialMonth = dateFrom && isValid(parseISO(dateFrom)) ? parseISO(dateFrom) : new Date();
  const [currentMonth, setCurrentMonth] = useState<Date>(initialMonth);

  const computePopoverMode = () => {
    if (typeof window === "undefined") return align;
    const vw = window.innerWidth;
    if (vw < 640 || !containerRef.current) return "modal";
    const rect = containerRef.current.getBoundingClientRect();
    const popW = 315;
    const canRight = rect.right - popW >= 12;
    const canLeft = rect.left + popW <= vw - 12;
    if (align === "right") {
      if (canRight) return "right";
      if (canLeft) return "left";
    } else {
      if (canLeft) return "left";
      if (canRight) return "right";
    }
    return "modal";
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleToggle = () => {
    if (!isOpen) {
      const parsed = dateFrom && isValid(parseISO(dateFrom)) ? parseISO(dateFrom) : new Date();
      setCurrentMonth(parsed);
      setPopoverMode(computePopoverMode());
    }
    setIsOpen((prev) => !prev);
  };

  const getPresetDates = (preset: "today" | "yesterday" | "7days" | "30days" | "month") => {
    const today = new Date();
    const tzOffset = today.getTimezoneOffset() * 60000;

    switch (preset) {
      case "today": {
        const localToday = new Date(today.getTime() - tzOffset);
        const dateStr = localToday.toISOString().slice(0, 10);
        return { from: dateStr, to: dateStr };
      }
      case "yesterday": {
        const yesterday = new Date(today.getTime() - tzOffset - 86400000);
        const dateStr = yesterday.toISOString().slice(0, 10);
        return { from: dateStr, to: dateStr };
      }
      case "7days": {
        const fromDate = new Date(today.getTime() - tzOffset - 6 * 86400000);
        const toDate = new Date(today.getTime() - tzOffset);
        return {
          from: fromDate.toISOString().slice(0, 10),
          to: toDate.toISOString().slice(0, 10),
        };
      }
      case "30days": {
        const fromDate = new Date(today.getTime() - tzOffset - 29 * 86400000);
        const toDate = new Date(today.getTime() - tzOffset);
        return {
          from: fromDate.toISOString().slice(0, 10),
          to: toDate.toISOString().slice(0, 10),
        };
      }
      case "month": {
        const startOfMonthDate = new Date(today.getFullYear(), today.getMonth(), 1);
        const startOfMonthLocal = new Date(startOfMonthDate.getTime() - tzOffset);
        const todayLocal = new Date(today.getTime() - tzOffset);
        return {
          from: startOfMonthLocal.toISOString().slice(0, 10),
          to: todayLocal.toISOString().slice(0, 10),
        };
      }
    }
  };

  const handlePreset = (preset: "today" | "yesterday" | "7days" | "30days" | "month") => {
    const { from, to } = getPresetDates(preset);
    onChange(from, to);
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange("", "");
    setIsOpen(false);
  };

  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return "";
    const date = parseISO(dateStr);
    if (!isValid(date)) return "";
    return format(date, "dd MMM yyyy");
  };

  const displayLabel = () => {
    if (!dateFrom && !dateTo) return "All Time";
    if (dateFrom && dateTo) {
      if (dateFrom === dateTo) return formatDateDisplay(dateFrom);
      return `${formatDateDisplay(dateFrom)} - ${formatDateDisplay(dateTo)}`;
    }
    if (dateFrom) return `From ${formatDateDisplay(dateFrom)}`;
    return `To ${formatDateDisplay(dateTo)}`;
  };

  const parsedFrom = dateFrom && isValid(parseISO(dateFrom)) ? parseISO(dateFrom) : null;
  const parsedTo = dateTo && isValid(parseISO(dateTo)) ? parseISO(dateTo) : null;

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });

  const days = eachDayOfInterval({ start: startDate, end: endDate });
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  const weekDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const handleDateClick = (day: Date) => {
    const clickedStr = format(day, "yyyy-MM-dd");

    if (!dateFrom || (dateFrom && dateTo)) {
      onChange(clickedStr, "");
    } else {
      const fromDate = parseISO(dateFrom);
      if (isBefore(day, fromDate)) {
        onChange(clickedStr, "");
      } else {
        onChange(dateFrom, clickedStr);
      }
    }
  };

  return (
    <div className={cn("relative inline-block text-left max-w-full", className)} ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        className="inline-flex items-center justify-between w-full h-9 gap-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-150 cursor-pointer min-w-[168px] whitespace-nowrap"
      >
        <span className="flex items-center gap-2 min-w-0">
          <CalendarIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
          <span className="truncate">{displayLabel()}</span>
        </span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-slate-400 flex-shrink-0 transition-transform duration-150",
            isOpen && "rotate-180"
          )}
        />
      </button>

      {isOpen && (
        <>
          {popoverMode === "modal" && (
            <div
              className="fixed inset-0 z-[115] bg-slate-950/45 backdrop-blur-[2px]"
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />
          )}

          <div
            className={cn(
              "rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 shadow-2xl shadow-slate-900/15 dark:shadow-black/60 p-4 animate-in fade-in duration-150 max-h-[85vh] overflow-y-auto",
              popoverMode === "modal"
                ? "fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[120] w-[calc(100vw-24px)] max-w-[320px]"
                : cn(
                    "absolute z-[90] mt-1.5 w-[310px]",
                    popoverMode === "right" ? "right-0" : "left-0"
                  )
            )}
          >
            {/* Quick Presets */}
            <div className="mb-3">
              <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                Quick Presets
              </span>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { label: "Today", value: "today" },
                    { label: "Yesterday", value: "yesterday" },
                    { label: "Last 7 Days", value: "7days" },
                    { label: "Last 30 Days", value: "30days" },
                    { label: "This Month", value: "month" },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => handlePreset(preset.value)}
                    className="px-2.5 py-1.5 text-left text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-500/15 rounded-lg transition cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 my-3" />

            {/* Calendar Picker View */}
            <div className="mb-3">
              <div className="flex items-center justify-between gap-1 mb-3 flex-wrap">
                <div className="flex items-center bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                    className="p-1 hover:bg-white dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 transition cursor-pointer border-0 bg-transparent"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentMonth(new Date())}
                    className="px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 rounded transition cursor-pointer"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                    className="p-1 hover:bg-white dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 transition cursor-pointer border-0 bg-transparent"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <select
                  value={currentMonth.getMonth()}
                  onChange={(e) => {
                    const newMonth = new Date(currentMonth);
                    newMonth.setMonth(parseInt(e.target.value, 10));
                    setCurrentMonth(newMonth);
                  }}
                  className="h-7 px-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none cursor-pointer focus:ring-1 focus:ring-blue-500"
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i}>
                      {format(new Date(2020, i, 1), "MMM")}
                    </option>
                  ))}
                </select>

                <select
                  value={currentMonth.getFullYear()}
                  onChange={(e) => {
                    const newYear = new Date(currentMonth);
                    newYear.setFullYear(parseInt(e.target.value, 10));
                    setCurrentMonth(newYear);
                  }}
                  className="h-7 px-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none cursor-pointer focus:ring-1 focus:ring-blue-500"
                >
                  {Array.from({ length: 21 }, (_, i) => {
                    const year = new Date().getFullYear() - 10 + i;
                    return (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-7 gap-1 mb-1.5">
                {weekDays.map((day) => (
                  <span
                    key={day}
                    className="h-6 flex items-center justify-center text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase"
                  >
                    {day}
                  </span>
                ))}
              </div>

              <div className="space-y-1">
                {weeks.map((week, weekIdx) => (
                  <div key={weekIdx} className="grid grid-cols-7 gap-1">
                    {week.map((day, dayIdx) => {
                      const isSelectedStart = parsedFrom ? isSameDay(day, parsedFrom) : false;
                      const isSelectedEnd = parsedTo ? isSameDay(day, parsedTo) : false;
                      const isWithinRange =
                        parsedFrom && parsedTo
                          ? isAfter(day, parsedFrom) && isBefore(day, parsedTo)
                          : false;
                      const isCurrentMonth =
                        format(day, "yyyy-MM") === format(currentMonth, "yyyy-MM");

                      return (
                        <button
                          key={dayIdx}
                          type="button"
                          onClick={() => {
                            if (isCurrentMonth) handleDateClick(day);
                          }}
                          className={cn(
                            "w-8 h-8 mx-auto flex items-center justify-center text-xs rounded-md font-medium transition flex-shrink-0",
                            isCurrentMonth && "cursor-pointer",
                            !isCurrentMonth &&
                              "text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40",
                            isCurrentMonth &&
                              "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
                            isWithinRange &&
                              "bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 rounded-none",
                            isSelectedStart &&
                              "bg-blue-600 text-white font-semibold rounded-l-md rounded-r-none hover:bg-blue-700",
                            isSelectedEnd &&
                              "bg-blue-600 text-white font-semibold rounded-r-md rounded-l-none hover:bg-blue-700",
                            isSelectedStart && !parsedTo && "rounded-md"
                          )}
                        >
                          {format(day, "d")}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 my-3" />

            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={handleClear}
                className="text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white flex items-center gap-1 cursor-pointer bg-transparent border-0"
              >
                <RefreshCw className="w-3 h-3" /> Reset Filter
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition cursor-pointer border-0"
              >
                Apply
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
