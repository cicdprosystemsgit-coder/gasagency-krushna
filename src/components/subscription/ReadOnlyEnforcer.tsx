"use client";

/**
 * Read-only mode UI enforcer (docs/SUBSCRIPTION_LOCK_PLAN.md §5).
 *
 * While the agency is locked, greys out and blocks every "proceed" control on every page
 * (Add, Save, Submit, Edit, Delete, Approve, …, plus/pencil/trash icons and all form submits)
 * without touching the ~150 page components. Navigation, viewing, filtering, exporting and
 * printing keep working.
 *
 *   data-readonly="allow"  on an element or ancestor → never blocked
 *   data-readonly="block"  → always blocked
 *
 * This is a convenience layer only: the server refuses every write regardless.
 */
import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { isProceedLabel } from "@/lib/subscription-access";
import { useSubscriptionAccess } from "./SubscriptionAccessProvider";

const CONTROL_SELECTOR =
  'button, [role="button"], [role="menuitem"], a[href], input[type="submit"], input[type="button"], input[type="image"]';

/**
 * App chrome that only navigates (sidebar, navbar, bottom bar, notification drawer) carries
 * data-readonly="allow"; page content may use <header>/<nav> for its own toolbars, so those
 * tags are not exempt by themselves.
 */
const EXEMPT_SELECTOR = '[data-readonly="allow"], .mobile-bottom-nav';

const BLOCKED_ATTR = "data-readonly-blocked";
const BLOCKED_TITLE = "Read-only mode: your agency's subscription has expired";

function labelOf(el: Element): string {
  const aria = el.getAttribute("aria-label") ?? "";
  const title = el.getAttribute("title") ?? "";
  const value = el instanceof HTMLInputElement ? el.value : "";
  const text = (el.textContent ?? "").slice(0, 120);
  return [text, aria, title === BLOCKED_TITLE ? "" : title, value].join(" ");
}

function iconClassesOf(el: Element): string[] {
  const out: string[] = [];
  el.querySelectorAll("svg").forEach((svg) => {
    svg.classList.forEach((c) => {
      if (c.startsWith("lucide-")) out.push(c);
    });
  });
  return out;
}

function shouldBlock(el: Element): boolean {
  if (el.closest('[data-readonly="block"]')) return true;
  if (el.closest(EXEMPT_SELECTOR)) return false;

  const label = labelOf(el);
  if (isProceedLabel(label, iconClassesOf(el))) return true;

  // A submit button with a neutral label ("Go", "OK", an icon) still sends the form —
  // unless it is clearly a search / filter.
  const isSubmit =
    (el instanceof HTMLButtonElement && el.type === "submit" && !!el.form) ||
    (el instanceof HTMLInputElement && el.type === "submit");
  if (isSubmit) {
    const form = (el as HTMLButtonElement | HTMLInputElement).form;
    if (form?.getAttribute("role") === "search") return false;
    return !/\b(search|filter|apply filters?|go to|find)\b/i.test(label);
  }
  return false;
}

function mark(el: Element) {
  if (el.hasAttribute(BLOCKED_ATTR)) return;
  el.setAttribute(BLOCKED_ATTR, "true");
  el.setAttribute("aria-disabled", "true");
  if (!el.hasAttribute("title")) {
    el.setAttribute("title", BLOCKED_TITLE);
    el.setAttribute("data-readonly-title", "1");
  }
}

function unmark(el: Element) {
  if (!el.hasAttribute(BLOCKED_ATTR)) return;
  el.removeAttribute(BLOCKED_ATTR);
  el.removeAttribute("aria-disabled");
  if (el.getAttribute("data-readonly-title") === "1") {
    el.removeAttribute("title");
    el.removeAttribute("data-readonly-title");
  }
}

export function ReadOnlyEnforcer() {
  const { readOnly, role } = useSubscriptionAccess();
  const [notice, setNotice] = useState(false);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!readOnly) return;

    const scan = () => {
      document.querySelectorAll(CONTROL_SELECTOR).forEach((el) => {
        if (shouldBlock(el)) mark(el);
        else unmark(el);
      });
    };

    let frame: number | null = null;
    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        scan();
      });
    };

    const showNotice = () => {
      setNotice(true);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setNotice(false), 4000);
    };

    const blockedTarget = (e: Event): Element | null => {
      const t = e.target;
      if (!(t instanceof Element)) return null;
      const control = t.closest(CONTROL_SELECTOR);
      return control && control.hasAttribute(BLOCKED_ATTR) ? control : null;
    };

    // Capture phase on window runs before React's root listeners and Radix pointer handlers.
    const onPointer = (e: Event) => {
      if (!blockedTarget(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "click") showNotice();
    };

    const onSubmit = (e: Event) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.closest('[data-readonly="allow"]') || form.getAttribute("role") === "search") return;
      const submitter = (e as SubmitEvent).submitter;
      if (submitter && !shouldBlock(submitter)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      showNotice();
    };

    scan();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });

    const pointerEvents = ["pointerdown", "pointerup", "mousedown", "mouseup", "click"] as const;
    pointerEvents.forEach((t) => window.addEventListener(t, onPointer, { capture: true }));
    window.addEventListener("submit", onSubmit, { capture: true });

    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      pointerEvents.forEach((t) => window.removeEventListener(t, onPointer, { capture: true }));
      window.removeEventListener("submit", onSubmit, { capture: true });
      document.querySelectorAll(`[${BLOCKED_ATTR}]`).forEach(unmark);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [readOnly]);

  if (!readOnly || !notice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-readonly="allow"
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--app-bottom-nav-height,60px)+16px)] md:bottom-6 z-[80] max-w-[92vw] w-[420px] rounded-lg border border-red-300 dark:border-red-900 bg-white dark:bg-slate-900 shadow-xl px-4 py-3 flex items-start gap-3 animate-fade-up"
    >
      <Lock className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
      <div className="text-xs text-slate-700 dark:text-slate-200">
        <p className="font-semibold text-slate-900 dark:text-white">This action is disabled in read-only mode</p>
        <p className="mt-0.5">
          Your agency&apos;s subscription has expired.{" "}
          {role === "ADMIN" ? "Renew it from Billing to continue." : "Ask your agency administrator to renew it."}
        </p>
      </div>
    </div>
  );
}
