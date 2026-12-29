"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, Check, Search, Plus, X } from "lucide-react";

export interface CustomSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "blue" | "indigo" | "emerald" | "amber" | "rose" | "zinc";
  disabled?: boolean;
}

const BADGE_TONE_CLASSES: Record<NonNullable<CustomSelectOption["badgeTone"]>, string> = {
  blue: "bg-blue-50 text-blue-700 border-blue-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  zinc: "bg-slate-100 text-slate-600 border-slate-200",
};

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  searchable?: boolean;
  onAddClick?: () => void;
  addLabel?: string;
  className?: string;
  disabled?: boolean;
  size?: "sm" | "md";
}

export function CustomSelect({
  value,
  onChange,
  options,
  placeholder = "Select option...",
  searchable = false,
  onAddClick,
  addLabel = "+ Add New...",
  className = "",
  disabled = false,
  size = "md",
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [open]);

  // Reset search when opening/closing
  useEffect(() => {
    if (!open) {
      setSearch("");
    }
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption ? selectedOption.label : placeholder;

  const filteredOptions = options.filter(
    (opt) =>
      opt.label.toLowerCase().includes(search.toLowerCase()) ||
      (opt.subtitle && opt.subtitle.toLowerCase().includes(search.toLowerCase())) ||
      (opt.badge && opt.badge.toLowerCase().includes(search.toLowerCase()))
  );

  const handleSelect = (opt: CustomSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const isSm = size === "sm";

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border transition-all text-left focus:outline-none cursor-pointer disabled:bg-slate-50 dark:disabled:bg-slate-800/60 disabled:text-slate-400 disabled:cursor-not-allowed ${
          open
            ? "border-blue-600 ring-2 ring-blue-500/20"
            : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
        } ${
          isSm
            ? "px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 rounded-md"
            : "px-3.5 py-2 text-[13px] font-semibold text-slate-800 dark:text-slate-100 rounded-md"
        }`}
        style={{ minHeight: isSm ? "34px" : "40px" }}
      >
        <div className="min-w-0 flex items-center gap-2 flex-1">
          <span className="truncate">{displayLabel}</span>
          {selectedOption?.badge && (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                BADGE_TONE_CLASSES[selectedOption.badgeTone ?? "zinc"]
              }`}
            >
              {selectedOption.badge}
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 ml-1 transition-transform duration-200 shrink-0 ${
            open ? "text-blue-600 dark:text-blue-400 rotate-180" : "text-slate-400"
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {open && (
        <div className="absolute z-50 w-full mt-1.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden">
          {/* Search Input */}
          {searchable && (
            <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Type to search..."
                className="w-full bg-transparent border-none text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-0 p-0"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Options List */}
          <ul className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <li className="px-4 py-4 text-xs text-slate-400 dark:text-slate-500 text-center">
                No matching options found
              </li>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <li key={opt.value}>
                    <button
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => handleSelect(opt)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-left transition-all cursor-pointer ${
                        opt.disabled
                          ? "text-slate-300 dark:text-slate-600 cursor-not-allowed bg-slate-50/20"
                          : isSelected
                          ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold"
                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold">{opt.label}</span>
                          {opt.badge && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${
                                BADGE_TONE_CLASSES[opt.badgeTone ?? "zinc"]
                              }`}
                            >
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">{opt.subtitle}</p>
                        )}
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>

          {/* Add Option Footer */}
          {onAddClick && (
            <div className="border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onAddClick();
                }}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50/80 dark:hover:bg-blue-950/50 transition-colors text-left"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{addLabel}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
