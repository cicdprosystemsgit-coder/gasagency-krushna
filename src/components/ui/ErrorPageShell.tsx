"use client";

/**
 * Shared shell used by all error / status pages.
 * Keeps the brand navbar + centered card layout consistent
 * across: not-found, error, unauthorized, maintenance, offline, session-expired.
 */
import Link from "next/link";
import { Flame, LogIn } from "lucide-react";

interface ErrorPageShellProps {
  /** Large icon box at the top */
  iconBg: string;
  iconBorder: string;
  iconColor: string;
  icon: React.ReactNode;
  /** Ping ring colour (rgba) */
  pingColor: string;
  /** Badge pill */
  badgeBg: string;
  badgeBorder: string;
  badgeColor: string;
  badgeIcon: React.ReactNode;
  badgeLabel: string;
  /** Heading + body */
  heading: string;
  body: string;
  /** Slot for extra card content (timeline, error details, etc.) */
  children?: React.ReactNode;
  /** Primary CTA */
  primaryHref?: string;
  primaryLabel: string;
  primaryIcon: React.ReactNode;
  primaryOnClick?: () => void;
  /** Secondary CTA */
  secondaryHref?: string;
  secondaryLabel: string;
  secondaryIcon: React.ReactNode;
  /** Footer info box */
  infoBg: string;
  infoBorder: string;
  infoIcon: React.ReactNode;
  infoIconColor: string;
  infoTitle: string;
  infoBody: string;
  /** Footer copyright line */
  footerNote?: string;
  /** Nav right-side slot */
  navAction?: React.ReactNode;
}

export function ErrorPageShell({
  iconBg, iconBorder, iconColor, icon, pingColor,
  badgeBg, badgeBorder, badgeColor, badgeIcon, badgeLabel,
  heading, body, children,
  primaryHref, primaryLabel, primaryIcon, primaryOnClick,
  secondaryHref, secondaryLabel, secondaryIcon,
  infoBg, infoBorder, infoIcon, infoIconColor, infoTitle, infoBody,
  footerNote,
  navAction,
}: ErrorPageShellProps) {
  const PrimaryEl = primaryHref ? Link : "button";
  const SecondaryEl = secondaryHref ? Link : "button";

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950"
      style={{
        fontFamily: "'Inter', 'Segoe UI', sans-serif",
        paddingBottom: "var(--safe-area-bottom, 0px)",
      }}
    >
      {/* ── Navbar ── */}
      <nav
        className="w-full flex items-center justify-between px-6 md:px-10 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40"
        style={{
          height: "calc(56px + var(--safe-area-top, 0px))",
          paddingTop: "var(--safe-area-top, 0px)",
        }}
      >
        <Link href="/" className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
          <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center">
            <Flame className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-semibold text-slate-900 dark:text-white">GasAgency</span>
        </Link>

        {navAction ?? (
          <Link
            href="/login"
            className="flex items-center gap-1.5 text-xs font-semibold transition-all px-3.5 py-1.5 rounded-md text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/60"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign in
          </Link>
        )}
      </nav>

      {/* ── Content ── */}
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg">

          {/* Status icon */}
          <div className="flex justify-center mb-6">
            <div
              className="relative w-20 h-20 rounded-xl flex items-center justify-center"
              style={{ background: iconBg, border: iconBorder }}
            >
              <span style={{ color: iconColor }}>{icon}</span>
              <div
                className="absolute inset-0 rounded-xl animate-ping"
                style={{ background: pingColor, animationDuration: "3s" }}
              />
            </div>
          </div>

          {/* Card */}
          <div className="rounded-lg p-6 sm:p-8 mb-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            {/* Badge */}
            <div className="flex justify-center mb-4">
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest px-3 py-1 rounded-full"
                style={{ background: badgeBg, color: badgeColor, border: badgeBorder }}
              >
                {badgeIcon}
                {badgeLabel}
              </span>
            </div>

            <h1 className="text-2xl font-bold text-center text-slate-900 dark:text-white tracking-tight mb-2.5">
              {heading}
            </h1>
            <p className="text-sm text-center text-slate-500 dark:text-slate-400 leading-relaxed mb-7">
              {body}
            </p>

            {children}

            {/* CTA buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              {/* @ts-expect-error – polymorphic as/href */}
              <PrimaryEl
                {...(primaryHref ? { href: primaryHref } : { onClick: primaryOnClick, type: "button" })}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold text-xs transition-all bg-blue-600 hover:bg-blue-700 text-white active:scale-[0.98] cursor-pointer"
              >
                {primaryIcon}
                {primaryLabel}
              </PrimaryEl>

              {/* @ts-expect-error – polymorphic as/href */}
              <SecondaryEl
                {...(secondaryHref ? { href: secondaryHref } : { type: "button" })}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold text-xs transition-all bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-[0.98] cursor-pointer"
              >
                {secondaryIcon}
                {secondaryLabel}
              </SecondaryEl>
            </div>
          </div>

          {/* Info footer box */}
          <div
            className="flex items-start gap-3 rounded-lg px-4 py-3.5"
            style={{ background: infoBg, border: infoBorder }}
          >
            <span className="mt-0.5 shrink-0" style={{ color: infoIconColor }}>{infoIcon}</span>
            <div>
              <p className="text-xs font-semibold mb-0.5" style={{ color: infoIconColor }}>{infoTitle}</p>
              <p className="text-xs leading-relaxed" style={{ color: infoIconColor, opacity: 0.85 }}>{infoBody}</p>
            </div>
          </div>

          <div className="text-center mt-6 text-[11px] text-slate-400 dark:text-slate-500">
            {footerNote && <p className="mb-1">{footerNote}</p>}
            <p>
              © {new Date().getFullYear()} All Copyright and Rights Reserved by{" "}
              <a
                href="https://www.cicdtech.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline transition-colors"
              >
                CICD Tech
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
