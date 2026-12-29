"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const NAV_START_EVENT = "ga:nav-start";

/**
 * Optional helper for programmatic `router.push()` navigations.
 * Standard `<Link>` clicks are detected automatically.
 */
export function startNavigationProgress() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NAV_START_EVENT));
  }
}

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showSpinner, setShowSpinner] = useState(false);

  const isNavigatingRef = useRef(false);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pillTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (pillTimerRef.current) {
      clearTimeout(pillTimerRef.current);
      pillTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const done = useCallback(() => {
    if (!isNavigatingRef.current) return;
    isNavigatingRef.current = false;
    clearTimers();
    setShowSpinner(false);
    setProgress(100);
    hideTimerRef.current = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 220);
  }, [clearTimers]);

  const start = useCallback(() => {
    clearTimers();
    isNavigatingRef.current = true;
    setVisible(true);
    setShowSpinner(false);
    setProgress(18);

    // Smoothly creep toward 90% while waiting for the server
    tickTimerRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        const step = prev < 45 ? 10 : prev < 70 ? 5 : 2;
        return Math.min(90, prev + step);
      });
    }, 220);

    // Only show the centered circular loader if the server takes > 180ms
    pillTimerRef.current = setTimeout(() => {
      if (isNavigatingRef.current) {
        setShowSpinner(true);
      }
    }, 180);

    // Never leave the loader stuck if a navigation is aborted or fails
    safetyTimerRef.current = setTimeout(() => {
      done();
    }, 15000);
  }, [clearTimers, done]);

  // Complete progress whenever route or query string actually changes
  useEffect(() => {
    done();
  }, [pathname, search, done]);

  // Detect internal link clicks, back/forward navigation, and manual triggers
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      // Ignore downloads, new tabs, or opted-out links
      if (
        anchor.hasAttribute("download") ||
        anchor.getAttribute("data-no-progress") === "true" ||
        (anchor.target && anchor.target !== "_self")
      ) {
        return;
      }

      const rawHref = anchor.getAttribute("href") ?? "";
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      // Only internal same-origin navigations
      if (nextUrl.origin !== window.location.origin) return;

      const currentUrl = new URL(window.location.href);
      // Ignore clicking the exact same page (or just changing #hash)
      if (
        nextUrl.pathname === currentUrl.pathname &&
        nextUrl.search === currentUrl.search
      ) {
        return;
      }

      start();
    };

    const handlePopState = () => {
      start();
    };

    const handleManualStart = () => {
      start();
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState);
    window.addEventListener(NAV_START_EVENT, handleManualStart);

    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener(NAV_START_EVENT, handleManualStart);
      clearTimers();
    };
  }, [start, clearTimers]);

  if (!visible) return null;

  return (
    <>
      {/* Crisp top progress bar */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        aria-label="Page loading"
        className="fixed top-0 left-0 right-0 h-[3px] z-[9999] pointer-events-none"
      >
        <div
          className="h-full transition-all duration-200 ease-out"
          style={{
            width: `${progress}%`,
            background: "var(--color-primary, #2563EB)",
            boxShadow: "0 0 10px var(--color-primary, #2563EB)",
            opacity: progress === 100 ? 0 : 1,
          }}
        />
      </div>

      {/* Centered circular loading overlay — appears when server takes > 180ms */}
      {showSpinner && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Loading page"
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-900/15 dark:bg-black/35 backdrop-blur-[2px] animate-fade-in"
        >
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-xl">
            <div className="relative w-11 h-11">
              <div className="absolute inset-0 rounded-full border-[3.5px] border-slate-200 dark:border-slate-700" />
              <div
                className="absolute inset-0 rounded-full border-[3.5px] border-transparent animate-spin"
                style={{
                  borderTopColor: "var(--color-primary, #2563EB)",
                  borderRightColor: "var(--color-primary, #2563EB)",
                }}
              />
            </div>
            <span className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-200">
              Loading...
            </span>
          </div>
        </div>
      )}
    </>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}

