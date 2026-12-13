"use client";

import { useState, useRef, useEffect, type ReactNode } from "react";
import { Info, X } from "lucide-react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  icon?: ReactNode;
}

/**
 * Modern compact page header with a gradient icon chip and an interactive
 * Page Guide pill/popover so page descriptions stay out of the way until needed.
 */
export function PageHeader({ title, subtitle, actions, icon }: PageHeaderProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const isOpen = Boolean(subtitle) && (pinned || hovered);

  useEffect(() => {
    if (!pinned) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinned(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(false);
        setHovered(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [pinned]);

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 mb-3.5 sm:mb-5 min-w-0"
    >
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        {icon && (
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600/15 via-indigo-500/10 to-sky-500/5 dark:from-blue-500/20 dark:via-indigo-500/15 dark:to-transparent border border-blue-500/20 dark:border-blue-400/25 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-2xs">
            {icon}
          </div>
        )}

        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <h1 className="text-base sm:text-[19px] font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
            {title}
          </h1>

          {subtitle && (
            <div
              className="inline-flex items-center"
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setHovered(true);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") setHovered(false);
              }}
            >
              <button
                type="button"
                aria-label={`About ${title}`}
                aria-expanded={isOpen}
                onClick={() => setPinned((prev) => !prev)}
                className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold border transition-all duration-150 cursor-pointer touch-manipulation shrink-0 ${
                  isOpen
                    ? "bg-blue-50 dark:bg-blue-500/20 border-blue-200 dark:border-blue-500/40 text-blue-700 dark:text-blue-300 shadow-2xs"
                    : "bg-slate-100/90 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50/70 dark:hover:bg-blue-500/15 hover:border-blue-200/80 dark:hover:border-blue-500/30"
                }`}
              >
                <Info className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline">Guide</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>
      )}

      {isOpen && subtitle && (
        <div
          role="dialog"
          aria-label={`${title} overview`}
          className="absolute left-0 top-full mt-2 z-50 w-[min(calc(100vw-24px),380px)] rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/80 shadow-xl p-3.5 animate-in fade-in zoom-in-95 duration-150"
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setHovered(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setHovered(false);
          }}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                <Info className="w-3 h-3 shrink-0" />
                <span>Page Guide</span>
              </div>
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {title}
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {subtitle}
              </p>
            </div>
            {pinned && (
              <button
                type="button"
                aria-label="Close page guide"
                onClick={() => {
                  setPinned(false);
                  setHovered(false);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
