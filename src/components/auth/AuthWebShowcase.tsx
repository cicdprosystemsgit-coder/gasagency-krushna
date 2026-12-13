"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Flame,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { AuthHeroIllustration } from "./AuthHeroIllustration";

interface AuthWebShowcaseProps {
  variant?: "login" | "signup" | "2fa";
  badge?: string;
  headline: string;
  description: string;
  agencyName?: string | null;
  logoBase64?: string | null;
  roleLabels?: string[];
}

export interface ShowcaseScene {
  id: "godown" | "delivery" | "cash" | "commercial" | "fleet" | "analytics";
  tabLabel: string;
  shortDesc: string;
  title: string;
  caption: string;
  image: string;
  icon: typeof PackageCheck;
}

export const AUTH_SHOWCASE_SCENES: ShowcaseScene[] = [
  {
    id: "godown",
    tabLabel: "Godown stock",
    shortDesc: "Inward & empties",
    title: "Track cylinder stock and gate passes",
    caption:
      "Log 14.2 kg and 19 kg plant truck receipts, empty cylinder returns, and opening/closing balances in real time.",
    image: "/images/auth/lpg-godown-hub.jpg",
    icon: PackageCheck,
  },
  {
    id: "delivery",
    tabLabel: "Delivery runsheets",
    shortDesc: "Vehicles & QR",
    title: "Monitor vehicles and field deliveries",
    caption:
      "Dispatch vehicle loads to delivery boys, capture digital or QR payments at the doorstep, and close empty cylinder dues.",
    image: "/images/auth/delivery-fleet-mobile.jpg",
    icon: Truck,
  },
  {
    id: "cash",
    tabLabel: "Cash & credit tally",
    shortDesc: "Notes & udhari",
    title: "Reconcile daily cash and udhari",
    caption:
      "Verify physical currency notes against expected collections, book customer credit automatically, and lock monthly ledgers.",
    image: "/images/auth/cash-reconciliation.jpg",
    icon: Wallet,
  },
  {
    id: "commercial",
    tabLabel: "Commercial & GST",
    shortDesc: "B2B invoices",
    title: "Bill commercial buyers with GST ledgers",
    caption:
      "Manage 19 kg and 47 kg hotel and industrial supply, automate B2B credit ledgers, and export ready-to-file GST summaries.",
    image: "/images/auth/commercial-billing-gst.jpg",
    icon: Building2,
  },
  {
    id: "fleet",
    tabLabel: "Fleet & safety",
    shortDesc: "Fuel & routes",
    title: "Track truck mileage, fuel and safety",
    caption:
      "Record vehicle diesel entries, inspection checkmarks, route distances, and preventative maintenance across your fleet.",
    image: "/images/auth/vehicle-fleet-maintenance.jpg",
    icon: ShieldCheck,
  },
  {
    id: "analytics",
    tabLabel: "Executive P&L",
    shortDesc: "Margins & payroll",
    title: "Review monthly P&L and staff payouts",
    caption:
      "Inspect product-wise profit margins, owner cash flow statements, advances, and verified monthly staff salaries.",
    image: "/images/auth/monthly-analytics-master.jpg",
    icon: TrendingUp,
  },
];

function getCircularOffset(index: number, activeIdx: number, total: number): number {
  let diff = (index - activeIdx) % total;
  if (diff > total / 2) diff -= total;
  if (diff <= -total / 2) diff += total;
  return diff;
}

interface AuthCircularGalleryProps {
  compact?: boolean;
  activeIdx?: number;
  onIndexChange?: (idx: number) => void;
}

/**
 * Center-focus coverflow carousel scrolling one image at a time:
 * sharp unobstructed active scene in front, with blurred previous/next scenes peeking behind.
 */
export function AuthCircularGallery({
  compact = false,
  activeIdx: controlledIdx,
  onIndexChange,
}: AuthCircularGalleryProps) {
  const [internalIdx, setInternalIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const total = AUTH_SHOWCASE_SCENES.length;
  const activeIdx = controlledIdx !== undefined ? controlledIdx : internalIdx;

  const setActiveIdx = useCallback(
    (updater: number | ((prev: number) => number)) => {
      if (controlledIdx !== undefined && onIndexChange) {
        const next = typeof updater === "function" ? updater(controlledIdx) : updater;
        onIndexChange(next);
      } else {
        setInternalIdx(updater);
      }
    },
    [controlledIdx, onIndexChange]
  );

  const activeScene = AUTH_SHOWCASE_SCENES[activeIdx] ?? AUTH_SHOWCASE_SCENES[0];

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % total);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [isPaused, setActiveIdx, total]);

  const handlePrev = () => {
    setActiveIdx((prev) => (prev - 1 + total) % total);
  };

  const handleNext = () => {
    setActiveIdx((prev) => (prev + 1) % total);
  };

  const peekShiftPct = compact ? 10.5 : 12;
  const bufferShiftPct = compact ? 20 : 22;
  const rollingInfoText = `${activeScene.tabLabel} — ${activeScene.title} — ${activeScene.caption}`;

  return (
    <div
      className={compact ? "w-full" : "w-full max-w-[900px]"}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current === null) return;
        const deltaX = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(deltaX) > 40) {
          if (deltaX < 0) handleNext();
          else handlePrev();
        }
      }}
    >
      {/* Framed macOS Showcase Window */}
      <div
        className={`mac-window-frame overflow-hidden border border-slate-300/85 dark:border-slate-700/80 bg-white dark:bg-[#0D1526] ${
          compact
            ? "rounded-2xl shadow-[0_18px_40px_-14px_rgba(15,23,42,0.18)]"
            : "rounded-[20px] shadow-[0_28px_64px_-18px_rgba(15,23,42,0.22)] dark:shadow-[0_28px_64px_-18px_rgba(0,0,0,0.65)]"
        }`}
      >
        {/* Dark Window Header Chrome (Traffic Lights Left + Rolling Image Info Center) */}
        <div
          className={`flex items-center gap-3 bg-[#1E232D] dark:bg-[#111827] border-b border-slate-700/70 select-none ${
            compact ? "px-3 py-2" : "px-4 py-2.5"
          }`}
        >
          {/* Traffic-light window dots */}
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className={`${compact ? "w-2.5 h-2.5" : "w-3 h-3"} rounded-full bg-[#FF5F56]`} />
            <span className={`${compact ? "w-2.5 h-2.5" : "w-3 h-3"} rounded-full bg-[#FFBD2E]`} />
            <span className={`${compact ? "w-2.5 h-2.5" : "w-3 h-3"} rounded-full bg-[#27C93F]`} />
          </div>

          {/* Center Title Bar Replacement: Dynamic Text Roll of Active Image Information */}
          <div className="flex-1 min-w-0 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
            <div key={activeScene.id} className="header-text-roll-enter">
              <div className="header-text-roll-track">
                <span
                  className={`font-medium tracking-tight text-slate-100 pr-10 ${
                    compact ? "text-[11px]" : "text-xs"
                  }`}
                >
                  {rollingInfoText}
                </span>
                <span
                  aria-hidden="true"
                  className={`font-medium tracking-tight text-slate-100 pr-10 ${
                    compact ? "text-[11px]" : "text-xs"
                  }`}
                >
                  {rollingInfoText}
                </span>
              </div>
            </div>
          </div>

          {/* Compact Circular Progress Ring + Slide Counter */}
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-slate-100 border border-white/10 shrink-0">
            <svg
              className="w-3.5 h-3.5 -rotate-90"
              viewBox="0 0 28 28"
              aria-hidden="true"
            >
              <circle
                cx="14"
                cy="14"
                r="11"
                fill="none"
                stroke="rgba(255,255,255,0.2)"
                strokeWidth="3"
              />
              <circle
                key={`${activeScene.id}-${activeIdx}`}
                cx="14"
                cy="14"
                r="11"
                fill="none"
                stroke="#60A5FA"
                strokeWidth="3"
                strokeLinecap="round"
                className={`circular-ring-progress ${
                  isPaused ? "circular-ring-paused" : ""
                }`}
              />
            </svg>
            <span className="text-[11px] font-semibold tabular-nums">
              {activeIdx + 1}/{total}
            </span>
          </div>
        </div>

        {/* Window Canvas: One-by-One Coverflow Stage with Blurred Back Previews */}
        <div
          role="region"
          aria-roledescription="carousel"
          aria-label="GasAgency Pro workflow showcase"
          className={`relative w-full select-none overflow-hidden bg-gradient-to-b from-slate-50/70 to-white dark:from-[#0B1220] dark:to-[#0D1526] ${
            compact ? "py-2" : "py-3"
          }`}
        >
          {/* Natural aspect spacer matching active center frame height */}
          <div
            aria-hidden="true"
            className={`mx-auto aspect-[16/9] opacity-0 pointer-events-none ${
              compact ? "w-[86%]" : "w-[84%]"
            }`}
          />

          {AUTH_SHOWCASE_SCENES.map((scene, idx) => {
            const offset = getCircularOffset(idx, activeIdx, total);
            const isActive = offset === 0;
            const isPrev = offset === -1;
            const isNext = offset === 1;

            let translateX = "-50%";
            let scale = 0.68;
            let zIndex = 0;
            let opacityClass = "opacity-0 pointer-events-none";
            let filterClass = "blur-[5px]";
            let frameChromeClass =
              "border-slate-200/70 dark:border-slate-800/80 shadow-none";

            if (isActive) {
              translateX = "-50%";
              scale = 1;
              zIndex = 30;
              opacityClass = "opacity-100";
              filterClass = "blur-0";
              frameChromeClass = compact
                ? "border-slate-200/95 dark:border-slate-700 shadow-[0_14px_34px_-12px_rgba(15,23,42,0.2)] dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.65)]"
                : "border-slate-200/95 dark:border-slate-700/90 shadow-[0_22px_50px_-14px_rgba(15,23,42,0.2)] dark:shadow-[0_22px_50px_-14px_rgba(0,0,0,0.7)]";
            } else if (isPrev) {
              translateX = `calc(-50% - ${peekShiftPct}%)`;
              scale = 0.89;
              zIndex = 20;
              opacityClass = "opacity-75 hover:opacity-90 cursor-pointer";
              filterClass = "blur-[3px] hover:blur-[1.5px]";
              frameChromeClass =
                "border-slate-200/80 dark:border-slate-800 shadow-lg";
            } else if (isNext) {
              translateX = `calc(-50% + ${peekShiftPct}%)`;
              scale = 0.89;
              zIndex = 20;
              opacityClass = "opacity-75 hover:opacity-90 cursor-pointer";
              filterClass = "blur-[3px] hover:blur-[1.5px]";
              frameChromeClass =
                "border-slate-200/80 dark:border-slate-800 shadow-lg";
            } else if (offset === -2) {
              translateX = `calc(-50% - ${bufferShiftPct}%)`;
              scale = 0.75;
              zIndex = 10;
            } else if (offset === 2) {
              translateX = `calc(-50% + ${bufferShiftPct}%)`;
              scale = 0.75;
              zIndex = 10;
            }

            return (
              <button
                key={scene.id}
                type="button"
                tabIndex={isActive || isPrev || isNext ? 0 : -1}
                aria-hidden={!isActive && !isPrev && !isNext}
                aria-label={
                  isPrev
                    ? `Previous slide: ${scene.tabLabel}`
                    : isNext
                      ? `Next slide: ${scene.tabLabel}`
                      : scene.title
                }
                onClick={() => {
                  if (isPrev || isNext) setActiveIdx(idx);
                }}
                style={{
                  left: "50%",
                  top: "50%",
                  zIndex,
                  transform: `translate3d(${translateX}, -50%, 0) scale(${scale})`,
                }}
                className={`absolute aspect-[16/9] overflow-hidden bg-[#EEF4FF] dark:bg-slate-900 border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  compact ? "w-[86%] rounded-xl" : "w-[84%] rounded-2xl"
                } ${opacityClass} ${filterClass} ${frameChromeClass}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={scene.image}
                  alt={scene.title}
                  className="w-full h-full object-cover"
                />
              </button>
            );
          })}
        </div>

        {/* Clean Window Footer: Active Slide Title, Prev/Next Controls & Dot Track */}
        <div
          className={`border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1220] flex flex-wrap items-center justify-between gap-2 ${
            compact ? "px-3 py-2" : "px-4 py-2.5"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div
              className={
                compact
                  ? "w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"
                  : "w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"
              }
            >
              <activeScene.icon className="w-3.5 h-3.5" />
            </div>
            <p
              className={`font-semibold text-slate-800 dark:text-slate-100 truncate ${
                compact ? "text-[11px]" : "text-xs"
              }`}
            >
              {activeScene.title}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Workflow slide selector"
              className="flex items-center gap-1"
            >
              {AUTH_SHOWCASE_SCENES.map((scene, idx) => {
                const isSelected = idx === activeIdx;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={scene.tabLabel}
                    onClick={() => setActiveIdx(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      isSelected
                        ? "w-5 bg-blue-600 dark:bg-blue-500"
                        : "w-1.5 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400 dark:hover:bg-slate-600"
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous workflow image"
                className="w-6 h-6 rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next workflow image"
                className="w-6 h-6 rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AuthHeader3DDeck({
  activeIdx,
  onStepNext,
}: {
  activeIdx: number;
  onStepNext: () => void;
}) {
  const total = AUTH_SHOWCASE_SCENES.length;
  const activeScene = AUTH_SHOWCASE_SCENES[activeIdx] ?? AUTH_SHOWCASE_SCENES[0];
  const nextScene = AUTH_SHOWCASE_SCENES[(activeIdx + 1) % total] ?? AUTH_SHOWCASE_SCENES[0];

  return (
    <button
      type="button"
      onClick={onStepNext}
      aria-label={`Current module: ${activeScene.tabLabel}. Click to view ${nextScene.tabLabel}`}
      className="deck-3d-wrapper hidden lg:block relative w-[228px] xl:w-[276px] h-[128px] xl:h-[138px] shrink-0 text-left cursor-pointer focus:outline-none group"
    >
      <div className="deck-3d-stage relative w-full h-full">
        {/* Layer 1: Deep Ambient Back Plate */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl bg-gradient-to-br from-blue-600/20 via-indigo-500/15 to-sky-400/15 border border-blue-300/50 dark:border-blue-700/40"
          style={{ transform: "translate3d(18px, -12px, -30px)" }}
        />

        {/* Layer 2: Middle Frosted Preview Card (Peeking Next Workflow) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl bg-white/75 dark:bg-slate-800/70 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-md px-3.5 py-2.5 flex items-start justify-between"
          style={{ transform: "translate3d(9px, -6px, -12px)" }}
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            Up next: {nextScene.tabLabel}
          </span>
        </div>

        {/* Layer 3: Front Active Hero 3D Card */}
        <div
          key={activeScene.id}
          className="deck-card-enter-3d relative w-full h-full rounded-2xl overflow-hidden bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/95 dark:border-slate-700/85 shadow-[0_24px_48px_-14px_rgba(37,99,235,0.24)] dark:shadow-[0_24px_48px_-14px_rgba(0,0,0,0.7)] p-3.5 flex flex-col justify-between"
          style={{ transform: "translate3d(0, 0, 18px)" }}
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-12 h-8 rounded-lg overflow-hidden border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeScene.image}
                  alt=""
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {activeScene.tabLabel}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {activeScene.shortDesc}
                </p>
              </div>
            </div>

            <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <activeScene.icon className="w-3.5 h-3.5" />
            </div>
          </div>

          <p className="text-xs font-medium text-slate-700 dark:text-slate-200 line-clamp-2 leading-snug">
            {activeScene.title}
          </p>

          {/* Animated Sync Beam Along Card Bottom */}
          <div className="h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              key={`beam-${activeScene.id}-${activeIdx}`}
              className="deck-beam-fill h-full w-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400"
            />
          </div>
        </div>
      </div>
    </button>
  );
}

export function AuthWebShowcase({
  variant = "login",
  badge = "Operations Suite",
  headline,
  description,
  agencyName,
  logoBase64,
  roleLabels,
}: AuthWebShowcaseProps) {
  const [syncedIdx, setSyncedIdx] = useState(0);

  return (
    <div className="hidden lg:flex flex-col justify-center h-full px-6 xl:px-10 py-6 gap-5 xl:gap-6">
      {/* Top Studio Header: Editorial Typography Left + 3D Frosted Card Deck Right */}
      <div className="flex items-center justify-between gap-6 w-full max-w-[900px]">
        <div className="space-y-3.5 min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-2.5">
              {logoBase64 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoBase64}
                  alt={agencyName ?? "GasAgency"}
                  className="h-8 w-auto object-contain"
                />
              ) : (
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm shadow-blue-600/25">
                  <Flame className="w-4 h-4 text-orange-300" />
                </div>
              )}
              <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                {agencyName ?? "GasAgency"} Pro
              </span>
            </div>

            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-white/85 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/70">
              {badge}
            </span>
          </div>

          <div className="space-y-2 max-w-[46ch]">
            <h2 className="text-[28px] xl:text-[34px] font-bold tracking-[-0.035em] text-slate-900 dark:text-white leading-[1.1]">
              {headline}
            </h2>
            <p className="text-[13.5px] xl:text-[14px] text-slate-600 dark:text-slate-400 leading-[1.55]">
              {description}
            </p>
          </div>
        </div>

        {variant !== "2fa" && (
          <AuthHeader3DDeck
            activeIdx={syncedIdx}
            onStepNext={() =>
              setSyncedIdx((prev) => (prev + 1) % AUTH_SHOWCASE_SCENES.length)
            }
          />
        )}
      </div>

      {/* Interactive Centerpiece Gallery */}
      {variant === "2fa" ? (
        <div className="rounded-3xl bg-white/90 dark:bg-[#0D1526] border border-slate-200/80 dark:border-slate-800 p-8 flex flex-col items-center justify-center text-center space-y-4 shadow-sm">
          <AuthHeroIllustration variant="2fa" className="w-72 h-auto mx-auto select-none" />
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
            Two-step authenticator verification protects godown stock adjustments, bank transfers, and monthly ledger locks.
          </p>
        </div>
      ) : (
        <AuthCircularGallery activeIdx={syncedIdx} onIndexChange={setSyncedIdx} />
      )}

      {/* Quiet Role Coverage Line */}
      {roleLabels && roleLabels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Roles:
          </span>
          {roleLabels.map((label) => (
            <span
              key={label}
              className="text-[11px] font-medium px-2.5 py-0.5 rounded-lg bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/70"
            >
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
