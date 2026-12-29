"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, ChevronDown, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import {
  format,
  addMonths,
  subMonths,
  subDays,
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

interface DateRangePickerProps {
  dateFrom: string; // YYYY-MM-DD
  dateTo: string;   // YYYY-MM-DD
  onChange: (from: string, to: string) => void;
  className?: string;
  align?: "left" | "right";
  allowFuture?: boolean;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
}

type PopoverLayout =
  | { mode: "modal" }
  | { mode: "fixed"; top: number; left: number };

const POPOVER_WIDTH = 312;
const POPOVER_ESTIMATED_HEIGHT = 480;

export function DateRangePicker({
  dateFrom,
  dateTo,
  onChange,
  className,
  align = "left",
  allowFuture = false,
  minDate,
  maxDate,
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [layout, setLayout] = useState<PopoverLayout>({ mode: "modal" });
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const initialMonth = dateFrom && isValid(parseISO(dateFrom)) ? parseISO(dateFrom) : new Date();
  const [currentMonth, setCurrentMonth] = useState<Date>(initialMonth);

  const todayDate = startOfDay(new Date());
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
    if (!isOpen) {
      const parsed = dateFrom && isValid(parseISO(dateFrom)) ? parseISO(dateFrom) : new Date();
      setCurrentMonth(clampMonth(parsed));
      setLayout(computeLayout());
    }
    setIsOpen((prev) => !prev);
  };

  const getPresetDates = (preset: "today" | "yesterday" | "7days" | "30days" | "month") => {
    const capEnd = effectiveMaxDate && isBefore(effectiveMaxDate, todayDate) ? effectiveMaxDate : todayDate;

    switch (preset) {
      case "today": {
        const str = format(capEnd, "yyyy-MM-dd");
        return { from: str, to: str };
      }
      case "yesterday": {
        const yStr = format(subDays(todayDate, 1), "yyyy-MM-dd");
        return { from: yStr, to: yStr };
      }
      case "7days": {
        return {
          from: format(subDays(capEnd, 6), "yyyy-MM-dd"),
          to: format(capEnd, "yyyy-MM-dd"),
        };
      }
      case "30days": {
        return {
          from: format(subDays(capEnd, 29), "yyyy-MM-dd"),
          to: format(capEnd, "yyyy-MM-dd"),
        };
      }
      case "month": {
        return {
          from: format(startOfMonth(capEnd), "yyyy-MM-dd"),
          to: format(capEnd, "yyyy-MM-dd"),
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

  const canGoPrevMonth =
    !effectiveMinDate || isAfter(startOfMonth(currentMonth), startOfMonth(effectiveMinDate));
  const canGoNextMonth =
    !effectiveMaxDate || isBefore(startOfMonth(currentMonth), startOfMonth(effectiveMaxDate));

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

  const handleDateClick = (day: Date) => {
    if (isDateBlocked(day)) return;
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
                "rounded-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 shadow-xl p-3.5 animate-in fade-in duration-150 max-h-[85vh] overflow-y-auto",
                layout.mode === "modal"
                  ? "fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[130] w-[calc(100vw-24px)] max-w-[320px]"
                  : "fixed z-[130]"
              )}
            >
              {/* Quick Presets */}
              <div className="mb-3">
                <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5">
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
                      className="px-2.5 py-1.5 text-left text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-500/15 rounded-md transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 my-2.5" />

              {/* Unified Calendar Header (Matches CalendarPicker) */}
              <div className="mb-3">
                <div className="flex items-center justify-between gap-1.5 mb-3">
                  <button
                    type="button"
                    disabled={!canGoPrevMonth}
                    onClick={() => canGoPrevMonth && setCurrentMonth(clampMonth(subMonths(currentMonth, 1)))}
                    aria-label="Previous month"
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200/80 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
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
                      {yearOptions.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={!canGoNextMonth}
                    onClick={() => canGoNextMonth && setCurrentMonth(clampMonth(addMonths(currentMonth, 1)))}
                    aria-label="Next month"
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200/80 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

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
                        const isToday = isSameDay(day, todayDate);
                        const blocked = !isCurrentMonth || isDateBlocked(day);

                        return (
                          <button
                            key={dayIdx}
                            type="button"
                            disabled={blocked}
                            aria-disabled={blocked}
                            onClick={() => {
                              if (!blocked) handleDateClick(day);
                            }}
                            className={cn(
                              "w-8 h-8 mx-auto flex items-center justify-center text-xs rounded-md font-mono tabular-nums font-medium transition flex-shrink-0",
                              !blocked && "cursor-pointer",
                              blocked &&
                                "text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-35",
                              !blocked &&
                                !isSelectedStart &&
                                !isSelectedEnd &&
                                !isWithinRange &&
                                "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
                              isToday &&
                                !isSelectedStart &&
                                !isSelectedEnd &&
                                !blocked &&
                                "border border-blue-300 dark:border-blue-500/40 bg-blue-50/70 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold",
                              isWithinRange &&
                                !blocked &&
                                "bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 rounded-none",
                              isSelectedStart &&
                                "bg-blue-600 text-white font-semibold rounded-l-md rounded-r-none hover:bg-blue-700",
                              isSelectedEnd &&
                                "bg-blue-600 text-white font-semibold rounded-r-md rounded-l-none hover:bg-blue-700",
                              isSelectedStart && !parsedTo && "rounded-md",
                              isSelectedStart && isSelectedEnd && "rounded-md"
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

              <div className="border-t border-slate-100 dark:border-slate-800 my-2.5" />

              <div className="flex justify-between items-center">
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white flex items-center gap-1 cursor-pointer bg-transparent border-0 rounded-md py-1 px-1.5"
                >
                  <RefreshCw className="w-3 h-3" /> Reset Filter
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold transition cursor-pointer border-0"
                >
                  Apply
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
        className="inline-flex items-center justify-between w-full h-9 gap-2 px-3 text-xs font-semibold font-mono tabular-nums text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 transition duration-150 cursor-pointer min-w-[168px] whitespace-nowrap"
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

      {popoverContent}
    </div>
  );
}
