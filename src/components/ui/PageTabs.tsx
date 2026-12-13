"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PageTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: ReactNode;
  activeClassName?: string;
}

interface PageTabsProps<T extends string = string> {
  tabs: PageTabItem<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  rightSlot?: ReactNode;
  className?: string;
}

/**
 * Shared mobile-first segmented tab bar. Uses min-w-0 and horizontal touch scrolling
 * so tabs never clip or expand page width on small phones or at any browser zoom level.
 */
export function PageTabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  rightSlot,
  className,
}: PageTabsProps<T>) {
  return (
    <div
      className={cn(
        "w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2",
        className
      )}
    >
      <div
        role="tablist"
        className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60 w-full sm:w-auto max-w-full min-w-0 overflow-x-auto touch-scroll-x scrollbar-none"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-lg text-[11.5px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer touch-manipulation",
                isActive
                  ? cn(
                      "bg-white dark:bg-[#0F172A] shadow-xs border border-slate-200/70 dark:border-slate-700",
                      tab.activeClassName ?? "text-blue-600 dark:text-blue-400"
                    )
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-700/50"
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge}
            </button>
          );
        })}
      </div>

      {rightSlot && (
        <div className="flex items-center justify-end gap-2 shrink-0">
          {rightSlot}
        </div>
      )}
    </div>
  );
}
