"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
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
  startOfDay,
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
  allowFuture?: boolean;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
  clearable?: boolean;
  disabled?: boolean;
}

type PopoverLayout =
  | { mode: "modal" }
  | { mode: "fixed"; top: number; left: number };

const POPOVER_WIDTH = 292;
const POPOVER_ESTIMATED_HEIGHT = 340;

export function CalendarPicker({
  value,
  onChange,
  className,
  buttonClassName,
  align = "left",
  placeholder = "Select Date",
  allowFuture = false,
  minDate,
  maxDate,
  clearable = true,
  disabled = false,
}: CalendarPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [layout, setLayout] = useState<PopoverLayout>({ mode: "modal" });
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const initialDate = value && isValid(parseISO(value)) ? parseISO(value) : new Date();
  const [currentMonth, setCurrentMonth] = useState<Date>(initialDate);

  const todayDate = startOfDay(new Date());
  const todayStr = format(todayDate, "yyyy-MM-dd");

  const parsedMin = minDate && isValid(parseISO(minDate)) ? startOfDay(parseISO(minDate)) : null;
  const parsedMax = maxDate && isValid(parseISO(maxDate)) ? startOfDay(parseISO(maxDate)) : null;
  const effectiveMinDate = parsedMin;
  const effectiveMaxDate = !allowFuture
    ? parsedMax && isBefore(parsedMax, todayDate)
      ? parsedMax
      : todayDate
    : parsedMax;

  const isDateBlocked = useCallback(
    (day: Date) => {
      const normalized = startOfDay(day);
      if (effectiveMaxDate && isAfter(normalized, effectiveMaxDate)) return true;
      if (effectiveMinDate && isBefore(normalized, effectiveMinDate)) return true;
      return false;
    },
    [effectiveMaxDate, effectiveMinDate]
  );

  const clampMonth = useCallback(
    (candidate: Date) => {
      const mStart = startOfMonth(candidate);
      if (effectiveMaxDate && isAfter(mStart, startOfMonth(effectiveMaxDate))) {
        return startOfMonth(effectiveMaxDate);
      }
      if (effectiveMinDate && isBefore(mStart, startOfMonth(effectiveMinDate))) {
        return startOfMonth(effectiveMinDate);
      }
      return mStart;
    },
    [effectiveMaxDate, effectiveMinDate]
  );

  const computeLayout = useCallback((): PopoverLayout => {
    if (typeof window === "undefined") return { mode: "modal" };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 640 || !containerRef.current) {
      return { mode: "modal" };
    }
    const rect = containerRef.current.getBoundingClientRect();
    let left = align === "right" ? rect.right - POPOVER_WIDTH : rect.left;
    if (left + POPOVER_WIDTH > vw - 12) {
      left = Math.max(12, vw - POPOVER_WIDTH - 12);
    }
    if (left < 12) {
      left = 12;
    }

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    let top = rect.bottom + 6;
    if (spaceBelow < POPOVER_ESTIMATED_HEIGHT && spaceAbove > spaceBelow) {
      top = Math.max(12, rect.top - POPOVER_ESTIMATED_HEIGHT - 6);
    } else if (top + POPOVER_ESTIMATED_HEIGHT > vh - 12) {
      top = Math.max(12, vh - POPOVER_ESTIMATED_HEIGHT - 12);
    }

    return { mode: "fixed", top, left };
  }, [align]);

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const inTrigger = containerRef.current?.contains(target);
      const inPopover = popoverRef.current?.contains(target);
      if (!inTrigger && !inPopover) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    function handleReposition() {
      setLayout(computeLayout());
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [isOpen, computeLayout]);

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) {
      const parsed = value && isValid(parseISO(value)) ? parseISO(value) : new Date();
      setCurrentMonth(clampMonth(parsed));
      setLayout(computeLayout());
    }
    setIsOpen((prev) => !prev);
  };

  const canGoPrevMonth =
    !effectiveMinDate || isAfter(startOfMonth(currentMonth), startOfMonth(effectiveMinDate));
  const canGoNextMonth =
    !effectiveMaxDate || isBefore(startOfMonth(currentMonth), startOfMonth(effectiveMaxDate));

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canGoPrevMonth) return;
    setCurrentMonth(clampMonth(subMonths(currentMonth, 1)));
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canGoNextMonth) return;
    setCurrentMonth(clampMonth(addMonths(currentMonth, 1)));
  };

  const handleDateSelect = (date: Date) => {
    if (isDateBlocked(date)) return;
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
  const currentYear = todayDate.getFullYear();
  const minYear = effectiveMinDate
    ? Math.min(effectiveMinDate.getFullYear(), currentMonth.getFullYear())
    : Math.min(currentYear - 10, currentMonth.getFullYear());
  const maxYear = effectiveMaxDate
    ? effectiveMaxDate.getFullYear()
    : Math.max(currentYear + 10, currentMonth.getFullYear());
  const yearOptions: number[] = [];
  for (let y = minYear; y <= maxYear; y++) {
    yearOptions.push(y);
  }

  const isTodayBlocked = isDateBlocked(todayDate);

  const displayLabel = () => {
    if (!value) return placeholder;
    const date = parseISO(value);
    if (!isValid(date)) return placeholder;
    return format(date, "dd MMM yyyy");
  };

  const popoverContent =
    isOpen && typeof document !== "undefined"
      ? createPortal(
          <>
            {layout.mode === "modal" && (
              <div
                className="fixed inset-0 z-[125] bg-slate-950/45 backdrop-blur-[2px]"
                onClick={() => setIsOpen(false)}
                aria-hidden="true"
              />
            )}

            <div
              ref={popoverRef}
              style={
                layout.mode === "fixed"
                  ? { top: `${layout.top}px`, left: `${layout.left}px`, width: `${POPOVER_WIDTH}px` }
                  : undefined
              }
              className={cn(
                "rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 shadow-xl p-3.5 animate-in fade-in duration-150",
                layout.mode === "modal"
                  ? "fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[130] w-[calc(100vw-24px)] max-w-[308px]"
                  : "fixed z-[130]"
              )}
            >
              {/* Month & Year Navigation Header */}
              <div className="flex items-center justify-between gap-1.5 mb-3">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  disabled={!canGoPrevMonth}
                  aria-label="Previous month"
                  className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200/80 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-slate-50 dark:disabled:hover:bg-slate-800/80"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-1 min-w-0">
                  <select
                    value={currentMonth.getMonth()}
                    onChange={(e) => {
                      const next = new Date(currentMonth.getFullYear(), parseInt(e.target.value, 10), 1);
                      setCurrentMonth(clampMonth(next));
                    }}
                    aria-label="Calendar month"
                    className="h-7 px-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md outline-none cursor-pointer focus:border-blue-600"
                  >
                    {Array.from({ length: 12 }, (_, monthIdx) => {
                      const monthTooLate =
                        effectiveMaxDate &&
                        (currentMonth.getFullYear() > effectiveMaxDate.getFullYear() ||
                          (currentMonth.getFullYear() === effectiveMaxDate.getFullYear() &&
                            monthIdx > effectiveMaxDate.getMonth()));
                      const monthTooEarly =
                        effectiveMinDate &&
                        (currentMonth.getFullYear() < effectiveMinDate.getFullYear() ||
                          (currentMonth.getFullYear() === effectiveMinDate.getFullYear() &&
                            monthIdx < effectiveMinDate.getMonth()));
                      return (
                        <option
                          key={monthIdx}
                          value={monthIdx}
                          disabled={Boolean(monthTooLate || monthTooEarly)}
                        >
                          {format(new Date(2020, monthIdx, 1), "MMM")}
                        </option>
                      );
                    })}
                  </select>
                  <select
                    value={currentMonth.getFullYear()}
                    onChange={(e) => {
                      const next = new Date(parseInt(e.target.value, 10), currentMonth.getMonth(), 1);
                      setCurrentMonth(clampMonth(next));
                    }}
                    aria-label="Calendar year"
                    className="h-7 px-2 text-xs font-semibold font-mono tabular-nums text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md outline-none cursor-pointer focus:border-blue-600"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleNextMonth}
                  disabled={!canGoNextMonth}
                  aria-label="Next month"
                  className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200/80 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-slate-50 dark:disabled:hover:bg-slate-800/80"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Weekday Labels */}
              <div className="grid grid-cols-7 gap-1 mb-1.5">
                {weekDays.map((day) => (
                  <span
                    key={day}
                    className="h-6 flex items-center justify-center text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider"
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
                      const isToday = isSameDay(day, todayDate);
                      const blocked = !isCurrentMonth || isDateBlocked(day);

                      return (
                        <button
                          key={dayIdx}
                          type="button"
                          disabled={blocked}
                          aria-disabled={blocked}
                          onClick={() => {
                            if (!blocked) handleDateSelect(day);
                          }}
                          className={cn(
                            "w-8 h-8 mx-auto flex items-center justify-center text-xs rounded-md font-mono tabular-nums font-medium transition flex-shrink-0",
                            !blocked && "cursor-pointer",
                            blocked &&
                              "text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-35",
                            !blocked &&
                              !isSelected &&
                              "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
                            isToday &&
                              !isSelected &&
                              !blocked &&
                              "border border-blue-300 dark:border-blue-500/40 bg-blue-50/70 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold",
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
                {clearable ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("");
                      setIsOpen(false);
                    }}
                    className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white bg-transparent border-0 cursor-pointer py-1 px-1.5 rounded-md"
                  >
                    Clear
                  </button>
                ) : (
                  <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {!allowFuture ? `Max: ${format(todayDate, "dd MMM")}` : ""}
                  </span>
                )}
                <button
                  type="button"
                  disabled={isTodayBlocked}
                  onClick={() => {
                    if (isTodayBlocked) return;
                    onChange(todayStr);
                    setIsOpen(false);
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-transparent border-0 cursor-pointer py-1 px-2 rounded-md disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  Today
                </button>
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <div className={cn("relative inline-block text-left max-w-full", className)} ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        disabled={disabled}
        className={cn(
          "inline-flex items-center justify-between w-full h-9 gap-1.5 px-2.5 sm:px-3 text-xs font-semibold font-mono tabular-nums text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 transition duration-150 cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed",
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

      {popoverContent}
    </div>
  );
}
