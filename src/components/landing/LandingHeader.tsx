"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Flame, Menu, Moon, Sun, X } from "lucide-react";

const NAV_LINKS = [
  { href: "#story", label: "Role Stories" },
  { href: "#platform", label: "Platform" },
  { href: "#cockpit", label: "Live Preview" },
  { href: "#roles", label: "Portals" },
  { href: "#security", label: "Security" },
  { href: "#faq", label: "FAQ" },
];

const THEME_EVENT = "gasagency-theme-change";

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener(THEME_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(THEME_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getThemeSnapshot() {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

function getServerThemeSnapshot() {
  return false;
}

export function LandingHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  const toggleTheme = () => {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("theme", nextDark ? "dark" : "light");
    } catch {
      // Ignore storage errors in private browsing
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  };

  return (
    <header
      className="sticky top-0 z-50 bg-white/85 dark:bg-[#060B16]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80"
      style={{ paddingTop: "var(--safe-area-top, 0px)" }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand Lockup */}
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-sm shadow-blue-600/25 group-hover:scale-[1.03] transition-transform">
            <Flame className="w-4.5 h-4.5 text-orange-300" />
          </div>
          <div className="leading-tight">
            <span className="font-bold text-[15px] tracking-tight text-slate-900 dark:text-white block">
              GasAgency Pro
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              Indian LPG Operations
            </span>
          </div>
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-slate-600 dark:text-slate-400"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Actions + Dark Mode Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            suppressHydrationWarning
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>

          <Link
            href="/login"
            className="hidden sm:inline-flex items-center justify-center text-[13px] font-semibold px-3.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition"
          >
            Sign in
          </Link>
          <a
            href="#demo"
            className="inline-flex items-center justify-center text-[13px] font-semibold px-3.5 sm:px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/25 transition"
          >
            Request demo
          </a>

          <button
            type="button"
            suppressHydrationWarning
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {mobileOpen ? <X className="w-4.5 h-4.5" /> : <Menu className="w-4.5 h-4.5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0B1222] px-4 py-4 space-y-3">
          <nav className="grid grid-cols-2 gap-2 text-xs font-semibold">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1526] border border-slate-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:border-blue-500/50 transition"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-3 rounded-xl text-center text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900"
            >
              Staff sign in
            </Link>
            <a
              href="#demo"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-3 rounded-xl text-center text-xs font-semibold bg-blue-600 text-white"
            >
              Book walkthrough
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
