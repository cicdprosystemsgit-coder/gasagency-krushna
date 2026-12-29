"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import { useLocale } from "next-intl";
import { SUPPORTED_LOCALES, LocaleCode } from "@/lib/locale";
import { setLocaleCookie } from "@/app/actions/locale";
import Script from "next/script";

declare global {
  interface Window {
    googleTranslateElementInit: () => void;
  }
}

type GoogleTranslateElementConstructor = new (options: object, elementId: string) => void;

function getGoogleTranslateElement(): GoogleTranslateElementConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { google?: { translate?: { TranslateElement?: GoogleTranslateElementConstructor } } }).google?.translate?.TranslateElement;
}

// Inline SVGs — no lucide-react import to avoid Turbopack ESM factory issues
function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </svg>
  );
}

// All Indian languages supported via Google Translate
const GOOGLE_TRANSLATE_LANGUAGES = [
  { code: "gu", nativeLabel: "ગુજરાતી", label: "Gujarati" },
  { code: "bn", nativeLabel: "বাংলা", label: "Bengali" },
  { code: "ta", nativeLabel: "தமிழ்", label: "Tamil" },
  { code: "te", nativeLabel: "తెలుగు", label: "Telugu" },
  { code: "kn", nativeLabel: "ಕನ್ನಡ", label: "Kannada" },
  { code: "ml", nativeLabel: "മലയാളം", label: "Malayalam" },
  { code: "pa", nativeLabel: "ਪੰਜਾਬੀ", label: "Punjabi" },
  { code: "ur", nativeLabel: "اردو", label: "Urdu" },
];

/**
 * Reads all googtrans cookies to find which Google language is active.
 * The cookie format is: /en/<langCode>
 */
function readActiveGoogleLang(): string {
  if (typeof document === "undefined") return "";
  const cookies = document.cookie.split(";");
  for (const item of cookies) {
    const eqIdx = item.indexOf("=");
    if (eqIdx === -1) continue;
    const name = item.slice(0, eqIdx).trim();
    if (name !== "googtrans") continue;
    const raw = decodeURIComponent(item.slice(eqIdx + 1).trim());
    const parts = raw.split("/").filter(Boolean);
    const lang = parts[parts.length - 1];
    if (lang && lang !== "en") return lang;
  }
  return "";
}

function getCookieDomainCandidates(hostname: string): string[] {
  const candidates: string[] = [""];
  if (
    !hostname ||
    hostname === "localhost" ||
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname) ||
    hostname.includes(":")
  ) {
    return candidates;
  }
  const parts = hostname.split(".").filter(Boolean);
  for (let i = 0; i <= parts.length - 2; i++) {
    const sub = parts.slice(i).join(".");
    candidates.push(sub, `.${sub}`);
  }
  return candidates;
}

function getCookiePathCandidates(): string[] {
  const paths = new Set<string>(["/"]);
  if (typeof window !== "undefined" && window.location.pathname) {
    const p = window.location.pathname;
    paths.add(p);
    const trimmed = p.replace(/\/$/, "");
    if (trimmed) paths.add(trimmed);
  }
  return Array.from(paths);
}

function clearGoogleTranslateCookies() {
  if (typeof document === "undefined") return;
  const domains = getCookieDomainCandidates(window.location.hostname);
  const paths = getCookiePathCandidates();
  const isHttps = window.location.protocol === "https:";

  for (const domain of domains) {
    const domainPart = domain ? `; domain=${domain}` : "";
    for (const path of paths) {
      document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=${path}${domainPart}; SameSite=Lax`;
      if (isHttps) {
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=${path}${domainPart}; SameSite=Lax; Secure`;
      }
    }
  }

  // Fallback: if a public-suffix domain cookie still survives deletion, neutralize it to /en/en
  if (readActiveGoogleLang()) {
    for (const domain of domains) {
      const domainPart = domain ? `; domain=${domain}` : "";
      document.cookie = `googtrans=/en/en; path=/${domainPart}; max-age=31536000; SameSite=Lax`;
    }
  }

  if (window.location.hash && window.location.hash.startsWith("#googtrans")) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
}

function setClientGoogleTranslateCookies(langCode: string) {
  if (typeof document === "undefined") return;
  clearGoogleTranslateCookies();
  document.cookie = `googtrans=/en/${langCode}; path=/; max-age=31536000; SameSite=Lax`;
  if (window.location.hostname !== "localhost" && !/^\d+\.\d+\.\d+\.\d+$/.test(window.location.hostname)) {
    document.cookie = `googtrans=/en/${langCode}; path=/; domain=${window.location.hostname}; max-age=31536000; SameSite=Lax`;
  }
}

function setClientNextLocaleCookie(code: LocaleCode) {
  if (typeof document === "undefined") return;
  document.cookie = `NEXT_LOCALE=${code}; path=/; max-age=31536000; SameSite=Lax`;
}

/**
 * Programmatically switch Google Translate's active language.
 * Works by manipulating the hidden <select> that the widget creates.
 */
function applyGoogleTranslate(langCode: string): boolean {
  const selectEl = document.querySelector("select.goog-te-combo") as HTMLSelectElement | null;
  if (selectEl && langCode) {
    selectEl.value = langCode;
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  return false;
}

export function LanguageSwitcher() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeGoogleLang, setActiveGoogleLang] = useState<string>("");
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timers: number[] = [];

    const initWidget = () => {
      try {
        const TranslateEl = getGoogleTranslateElement();
        const mountEl = document.getElementById("google_translate_element");
        if (TranslateEl && mountEl && !mountEl.hasChildNodes()) {
          new TranslateEl(
            { pageLanguage: "en", autoDisplay: false },
            "google_translate_element"
          );
        }
      } catch {
        // silently ignore if widget mounts more than once
      }

      const savedLang = readActiveGoogleLang();
      if (savedLang) {
        setActiveGoogleLang(savedLang);
        const delays = [300, 800, 1500];
        delays.forEach((delay) => {
          const id = window.setTimeout(() => {
            applyGoogleTranslate(savedLang);
          }, delay);
          timers.push(id);
        });
      }
    };

    window.googleTranslateElementInit = initWidget;

    // Sync cookie state right after hydration & handle already-loaded script across SPA routes
    Promise.resolve().then(() => {
      const saved = readActiveGoogleLang();
      setActiveGoogleLang(saved);
      if (getGoogleTranslateElement()) {
        initWidget();
      }
    });

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleNativeSelect(code: LocaleCode) {
    setIsOpen(false);
    setClientNextLocaleCookie(code);

    if (code === "en") {
      clearGoogleTranslateCookies();
      setActiveGoogleLang("");
      startTransition(async () => {
        try {
          await Promise.race([
            setLocaleCookie("en"),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
        } finally {
          clearGoogleTranslateCookies();
          setClientNextLocaleCookie("en");
          window.location.reload();
        }
      });
    } else {
      setClientGoogleTranslateCookies(code);
      setActiveGoogleLang(code);
      startTransition(async () => {
        try {
          await Promise.race([
            setLocaleCookie(code, code),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
        } finally {
          // Reload so next-intl renders Hindi/Marathi messages from cookies cleanly
          window.location.reload();
        }
      });
    }
  }

  function handleGoogleSelect(code: string) {
    setIsOpen(false);
    setClientNextLocaleCookie("en");
    setClientGoogleTranslateCookies(code);
    setActiveGoogleLang(code);

    startTransition(async () => {
      try {
        await Promise.race([
          setLocaleCookie("en", code),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      } finally {
        if (currentLocale !== "en" || !applyGoogleTranslate(code)) {
          window.location.reload();
        }
      }
    });
  }

  // ── Derived display state ─────────────────────────────────────────────────

  const currentLocale = useLocale();
  const activeNativeInfo =
    SUPPORTED_LOCALES.find((l) => l.code === currentLocale) || SUPPORTED_LOCALES[0];
  const activeGoogleOnlyInfo = GOOGLE_TRANSLATE_LANGUAGES.find(
    (l) => l.code === activeGoogleLang
  );

  const effectiveLangCode = activeGoogleOnlyInfo
    ? activeGoogleOnlyInfo.code
    : currentLocale !== "en"
      ? currentLocale
      : activeGoogleLang === "hi" || activeGoogleLang === "mr"
        ? activeGoogleLang
        : "en";

  const displayLabel = activeGoogleOnlyInfo
    ? activeGoogleOnlyInfo.nativeLabel
    : SUPPORTED_LOCALES.find((l) => l.code === effectiveLangCode)?.nativeLabel ??
      activeNativeInfo.nativeLabel;

  return (
    <div className="relative inline-block text-left z-50 notranslate" translate="no" ref={containerRef}>
      {/* Hidden Google Translate mount point (kept visually hidden via globals.css, not display:none) */}
      <div id="google_translate_element" aria-hidden="true" />

      {/* Google Translate API script — loads once per page, calls googleTranslateElementInit */}
      <Script
        src="https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit"
        strategy="afterInteractive"
      />

      {/* Trigger button */}
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        disabled={isPending}
        className="flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold transition-all duration-150 border border-slate-200/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 shadow-xs cursor-pointer select-none disabled:opacity-60"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Select language"
      >
        <GlobeIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <span className="truncate max-w-[84px] sm:max-w-none" suppressHydrationWarning>
          {displayLabel}
        </span>
        <ChevronDownIcon
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Dropdown panel */}
      {isOpen && (
        <div
          role="listbox"
          className="absolute right-0 top-full mt-2 w-[285px] max-w-[calc(100vw-2rem)] max-h-[75vh] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-lg py-2.5 z-[120]"
        >
          {/* Section 1 — Built-in Native Languages (EN/HI/MR) */}
          <div className="px-3 pb-2.5">
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-1.5 px-1">
              Primary Languages
            </p>
            <div className="space-y-1">
              {SUPPORTED_LOCALES.map((locale) => {
                const isActive = effectiveLangCode === locale.code;
                return (
                  <button
                    key={locale.code}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => handleNativeSelect(locale.code as LocaleCode)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer text-left ${
                      isActive
                        ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-5 rounded-md text-[10px] font-mono font-bold uppercase shrink-0 ${
                          isActive
                            ? "bg-blue-600 text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {locale.code}
                      </span>
                      <span className="truncate">{locale.nativeLabel}</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        ({locale.label})
                      </span>
                    </span>
                    {isActive && (
                      <CheckIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Divider */}
          <div className="mx-3 mb-2.5 h-px bg-slate-100 dark:bg-slate-800" />

          {/* Section 2 — Additional Regional Languages via Google Translate */}
          <div className="px-3">
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-1.5 px-1">
              More Regional Languages
            </p>
            <div className="grid grid-cols-2 gap-1">
              {GOOGLE_TRANSLATE_LANGUAGES.map((locale) => {
                const isActive = effectiveLangCode === locale.code;
                return (
                  <button
                    key={locale.code}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => handleGoogleSelect(locale.code)}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[12px] transition-colors cursor-pointer text-left ${
                      isActive
                        ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="truncate">{locale.nativeLabel}</span>
                    {isActive && (
                      <CheckIcon className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0 ml-auto" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer hint */}
          <p className="mt-2.5 mx-3 text-[10px] text-slate-400 dark:text-slate-500 leading-snug border-t border-slate-100 dark:border-slate-800 pt-2 px-1">
            Regional translation uses Google Translate when online.
          </p>
        </div>
      )}
    </div>
  );
}
