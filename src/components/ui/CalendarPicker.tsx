"use client";

import { useState, useRef, useEffect } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  startOfWeek,
  endOfWeek,
  parseISO,
  isValid,
} from "date-fns";
import { cn } from "@/lib/utils";

interface CalendarPickerProps {
  value: string; // YYYY-MM-DD
  onChange: (date: string) => void;
  className?: string;
  buttonClassName?: string;
  align?: "left" | "right";
  placeholder?: string;
}

type PopoverMode = "modal" | "left" | "right";

export function CalendarPicker({
  value,
  onChange,
  className,
  buttonClassName,
  align = "left",
  placeholder = "Select Date",
}: CalendarPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [popoverMode, setPopoverMode] = useState<PopoverMode>(align);
  const containerRef = useRef<HTMLDivElement>(null);

  const initialDate = value && isValid(parseISO(value)) ? parseISO(value) : new Date();
  const [currentMonth, setCurrentMonth] = useState<Date>(initialDate);

  const computePopoverMode = () => {
    if (typeof window === "undefined") return align;
    const vw = window.innerWidth;
    if (vw < 640 || !containerRef.current) return "modal";
    const rect = containerRef.current.getBoundingClientRect();
    const popW = 290;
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
      const parsed = value && isValid(parseISO(value)) ? parseISO(value) : new Date();
      setCurrentMonth(parsed);
      setPopoverMode(computePopoverMode());
    }
    setIsOpen((prev) => !prev);
  };

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentMonth(subMonths(currentMonth, 1));
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentMonth(addMonths(currentMonth, 1));
  };

  const handleDateSelect = (date: Date) => {
    onChange(format(date, "yyyy-MM-dd"));
    setIsOpen(false);
  };

  const selectedDate = value && isValid(parseISO(value)) ? parseISO(value) : null;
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
  const currentYear = new Date().getFullYear();

  const displayLabel = () => {
    if (!value) return placeholder;
    const date = parseISO(value);
    if (!isValid(date)) return placeholder;
    return format(date, "dd MMM yyyy");
  };

  return (
    <div className={cn("relative inline-block text-left max-w-full", className)} ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        className={cn(
          "inline-flex items-center justify-between w-full h-9 gap-1.5 px-2.5 sm:px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-150 cursor-pointer whitespace-nowrap",
          buttonClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0">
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
              "rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 shadow-2xl shadow-slate-900/15 dark:shadow-black/60 p-3.5 animate-in fade-in duration-150",
              popoverMode === "modal"
                ? "fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[120] w-[calc(100vw-24px)] max-w-[310px]"
                : cn(
                    "absolute z-[90] mt-1.5 w-[288px]",
                    popoverMode === "right" ? "right-0" : "left-0"
                  )
            )}
          >
            {/* Compact Month & Year Header */}
            <div className="flex items-center justify-between gap-1.5 mb-3">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1 min-w-0">
                <select
                  value={currentMonth.getMonth()}
                  onChange={(e) => {
                    const next = new Date(currentMonth);
                    next.setMonth(parseInt(e.target.value, 10));
                    setCurrentMonth(next);
                  }}
                  aria-label="Calendar month"
                  className="h-7 px-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-100/80 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg outline-none cursor-pointer"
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
                    const next = new Date(currentMonth);
                    next.setFullYear(parseInt(e.target.value, 10));
                    setCurrentMonth(next);
                  }}
                  aria-label="Calendar year"
                  className="h-7 px-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-100/80 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg outline-none cursor-pointer"
                >
                  {Array.from({ length: 21 }, (_, i) => {
                    const y = currentYear - 10 + i;
                    return (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    );
                  })}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Labels */}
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

            {/* Days Grid */}
            <div className="space-y-1">
              {weeks.map((week, weekIdx) => (
                <div key={weekIdx} className="grid grid-cols-7 gap-1">
                  {week.map((day, dayIdx) => {
                    const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
                    const isCurrentMonth =
                      format(day, "yyyy-MM") === format(currentMonth, "yyyy-MM");
                    const isToday = isSameDay(day, new Date());

                    return (
                      <button
                        key={dayIdx}
                        type="button"
                        onClick={() => {
                          if (isCurrentMonth) handleDateSelect(day);
                        }}
                        className={cn(
                          "w-8 h-8 mx-auto flex items-center justify-center text-xs rounded-lg font-medium transition flex-shrink-0",
                          isCurrentMonth && "cursor-pointer",
                          !isCurrentMonth &&
                            "text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40",
                          isCurrentMonth &&
                            !isSelected &&
                            "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
                          isToday &&
                            !isSelected &&
                            "border border-blue-300 dark:border-blue-500/40 bg-blue-50/50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold",
                          isSelected &&
                            "bg-blue-600 text-white font-semibold hover:bg-blue-700 shadow-xs"
                        )}
                      >
                        {format(day, "d")}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Footer Actions */}
            <div className="flex justify-between items-center border-t border-slate-100 dark:border-slate-800 pt-2.5 mt-2.5">
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setIsOpen(false);
                }}
                className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white bg-transparent border-0 cursor-pointer py-1 px-1.5"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(format(new Date(), "yyyy-MM-dd"));
                  setIsOpen(false);
                }}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-transparent border-0 cursor-pointer py-1 px-2"
              >
                Today
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
